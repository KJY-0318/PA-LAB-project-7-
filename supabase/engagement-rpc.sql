-- =============================================================================
-- 조회수·좋아요 공유 RPC (기존 게시물·관리자·등록/조회 유지, 초기화 없음)
-- 조회 정책: 한국시간 날짜당 viewer_key당 1회.
-- 요청 제한: IP가 아니라 actor_key(브라우저 UUID) 기준. 공용 출구 IP로 전원 차단되지 않음.
-- 한계: 비로그인이 키를 바꿔 호출하면 숫자를 늘릴 수 있음.
-- 로그 보관: engagement_rate_log는 48시간만 유지.
-- 재집계: view_count는 기록 건수보다 작지 않게 greatest()로 맞춤(기존 숫자 감소 방지).
-- =============================================================================

begin;

alter table public.posts
  add column if not exists like_count integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'posts_like_count_chk'
      and conrelid = 'public.posts'::regclass
  ) then
    alter table public.posts
      add constraint posts_like_count_chk check (like_count >= 0);
  end if;
end;
$$;

create table if not exists public.engagement_rate_log (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('view', 'like')),
  actor_key text not null default '',
  attempted_at timestamptz not null default now()
);
alter table public.engagement_rate_log add column if not exists actor_key text not null default '';
create index if not exists engagement_rate_log_actor_idx
  on public.engagement_rate_log (kind, actor_key, attempted_at desc);
create index if not exists engagement_rate_log_attempted_idx
  on public.engagement_rate_log (attempted_at);
alter table public.engagement_rate_log enable row level security;
revoke all on public.engagement_rate_log from public, anon, authenticated;

delete from public.post_views a
using public.post_views b
where a.id > b.id
  and a.post_id = b.post_id
  and a.viewer_key = b.viewer_key
  and ((a.viewed_at at time zone 'Asia/Seoul')::date = (b.viewed_at at time zone 'Asia/Seoul')::date);

create unique index if not exists post_views_post_viewer_day_uidx
  on public.post_views (
    post_id,
    viewer_key,
    ((viewed_at at time zone 'Asia/Seoul')::date)
  );

update public.posts p
set like_count = (select count(*)::int from public.post_likes l where l.post_id = p.id);

-- 기록보다 큰 기존 view_count는 유지. 기록이 더 많으면 기록에 맞춤.
update public.posts p
set view_count = greatest(
  p.view_count,
  (select count(*)::int from public.post_views v where v.post_id = p.id)
);

create or replace function public.posts_guard_write()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.like_count := 0;
    if auth.uid() is not null or coalesce(auth.role(), '') in ('anon', 'authenticated') then
      new.submitted_by := auth.uid();
      new.review_status := '검토대기';
      new.review_reason := '';
      new.reviewed_at := null;
      new.reviewed_by := null;
      new.is_virtual := false;
      new.data_source := 'user';
      new.view_count := 0;
      if new.consent is null then
        new.consent := '미동의';
      end if;
    end if;
  elsif tg_op = 'UPDATE' then
    if new.review_status = '승인' and new.consent <> '동의' then
      raise exception '공개동의가 없는 게시글은 승인할 수 없습니다.';
    end if;
    if not public.is_admin() then
      new.submitted_by := old.submitted_by;
      new.submitter_code := old.submitter_code;
      new.is_virtual := old.is_virtual;
      new.data_source := old.data_source;
      new.review_status := old.review_status;
    end if;
    if (
      to_jsonb(new) - array['view_count', 'like_count', 'updated_at']
    ) = (
      to_jsonb(old) - array['view_count', 'like_count', 'updated_at']
    ) then
      new.updated_at := old.updated_at;
      return new;
    end if;
  end if;
  new.updated_at := (timezone('Asia/Seoul', now()))::date;
  return new;
end;
$$;

create or replace function public.is_public_experience(p_id uuid)
returns boolean
language sql
stable
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from public.posts
    where id = p_id
      and consent = '동의'
      and review_status = '승인'
  );
$$;

drop function if exists public.engagement_rate_ok(text, int);

create or replace function public.cleanup_engagement_rate_log()
returns void
language sql
security definer
set search_path = public, extensions, pg_temp
as $$
  delete from public.engagement_rate_log
  where attempted_at < now() - interval '48 hours';
$$;

create or replace function public.engagement_rate_ok(p_kind text, p_actor_key text, p_limit int)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_key text := btrim(coalesce(p_actor_key, ''));
  v_count int;
begin
  perform public.cleanup_engagement_rate_log();
  if v_key = '' then
    return false;
  end if;
  insert into public.engagement_rate_log (kind, actor_key)
  values (p_kind, v_key);
  select count(*) into v_count
  from public.engagement_rate_log
  where kind = p_kind
    and actor_key = v_key
    and attempted_at > now() - interval '15 minutes';
  return v_count <= p_limit;
end;
$$;

create or replace function public.record_public_view(p_post_id uuid, p_viewer_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_key text := btrim(coalesce(p_viewer_key, ''));
  v_day date := (timezone('Asia/Seoul', now()))::date;
  v_views int;
  v_public boolean;
begin
  if p_post_id is null or v_key !~ '^[A-Za-z0-9:_-]{8,80}$' then
    return jsonb_build_object('ok', false, 'error', '잘못된 요청입니다.');
  end if;
  if not public.engagement_rate_ok('view', v_key, 40) then
    return jsonb_build_object('ok', false, 'error', '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  end if;

  select public.is_public_experience(p_post_id) into v_public;
  if not v_public then
    return jsonb_build_object('ok', false, 'error', '공개된 게시물만 집계됩니다.');
  end if;

  perform 1 from public.posts where id = p_post_id for update;
  select public.is_public_experience(p_post_id) into v_public;
  if not v_public then
    return jsonb_build_object('ok', false, 'error', '공개된 게시물만 집계됩니다.');
  end if;

  if exists (
    select 1 from public.post_views
    where post_id = p_post_id
      and viewer_key = v_key
      and (viewed_at at time zone 'Asia/Seoul')::date = v_day
  ) then
    select view_count into v_views from public.posts where id = p_post_id;
    return jsonb_build_object('ok', true, 'counted', false, 'view_count', coalesce(v_views, 0));
  end if;

  insert into public.post_views (post_id, viewer_key)
  values (p_post_id, v_key);

  update public.posts
  set view_count = greatest(
    view_count,
    (select count(*)::int from public.post_views where post_id = p_post_id)
  )
  where id = p_post_id
  returning view_count into v_views;

  return jsonb_build_object('ok', true, 'counted', true, 'view_count', coalesce(v_views, 0));
exception
  when unique_violation then
    select view_count into v_views from public.posts where id = p_post_id;
    return jsonb_build_object('ok', true, 'counted', false, 'view_count', coalesce(v_views, 0));
end;
$$;

create or replace function public.toggle_public_like(p_post_id uuid, p_user_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_key text := btrim(coalesce(p_user_key, ''));
  v_liked boolean;
  v_count int;
  v_public boolean;
begin
  if p_post_id is null or v_key !~ '^[A-Za-z0-9:_-]{8,80}$' then
    return jsonb_build_object('ok', false, 'error', '잘못된 요청입니다.');
  end if;
  if not public.engagement_rate_ok('like', v_key, 40) then
    return jsonb_build_object('ok', false, 'error', '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  end if;

  select public.is_public_experience(p_post_id) into v_public;
  if not v_public then
    return jsonb_build_object('ok', false, 'error', '공개된 게시물만 좋아요할 수 있습니다.');
  end if;

  perform 1 from public.posts where id = p_post_id for update;
  select public.is_public_experience(p_post_id) into v_public;
  if not v_public then
    return jsonb_build_object('ok', false, 'error', '공개된 게시물만 좋아요할 수 있습니다.');
  end if;

  delete from public.post_likes
  where post_id = p_post_id and user_key = v_key;

  if found then
    v_liked := false;
  else
    insert into public.post_likes (user_key, post_id) values (v_key, p_post_id);
    v_liked := true;
  end if;

  select count(*)::int into v_count from public.post_likes where post_id = p_post_id;
  update public.posts set like_count = v_count where id = p_post_id;

  return jsonb_build_object('ok', true, 'liked', v_liked, 'like_count', v_count);
exception
  when unique_violation then
    select count(*)::int into v_count from public.post_likes where post_id = p_post_id;
    update public.posts set like_count = v_count where id = p_post_id;
    return jsonb_build_object('ok', true, 'liked', true, 'like_count', v_count);
end;
$$;

create or replace function public.list_public_likes(p_user_key text)
returns uuid[]
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_key text := btrim(coalesce(p_user_key, ''));
  v_ids uuid[];
begin
  if v_key !~ '^[A-Za-z0-9:_-]{8,80}$' then
    return '{}'::uuid[];
  end if;
  select coalesce(array_agg(l.post_id), '{}'::uuid[])
  into v_ids
  from public.post_likes l
  join public.posts p on p.id = l.post_id
  where l.user_key = v_key
    and p.consent = '동의'
    and p.review_status = '승인';
  return v_ids;
end;
$$;

create or replace view public.public_posts as
select
  p.id, p.is_virtual, p.data_source, p.title, p.experience_type, p.career_field,
  p.experience_subtype, p.campus_experience_kind, p.related_courses, p.preparation_period,
  p.short_tip, p.content, p.preparation_process, p.difficulties, p.advice_to_juniors,
  p.job_detail, p.tags, p.ai_summary,
  public.public_author_label(p.visibility, p.author_name, p.career_field) as author_name,
  p.visibility, p.consent, p.review_status, p.view_count, p.created_at, p.updated_at,
  p.like_count
from public.posts p
where p.consent = '동의' and p.review_status = '승인';

revoke all on function public.record_public_view(uuid, text) from public;
revoke all on function public.toggle_public_like(uuid, text) from public;
revoke all on function public.list_public_likes(text) from public;
revoke all on function public.is_public_experience(uuid) from public;
revoke all on function public.engagement_rate_ok(text, text, int) from public, anon, authenticated;
revoke all on function public.cleanup_engagement_rate_log() from public, anon, authenticated;

grant execute on function public.record_public_view(uuid, text) to anon, authenticated;
grant execute on function public.toggle_public_like(uuid, text) to anon, authenticated;
grant execute on function public.list_public_likes(text) to anon, authenticated;
grant execute on function public.is_public_experience(uuid) to anon, authenticated;

revoke all on public.posts from public, anon;
revoke all on public.post_views from public, anon, authenticated;
revoke all on public.post_likes from public, anon, authenticated;
revoke all on public.engagement_rate_log from public, anon, authenticated;

grant select, update, delete on public.posts to authenticated;
grant select on public.public_posts to anon, authenticated;

commit;
