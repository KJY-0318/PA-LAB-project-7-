-- =============================================================================
-- 5단계: 게시글 삭제, 사진 첨부
-- 적용 순서: phase2-auth.sql → phase3-admin-invite.sql → phase4-post-revision.sql → 이 파일
-- 기존 게시글과 관리자 계정은 지우지 않습니다.
--
-- Supabase에서 이 파일을 SQL Editor로 한 번 실행합니다.
-- Storage → post-media 버킷이 비공개(public = false)인지 확인합니다.
-- 버킷 제한은 파일 5MB, MIME은 image/jpeg, image/png, image/webp 입니다.
-- 프런트엔드에는 service role 키를 넣지 않습니다.
-- 이미지 접근 URL은 프런트에서 30초만 유효합니다. 공개 동의 철회, 비공개, 삭제 후에도
-- 이미 발급된 URL은 그 짧은 시간 동안만 남을 수 있습니다.
-- 게시글 삭제 시 외래키로 함께 지워지는 데이터: post_revisions, post_media, reports,
-- review_history, post_views, post_likes, post_bookmarks, submission_lookups.
-- AI 요약·태그는 posts 행에 있어 글과 함께 삭제됩니다.
-- 관리자 테이블 DELETE와 delete_post RPC 모두 BEFORE DELETE 트리거에서
-- 사진 경로를 정리 대기열에 남긴 뒤 글을 지웁니다.
-- 실제 파일은 SQL이 아니라 서버 API /api/media-cleanup 이 Storage remove()로 지웁니다.
-- 그 호출이 성공한 경로만 complete_media_cleanup 이 완료로 표시합니다.
-- 서버 환경변수 SUPABASE_SERVICE_ROLE_KEY 가 필요하며 VITE_ 접두사로 두지 않습니다.
-- 24시간이 지난 미사용 업로드는 관리자 계정으로
--   select public.sweep_orphan_media();
-- 를 실행하면 정리 대기열로 옮겨집니다. 파일 자체는 작성 화면의 재시도나
-- 같은 사용자가 다시 삭제를 시도할 때 Storage에서 제거됩니다.
-- =============================================================================

begin;

create table if not exists public.post_media (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  revision_id uuid references public.post_revisions (id) on delete set null,
  storage_path text not null unique,
  caption text not null default '',
  sort_order integer not null default 0,
  byte_size integer not null default 0 check (byte_size >= 0 and byte_size <= 5242880),
  content_type text not null default '',
  state text not null default 'pending' check (state in ('pending', 'ready')),
  published boolean not null default false,
  created_by uuid not null,
  created_at timestamptz not null default now()
);

create index if not exists post_media_post_idx on public.post_media (post_id, sort_order);

create table if not exists public.post_media_cleanup (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null,
  post_id uuid,
  requested_by uuid,
  attempts integer not null default 0,
  last_error text not null default '',
  created_at timestamptz not null default now(),
  cleared_at timestamptz
);

create table if not exists public.post_deletion_log (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null,
  title_label text not null default '',
  deleted_by uuid,
  reason text not null default '',
  deleted_at timestamptz not null default now()
);

alter table public.posts add column if not exists media_pending boolean not null default false;

alter table public.post_media enable row level security;
alter table public.post_media_cleanup enable row level security;
alter table public.post_deletion_log enable row level security;
revoke all on public.post_media from public, anon, authenticated;
revoke all on public.post_media_cleanup from public, anon, authenticated;
revoke all on public.post_deletion_log from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-media', 'post-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.can_read_media_path(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from public.post_media m
    join public.posts p on p.id = m.post_id
    where m.storage_path = p_name
      and m.state = 'ready'
      and (
        public.is_admin()
        or p.submitted_by = auth.uid()
        or (
          m.published
          and m.revision_id is null
          and p.consent = '동의'
          and p.review_status = '승인'
        )
      )
  );
$$;

create or replace function public.can_stage_media_path(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select (
      public.is_admin()
      or public.is_school_member()
      or (public.is_guest_account() and public.is_test_mode())
    ) and exists (
      select 1
      from public.post_media m
      where m.storage_path = p_name
        and m.created_by = auth.uid()
        and m.state = 'pending'
        and m.published = false
    );
$$;

create or replace function public.can_delete_media_path(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from public.post_media m
    where m.storage_path = p_name
      and m.published = false
      and m.state = 'pending'
      and (m.created_by = auth.uid() or public.is_admin())
  );
$$;

drop policy if exists post_media_insert_owner on storage.objects;
drop policy if exists post_media_select_allowed on storage.objects;
drop policy if exists post_media_delete_owner on storage.objects;

create policy post_media_insert_owner on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'post-media'
    and public.can_stage_media_path(name)
  );

create policy post_media_delete_owner on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'post-media'
    and public.can_delete_media_path(name)
  );

create or replace function public.queue_media_cleanup(p_post_id uuid, p_paths text[])
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_path text;
begin
  if p_paths is null then
    return;
  end if;
  foreach v_path in array p_paths loop
    if coalesce(v_path, '') <> '' then
      insert into public.post_media_cleanup (storage_path, post_id, requested_by)
      values (v_path, p_post_id, auth.uid());
    end if;
  end loop;
end;
$$;

create or replace function public.posts_queue_media_delete()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_paths text[];
begin
  select coalesce(array_agg(storage_path), '{}') into v_paths
  from public.post_media where post_id = old.id;
  perform public.queue_media_cleanup(old.id, v_paths);
  insert into public.post_deletion_log (post_id, title_label, deleted_by, reason)
  values (
    old.id,
    left(coalesce(old.title, ''), 80),
    auth.uid(),
    left(coalesce(current_setting('pa.delete_reason', true), ''), 500)
  );
  return old;
end;
$$;

drop trigger if exists posts_queue_media_delete on public.posts;
create trigger posts_queue_media_delete
  before delete on public.posts
  for each row execute procedure public.posts_queue_media_delete();

create or replace function public.delete_post(p_id uuid, p_reason text, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_paths text[];
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  perform public.lock_post_author_edits();
  select * into v_post from public.posts where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'missing');
  end if;
  if v_post.submitted_by is distinct from auth.uid() and not public.is_admin() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_version is null or v_post.edit_version is distinct from p_version then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  perform 1 from public.post_revisions where post_id = v_post.id for update;
  select coalesce(array_agg(storage_path), '{}') into v_paths
  from public.post_media where post_id = v_post.id;
  perform set_config('pa.delete_reason', case when public.is_admin() then left(coalesce(p_reason, ''), 500) else '' end, true);
  delete from public.posts where id = v_post.id;
  return jsonb_build_object('ok', true, 'paths', to_jsonb(v_paths));
end;
$$;

create or replace function public.media_change_allowed()
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select public.is_admin()
    or public.is_school_member()
    or (public.is_guest_account() and public.is_test_mode());
$$;

create or replace function public.begin_post_media(p_post_id uuid, p_version integer, p_revision_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_rev public.post_revisions%rowtype;
begin
  if auth.uid() is null or not public.media_change_allowed() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  perform public.lock_post_author_edits();
  select * into v_post from public.posts where id = p_post_id for update;
  if not found or (v_post.submitted_by is distinct from auth.uid() and not public.is_admin()) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_version is null or v_post.edit_version is distinct from p_version then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  if v_post.review_status = '승인' then
    select * into v_rev from public.post_revisions
    where post_id = v_post.id and status in ('검토대기', '수정 요청')
    order by updated_at desc
    limit 1
    for update;
    if v_rev.id is null or v_rev.version is distinct from p_revision_version then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
    update public.post_revisions
      set body = body || jsonb_build_object('media_pending', true),
          version = version + 1,
          updated_at = now()
      where id = v_rev.id and version = v_rev.version;
    update public.posts set media_pending = true where id = v_post.id;
    return jsonb_build_object('ok', true, 'mode', 'revision', 'edit_version', v_post.edit_version, 'revision_version', v_rev.version + 1);
  end if;
  update public.posts set media_pending = true where id = v_post.id;
  return jsonb_build_object('ok', true, 'mode', 'inplace', 'edit_version', v_post.edit_version, 'revision_version', null);
end;
$$;

drop function if exists public.prepare_post_media(uuid, boolean);
create or replace function public.prepare_post_media(p_post_id uuid, p_for_revision boolean, p_version integer, p_revision_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_id uuid := gen_random_uuid();
  v_rev public.post_revisions%rowtype;
  v_count integer;
  v_path text;
begin
  if auth.uid() is null or not public.media_change_allowed() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  perform public.lock_post_author_edits();
  select * into v_post from public.posts where id = p_post_id for update;
  if not found or (v_post.submitted_by is distinct from auth.uid() and not public.is_admin()) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_version is null or v_post.edit_version is distinct from p_version or not v_post.media_pending then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  select count(*) into v_count from public.post_media
  where post_id = p_post_id and state in ('pending', 'ready') and not published;
  if v_count >= 10 then
    return jsonb_build_object('ok', false, 'code', 'limit');
  end if;
  if coalesce(p_for_revision, false) or v_post.review_status = '승인' then
    select * into v_rev from public.post_revisions
    where post_id = p_post_id and status in ('검토대기', '수정 요청')
    order by updated_at desc limit 1
    for update;
    if v_rev.id is null or v_rev.version is distinct from p_revision_version or coalesce(v_rev.body->>'media_pending', '') <> 'true' then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
  end if;
  v_path := 'p/' || p_post_id::text || '/' || v_id::text || '.jpg';
  insert into public.post_media (id, post_id, revision_id, storage_path, created_by, state, published)
  values (v_id, p_post_id, v_rev.id, v_path, auth.uid(), 'pending', false);
  return jsonb_build_object('ok', true, 'id', v_id, 'path', v_path);
end;
$$;

create or replace function public.finalize_post_media(p_id uuid, p_caption text, p_sort integer, p_bytes integer, p_type text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_row public.post_media%rowtype;
  v_meta jsonb;
  v_size integer;
  v_mime text;
begin
  if auth.uid() is null or not public.media_change_allowed() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select * into v_row from public.post_media where id = p_id for update;
  if not found or (v_row.created_by is distinct from auth.uid() and not public.is_admin()) or v_row.published then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select o.metadata into v_meta
  from storage.objects o
  where o.bucket_id = 'post-media' and o.name = v_row.storage_path;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'missing');
  end if;
  v_size := coalesce((v_meta->>'size')::integer, 0);
  v_mime := coalesce(v_meta->>'mimetype', '');
  if v_mime not in ('image/jpeg', 'image/png', 'image/webp') or v_size <= 0 or v_size > 5242880 or v_mime is distinct from p_type then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  update public.post_media
    set caption = left(coalesce(p_caption, ''), 200),
        sort_order = coalesce(p_sort, 0),
        byte_size = v_size,
        content_type = v_mime,
        state = 'ready'
    where id = v_row.id and state = 'pending';
  if not found then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  return jsonb_build_object('ok', true, 'path', v_row.storage_path, 'bytes', v_size);
end;
$$;

drop function if exists public.set_post_media(uuid, jsonb, integer, boolean);
create or replace function public.set_post_media(p_post_id uuid, p_items jsonb, p_version integer, p_revision_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_rev public.post_revisions%rowtype;
  v_item jsonb;
  v_id uuid;
  v_sort integer := 0;
  v_keep uuid[] := '{}';
  v_seen uuid[] := '{}';
  v_paths text[];
  v_next_version integer;
begin
  if auth.uid() is null or not public.media_change_allowed() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 10 then
    return jsonb_build_object('ok', false, 'code', 'limit');
  end if;
  perform public.lock_post_author_edits();
  select * into v_post from public.posts where id = p_post_id for update;
  if not found or (v_post.submitted_by is distinct from auth.uid() and not public.is_admin()) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_version is null or v_post.edit_version is distinct from p_version then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  foreach v_item in array array(select value from jsonb_array_elements(p_items)) loop
    v_id := nullif(v_item->>'id', '')::uuid;
    if v_id is null or v_id = any (v_seen) then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
    if not exists (
      select 1 from public.post_media m
      where m.id = v_id and m.post_id = v_post.id and m.state = 'ready'
    ) then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
    v_seen := v_seen || v_id;
  end loop;
  if v_post.review_status = '승인' then
    select * into v_rev from public.post_revisions
    where post_id = v_post.id and status in ('검토대기', '수정 요청')
    order by updated_at desc limit 1
    for update;
    if v_rev.id is null or v_rev.version is distinct from p_revision_version or coalesce(v_rev.body->>'media_pending', '') <> 'true' then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
    foreach v_item in array array(select value from jsonb_array_elements(p_items)) loop
      v_id := (v_item->>'id')::uuid;
      v_keep := v_keep || v_id;
      update public.post_media
        set caption = case when published then caption else left(coalesce(v_item->>'caption', ''), 200) end,
            sort_order = case when published then sort_order else v_sort end,
            revision_id = case when published then revision_id else v_rev.id end
        where id = v_id and post_id = v_post.id;
      v_sort := v_sort + 1;
    end loop;
    select coalesce(array_agg(storage_path), '{}') into v_paths
    from public.post_media
    where post_id = v_post.id and not published and not (id = any (v_keep));
    perform public.queue_media_cleanup(v_post.id, v_paths);
    delete from public.post_media
    where post_id = v_post.id and not published and not (id = any (v_keep));
    perform set_config('pa.media_commit', '1', true);
    update public.post_revisions
      set body = (body - 'media_pending') || jsonb_build_object('media', p_items),
          version = version + 1,
          updated_at = now()
      where id = v_rev.id and version = v_rev.version;
    update public.posts set media_pending = false, edit_version = edit_version + 1 where id = v_post.id returning edit_version into v_next_version;
    return jsonb_build_object('ok', true, 'mode', 'revision', 'paths', to_jsonb(v_paths), 'edit_version', v_next_version, 'revision_version', v_rev.version + 1);
  end if;
  foreach v_item in array array(select value from jsonb_array_elements(p_items)) loop
    v_id := (v_item->>'id')::uuid;
    v_keep := v_keep || v_id;
    update public.post_media
      set caption = left(coalesce(v_item->>'caption', ''), 200),
          sort_order = v_sort
      where id = v_id and post_id = v_post.id;
    v_sort := v_sort + 1;
  end loop;
  select coalesce(array_agg(storage_path), '{}') into v_paths
  from public.post_media
  where post_id = v_post.id and not (id = any (v_keep));
  perform public.queue_media_cleanup(v_post.id, v_paths);
  delete from public.post_media where post_id = v_post.id and not (id = any (v_keep));
  update public.posts set media_pending = false, edit_version = edit_version + 1 where id = v_post.id returning edit_version into v_next_version;
  return jsonb_build_object('ok', true, 'mode', 'inplace', 'paths', to_jsonb(v_paths), 'edit_version', v_next_version);
end;
$$;

create or replace function public.revisions_keep_media_body()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if coalesce(current_setting('pa.media_commit', true), '') = '1' then
    return new;
  end if;
  if old.body ? 'media' and not (new.body ? 'media') then
    new.body := new.body || jsonb_build_object('media', old.body->'media');
  end if;
  if coalesce(old.body->>'media_pending', '') = 'true' and coalesce(new.body->>'media_pending', '') <> 'true' then
    new.body := new.body || jsonb_build_object('media_pending', true);
  end if;
  return new;
end;
$$;

drop trigger if exists post_revisions_a_keep_media on public.post_revisions;
create trigger post_revisions_a_keep_media
  before update on public.post_revisions
  for each row execute procedure public.revisions_keep_media_body();

create or replace function public.revisions_block_pending_media()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if new.status = '승인' and old.status is distinct from '승인' and coalesce(new.body->>'media_pending', '') = 'true' then
    raise exception '사진 구성이 끝나기 전에는 수정본을 승인할 수 없습니다.';
  end if;
  return new;
end;
$$;

drop trigger if exists post_revisions_block_pending_media on public.post_revisions;
create trigger post_revisions_block_pending_media
  before update on public.post_revisions
  for each row execute procedure public.revisions_block_pending_media();

create or replace function public.revisions_apply_media()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_item jsonb;
  v_id uuid;
  v_sort integer := 0;
  v_keep uuid[] := '{}';
  v_paths text[];
begin
  if tg_op <> 'UPDATE' or old.status is distinct from '검토대기' or new.status is distinct from '승인' then
    return new;
  end if;
  if jsonb_typeof(new.body->'media') is distinct from 'array' then
    return new;
  end if;
  for v_item in select value from jsonb_array_elements(new.body->'media') loop
    v_id := nullif(v_item->>'id', '')::uuid;
    v_keep := v_keep || v_id;
    update public.post_media
      set caption = left(coalesce(v_item->>'caption', ''), 200),
          sort_order = v_sort,
          published = true,
          revision_id = null,
          state = 'ready'
      where id = v_id and post_id = new.post_id;
    v_sort := v_sort + 1;
  end loop;
  select coalesce(array_agg(storage_path), '{}') into v_paths
  from public.post_media
  where post_id = new.post_id and published and revision_id is null and not (id = any (v_keep));
  perform public.queue_media_cleanup(new.post_id, v_paths);
  delete from public.post_media
  where post_id = new.post_id and published and revision_id is null and not (id = any (v_keep));
  return new;
end;
$$;

drop trigger if exists post_revisions_apply_media on public.post_revisions;
create trigger post_revisions_apply_media
  after update on public.post_revisions
  for each row execute procedure public.revisions_apply_media();

create or replace function public.posts_publish_media()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if new.review_status = '승인' and new.consent = '동의' and not new.media_pending
    and (old.review_status is distinct from '승인' or old.consent is distinct from '동의') then
    update public.post_media
      set published = true
      where post_id = new.id and revision_id is null and state = 'ready';
  elsif old.review_status = '승인' and (new.review_status is distinct from '승인' or new.consent is distinct from '동의') then
    update public.post_media
      set published = false
      where post_id = new.id and revision_id is null;
  end if;
  return new;
end;
$$;

create or replace function public.posts_block_pending_media()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if new.review_status = '승인'
    and old.review_status is distinct from '승인'
    and new.media_pending then
    raise exception '사진 업로드가 끝나기 전에는 게시글을 승인할 수 없습니다.';
  end if;
  return new;
end;
$$;

drop trigger if exists posts_block_pending_media on public.posts;
create trigger posts_block_pending_media
  before update on public.posts
  for each row execute procedure public.posts_block_pending_media();

drop trigger if exists posts_publish_media on public.posts;
create trigger posts_publish_media
  after update on public.posts
  for each row execute procedure public.posts_publish_media();

create or replace function public.list_post_media(p_post_id uuid, p_revision_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_rows jsonb;
  v_owner boolean;
begin
  select * into v_post from public.posts where id = p_post_id;
  if not found then
    return '[]'::jsonb;
  end if;
  v_owner := v_post.submitted_by = auth.uid() or public.is_admin();
  if not v_owner and (v_post.consent is distinct from '동의' or v_post.review_status is distinct from '승인') then
    return '[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'path', m.storage_path,
    'caption', m.caption,
    'sort', m.sort_order,
    'published', m.published,
    'revision_id', m.revision_id
  ) order by m.sort_order, m.created_at), '[]'::jsonb)
  into v_rows
  from public.post_media m
  where m.post_id = p_post_id
    and m.state = 'ready'
    and (
      v_owner
      or (m.published and m.revision_id is null)
    )
    and (p_revision_id is null or m.revision_id = p_revision_id or (v_owner and m.published and m.revision_id is null));
  return v_rows;
end;
$$;

create or replace function public.list_cover_paths(p_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rows jsonb;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return '[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('post_id', x.post_id, 'path', x.storage_path)), '[]'::jsonb)
  into v_rows
  from (
    select distinct on (m.post_id) m.post_id, m.storage_path
    from public.post_media m
    join public.posts p on p.id = m.post_id
    where m.post_id = any (p_ids[:100])
      and m.state = 'ready'
      and m.published
      and m.revision_id is null
      and p.consent = '동의'
      and p.review_status = '승인'
    order by m.post_id, m.sort_order, m.created_at
  ) x;
  return v_rows;
end;
$$;

create or replace function public.list_media_cleanup()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rows jsonb;
begin
  if auth.uid() is null then
    return '[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(storage_path), '[]'::jsonb) into v_rows
  from public.post_media_cleanup
  where cleared_at is null and (requested_by = auth.uid() or public.is_admin());
  return v_rows;
end;
$$;

create or replace function public.claim_media_cleanup(p_paths text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rows jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select coalesce(jsonb_agg(c.storage_path), '[]'::jsonb) into v_rows
  from public.post_media_cleanup c
  where c.cleared_at is null
    and c.storage_path = any (coalesce(p_paths, '{}'))
    and (c.requested_by = auth.uid() or public.is_admin());
  return jsonb_build_object('ok', true, 'paths', v_rows);
end;
$$;

create or replace function public.complete_media_cleanup(p_paths text[])
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_count integer;
begin
  update public.post_media_cleanup
    set cleared_at = now()
    where cleared_at is null
      and storage_path = any (coalesce(p_paths, '{}'));
  get diagnostics v_count = row_count;
  return jsonb_build_object('ok', true, 'cleared', v_count);
end;
$$;

create or replace function public.note_media_cleanup_error(p_path text, p_error text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  update public.post_media_cleanup
    set attempts = attempts + 1,
        last_error = left(coalesce(p_error, ''), 200)
    where storage_path = p_path and cleared_at is null and (requested_by = auth.uid() or public.is_admin());
end;
$$;

create or replace function public.sweep_orphan_media()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_count integer;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  with old as (
    delete from public.post_media
    where state = 'pending' and created_at < now() - interval '24 hours'
    returning storage_path, post_id
  ), queued as (
    insert into public.post_media_cleanup (storage_path, post_id, requested_by)
    select storage_path, post_id, auth.uid() from old
    returning 1
  )
  select count(*) into v_count from queued;
  return jsonb_build_object('ok', true, 'queued', coalesce(v_count, 0));
end;
$$;

revoke all on function public.can_read_media_path(text) from public;
revoke all on function public.can_stage_media_path(text) from public;
revoke all on function public.can_delete_media_path(text) from public;
revoke all on function public.media_change_allowed() from public;
revoke all on function public.begin_post_media(uuid, integer, integer) from public, anon;
revoke all on function public.claim_media_cleanup(text[]) from public, anon;
revoke all on function public.complete_media_cleanup(text[]) from public, anon, authenticated;
revoke all on function public.revisions_keep_media_body() from public, anon, authenticated;
revoke all on function public.revisions_block_pending_media() from public, anon, authenticated;
revoke all on function public.posts_block_pending_media() from public, anon, authenticated;
revoke all on function public.queue_media_cleanup(uuid, text[]) from public, anon, authenticated;
revoke all on function public.posts_queue_media_delete() from public, anon, authenticated;
revoke all on function public.revisions_apply_media() from public, anon, authenticated;
revoke all on function public.posts_publish_media() from public, anon, authenticated;
revoke all on function public.delete_post(uuid, text, integer) from public, anon;
revoke all on function public.prepare_post_media(uuid, boolean, integer, integer) from public, anon;
revoke all on function public.finalize_post_media(uuid, text, integer, integer, text) from public, anon;
revoke all on function public.set_post_media(uuid, jsonb, integer, integer) from public, anon;
revoke all on function public.list_post_media(uuid, uuid) from public;
revoke all on function public.list_cover_paths(uuid[]) from public;
revoke all on function public.list_media_cleanup() from public, anon;
revoke all on function public.claim_media_cleanup(text[]) from public, anon;
revoke all on function public.complete_media_cleanup(text[]) from public, anon, authenticated;
revoke all on function public.note_media_cleanup_error(text, text) from public, anon;
revoke all on function public.sweep_orphan_media() from public, anon;
grant execute on function public.can_read_media_path(text) to anon, authenticated;
grant execute on function public.can_stage_media_path(text) to authenticated;
grant execute on function public.can_delete_media_path(text) to authenticated;
grant execute on function public.delete_post(uuid, text, integer) to authenticated;
grant execute on function public.begin_post_media(uuid, integer, integer) to authenticated;
grant execute on function public.prepare_post_media(uuid, boolean, integer, integer) to authenticated;
grant execute on function public.finalize_post_media(uuid, text, integer, integer, text) to authenticated;
grant execute on function public.set_post_media(uuid, jsonb, integer, integer) to authenticated;
grant execute on function public.claim_media_cleanup(text[]) to authenticated;
grant execute on function public.complete_media_cleanup(text[]) to service_role;
grant execute on function public.list_post_media(uuid, uuid) to anon, authenticated;
grant execute on function public.list_cover_paths(uuid[]) to anon, authenticated;
grant execute on function public.list_media_cleanup() to authenticated;
grant execute on function public.note_media_cleanup_error(text, text) to authenticated;
grant execute on function public.sweep_orphan_media() to authenticated;

commit;
