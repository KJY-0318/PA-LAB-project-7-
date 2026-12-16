-- =============================================================================
-- 댓글·답글, 비공개 열람 제한, 댓글 수, 댓글 신고
-- 경로: supabase/phase7-comments.sql
-- 대상: phase2~phase6b 가 이미 적용된 운영 데이터베이스
-- 방법: Supabase → SQL Editor → 이 파일 전체 실행 (한 번)
-- phase4, phase5, phase6, phase6b 는 다시 실행하지 않습니다.
-- Storage 버킷·사진 정책·기존 사진 파일은 건드리지 않습니다.
-- =============================================================================

begin;

create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  parent_id uuid references public.post_comments (id) on delete set null,
  author_id uuid not null references auth.users (id) on delete cascade,
  body text not null default '',
  is_private boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint post_comments_body_chk check (
    (deleted_at is null and char_length(btrim(body)) between 1 and 1000)
    or (deleted_at is not null and char_length(body) <= 1000)
  ),
  constraint post_comments_not_self_chk check (parent_id is distinct from id)
);

create index if not exists post_comments_post_created_idx
  on public.post_comments (post_id, created_at);
create index if not exists post_comments_parent_idx
  on public.post_comments (parent_id);
create index if not exists post_comments_author_created_idx
  on public.post_comments (author_id, created_at desc);

alter table public.reports
  add column if not exists comment_id uuid references public.post_comments (id) on delete set null;

create index if not exists reports_comment_idx
  on public.reports (comment_id)
  where comment_id is not null;

create or replace function public.can_write_comment()
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select
    public.is_admin()
    or public.is_school_member()
    or (public.is_guest_account() and public.is_test_mode());
$$;

create or replace function public.comment_author_label(p_author uuid)
returns text
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select case public.profile_role_of(p_author)
    when 'admin' then '관리자'
    when 'guest' then '게스트'
    else '회원'
  end;
$$;

create or replace function public.public_comment_count(p_post_id uuid)
returns integer
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select case
    when exists (
      select 1 from public.posts
      where id = p_post_id and consent = '동의' and review_status = '승인'
    )
    then (
      select count(*)::int
      from public.post_comments
      where post_id = p_post_id and deleted_at is null
    )
    else 0
  end;
$$;

create or replace function public.comment_counts(p_ids uuid[])
returns table (post_id uuid, comment_count integer)
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select ids.id, public.public_comment_count(ids.id)
  from unnest(coalesce(p_ids, '{}'::uuid[])) as ids(id);
$$;

-- 공개 목록 뷰: 기존 컬럼 이름·순서는 유지하고 comment_count 만 마지막에 붙입니다.
-- CREATE OR REPLACE 는 기존 GRANT, 소유자, 이 뷰를 참조하는 객체를 지우지 않습니다.
-- DROP / CASCADE 는 사용하지 않습니다. 컬럼 순서가 아래와 다르면 이 문장이 실패하고 트랜잭션이 롤백됩니다.
-- 저장소 기준 현재 뷰(ai-columns.sql 이후) 컬럼 순서와 같아야 합니다.
-- 집계 함수는 숫자만 반환하고 본문·작성자는 포함하지 않습니다.
create or replace view public.public_posts as
select
  p.id, p.is_virtual, p.data_source, p.title, p.experience_type, p.career_field,
  p.experience_subtype, p.campus_experience_kind, p.related_courses, p.preparation_period,
  p.short_tip, p.content, p.preparation_process, p.difficulties, p.advice_to_juniors,
  p.job_detail, p.tags, p.ai_summary,
  public.public_author_label(p.visibility, p.author_name, p.career_field) as author_name,
  p.visibility, p.consent, p.review_status, p.view_count, p.created_at, p.updated_at,
  p.like_count,
  p.ai_tags,
  p.ai_status,
  public.public_comment_count(p.id) as comment_count
from public.posts p
where p.consent = '동의' and p.review_status = '승인';

-- 기존 select 권한을 유지합니다. 새 역할은 추가하지 않습니다.
grant select on public.public_posts to anon, authenticated;

create or replace function public.comment_readable(p_comment public.post_comments, p_post public.posts)
returns boolean
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_parent public.post_comments%rowtype;
  v_private boolean;
begin
  if p_comment.id is null or p_post.id is null then
    return false;
  end if;
  if p_post.consent is distinct from '동의' or p_post.review_status is distinct from '승인' then
    return public.is_admin();
  end if;
  v_private := p_comment.is_private;
  if p_comment.parent_id is not null then
    select * into v_parent from public.post_comments where id = p_comment.parent_id;
    v_private := v_private or coalesce(v_parent.is_private, false);
  end if;
  if not v_private then
    return true;
  end if;
  if public.is_admin() then
    return true;
  end if;
  if auth.uid() is not null and p_comment.author_id = auth.uid() then
    return true;
  end if;
  if p_post.submitted_by is not null and p_post.submitted_by = auth.uid() then
    return true;
  end if;
  if v_parent.id is not null and v_parent.author_id = auth.uid() then
    return true;
  end if;
  return false;
end;
$$;

create or replace function public.comment_row_json(p_comment public.post_comments, p_post public.posts)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_can boolean := public.comment_readable(p_comment, p_post);
  v_post_author boolean := p_post.submitted_by is not null and p_comment.author_id = p_post.submitted_by;
begin
  if p_comment.deleted_at is not null then
    return jsonb_build_object(
      'id', p_comment.id,
      'post_id', p_comment.post_id,
      'parent_id', p_comment.parent_id,
      'deleted', true,
      'is_private', false,
      'redacted', true,
      'body', null,
      'author_label', null,
      'is_post_author', false,
      'created_at', null,
      'updated_at', null,
      'can_edit', false,
      'can_reply', false
    );
  end if;
  if not v_can then
    return jsonb_build_object(
      'id', p_comment.id,
      'post_id', p_comment.post_id,
      'parent_id', p_comment.parent_id,
      'deleted', false,
      'is_private', true,
      'redacted', true,
      'body', null,
      'author_label', null,
      'is_post_author', false,
      'created_at', p_comment.created_at,
      'updated_at', null,
      'can_edit', false,
      'can_reply', false
    );
  end if;
  return jsonb_build_object(
    'id', p_comment.id,
    'post_id', p_comment.post_id,
    'parent_id', p_comment.parent_id,
    'deleted', false,
    'is_private', p_comment.is_private,
    'redacted', false,
    'body', p_comment.body,
    'author_label', public.comment_author_label(p_comment.author_id),
    'is_post_author', v_post_author,
    'created_at', p_comment.created_at,
    'updated_at', p_comment.updated_at,
    'can_edit', auth.uid() is not null and p_comment.author_id = auth.uid(),
    'can_reply', p_comment.parent_id is null
  );
end;
$$;

create or replace function public.list_post_comments(p_post_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_rows jsonb;
begin
  select * into v_post from public.posts where id = p_post_id;
  if v_post.id is null then
    return jsonb_build_object('ok', false, 'error', '게시글을 찾을 수 없습니다.');
  end if;
  if (v_post.consent is distinct from '동의' or v_post.review_status is distinct from '승인')
     and not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', '공개된 게시글의 댓글만 볼 수 있습니다.', 'comments', '[]'::jsonb, 'comment_count', 0);
  end if;
  select coalesce(jsonb_agg(public.comment_row_json(c, v_post) order by c.created_at asc), '[]'::jsonb)
    into v_rows
  from public.post_comments c
  where c.post_id = p_post_id;
  return jsonb_build_object(
    'ok', true,
    'comments', v_rows,
    'comment_count', public.public_comment_count(p_post_id)
  );
end;
$$;

create or replace function public.assert_comment_body(p_body text)
returns text
language plpgsql
immutable
set search_path = public, extensions, pg_temp
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
begin
  if char_length(v_body) < 1 then
    raise exception '댓글 내용을 입력해 주세요.';
  end if;
  if char_length(v_body) > 1000 then
    raise exception '댓글은 1000자까지 작성할 수 있습니다.';
  end if;
  return v_body;
end;
$$;

create or replace function public.create_post_comment(
  p_post_id uuid,
  p_parent_id uuid,
  p_body text,
  p_is_private boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_parent public.post_comments%rowtype;
  v_body text;
  v_private boolean := coalesce(p_is_private, false);
  v_id uuid;
  v_row public.post_comments%rowtype;
begin
  if auth.uid() is null or not public.can_write_comment() then
    return jsonb_build_object('ok', false, 'error', '댓글을 작성하려면 학교 계정으로 로그인해야 합니다.');
  end if;
  if not public.is_admin()
     and exists (
       select 1 from public.post_comments
       where author_id = auth.uid()
         and created_at > now() - interval '1 minute'
       having count(*) >= 5
     ) then
    return jsonb_build_object('ok', false, 'error', '댓글을 너무 자주 등록하고 있습니다. 잠시 후 다시 시도해 주세요.');
  end if;
  select * into v_post from public.posts where id = p_post_id;
  if v_post.id is null or v_post.consent is distinct from '동의' or v_post.review_status is distinct from '승인' then
    return jsonb_build_object('ok', false, 'error', '공개된 게시글에만 댓글을 작성할 수 있습니다.');
  end if;
  begin
    v_body := public.assert_comment_body(p_body);
  exception when others then
    return jsonb_build_object('ok', false, 'error', sqlerrm);
  end;
  if p_parent_id is not null then
    select * into v_parent from public.post_comments where id = p_parent_id and post_id = p_post_id;
    if v_parent.id is null or v_parent.deleted_at is not null then
      return jsonb_build_object('ok', false, 'error', '답글을 달 댓글을 찾을 수 없습니다.');
    end if;
    if v_parent.parent_id is not null then
      return jsonb_build_object('ok', false, 'error', '답글에는 다시 답글을 달 수 없습니다.');
    end if;
    if not public.comment_readable(v_parent, v_post) then
      return jsonb_build_object('ok', false, 'error', '이 댓글에는 답글을 작성할 수 없습니다.');
    end if;
    v_private := v_parent.is_private;
  end if;
  if exists (
    select 1 from public.post_comments
    where post_id = p_post_id
      and author_id = auth.uid()
      and deleted_at is null
      and btrim(body) = v_body
      and created_at > now() - interval '2 minutes'
  ) then
    return jsonb_build_object('ok', false, 'error', '같은 댓글이 방금 등록되었습니다.');
  end if;
  insert into public.post_comments (post_id, parent_id, author_id, body, is_private)
  values (p_post_id, p_parent_id, auth.uid(), v_body, v_private)
  returning * into v_row;
  return jsonb_build_object(
    'ok', true,
    'comment', public.comment_row_json(v_row, v_post),
    'comment_count', public.public_comment_count(p_post_id)
  );
end;
$$;

create or replace function public.update_post_comment(p_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_row public.post_comments%rowtype;
  v_post public.posts%rowtype;
  v_body text;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', '로그인이 필요합니다.');
  end if;
  select * into v_row from public.post_comments where id = p_id;
  if v_row.id is null or v_row.deleted_at is not null or v_row.author_id is distinct from auth.uid() then
    return jsonb_build_object('ok', false, 'error', '본인 댓글만 수정할 수 있습니다.');
  end if;
  select * into v_post from public.posts where id = v_row.post_id;
  if v_post.consent is distinct from '동의' or v_post.review_status is distinct from '승인' then
    return jsonb_build_object('ok', false, 'error', '공개된 게시글의 댓글만 수정할 수 있습니다.');
  end if;
  begin
    v_body := public.assert_comment_body(p_body);
  exception when others then
    return jsonb_build_object('ok', false, 'error', sqlerrm);
  end;
  update public.post_comments
  set body = v_body, updated_at = now()
  where id = p_id and author_id = auth.uid() and deleted_at is null
  returning * into v_row;
  return jsonb_build_object('ok', true, 'comment', public.comment_row_json(v_row, v_post));
end;
$$;

create or replace function public.delete_post_comment(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_row public.post_comments%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', '로그인이 필요합니다.');
  end if;
  update public.post_comments
  set deleted_at = now(), body = '', updated_at = now()
  where id = p_id and author_id = auth.uid() and deleted_at is null
  returning * into v_row;
  if v_row.id is null then
    return jsonb_build_object('ok', false, 'error', '본인 댓글만 삭제할 수 있습니다.');
  end if;
  return jsonb_build_object(
    'ok', true,
    'comment_count', public.public_comment_count(v_row.post_id)
  );
end;
$$;

create or replace function public.list_admin_comments(p_limit integer default 80)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 80), 1), 200);
  v_rows jsonb;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', '관리자만 댓글을 관리할 수 있습니다.');
  end if;
  select coalesce(jsonb_agg(row_to_json(x)::jsonb), '[]'::jsonb)
    into v_rows
  from (
    select
      c.id,
      c.post_id,
      p.title as post_title,
      c.parent_id,
      case when c.deleted_at is null then c.body else null end as body,
      c.is_private,
      c.deleted_at is not null as deleted,
      c.created_at,
      c.updated_at,
      public.comment_author_label(c.author_id) as author_label
    from public.post_comments c
    join public.posts p on p.id = c.post_id
    order by c.created_at desc
    limit v_limit
  ) x;
  return jsonb_build_object('ok', true, 'comments', v_rows);
end;
$$;

create or replace function public.admin_delete_comment(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post uuid;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', '관리자만 댓글을 삭제할 수 있습니다.');
  end if;
  update public.post_comments
  set deleted_at = now(), body = '', updated_at = now()
  where id = p_id and deleted_at is null
  returning post_id into v_post;
  if v_post is null then
    return jsonb_build_object('ok', false, 'error', '삭제할 댓글을 찾을 수 없습니다.');
  end if;
  return jsonb_build_object('ok', true, 'comment_count', public.public_comment_count(v_post));
end;
$$;

create or replace function public.report_target_ok(p_post_id uuid, p_comment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1 from public.posts
    where id = p_post_id
  )
  and (
    p_comment_id is null
    or exists (
      select 1 from public.post_comments c
      where c.id = p_comment_id
        and c.post_id = p_post_id
        and c.deleted_at is null
    )
  );
$$;

-- reports 는 이미 RLS가 켜져 있습니다. 여기서 RLS를 끄거나 기존 행을 바꾸지 않습니다.
-- 관리자 SELECT/UPDATE 정책은 그대로 둡니다. INSERT 만 대상 검증으로 바꿉니다.
-- comment_id 가 없는 기존 게시글 신고는 report_target_ok 가 그대로 허용합니다.
drop policy if exists reports_insert_anyone on public.reports;
create policy reports_insert_anyone on public.reports
  for insert
  to anon, authenticated
  with check (public.report_target_ok(post_id, comment_id));

alter table public.post_comments enable row level security;
revoke all on public.post_comments from public, anon, authenticated;

revoke all on function public.can_write_comment() from public;
revoke all on function public.comment_author_label(uuid) from public;
revoke all on function public.public_comment_count(uuid) from public;
revoke all on function public.comment_counts(uuid[]) from public;
revoke all on function public.comment_readable(public.post_comments, public.posts) from public, anon, authenticated;
revoke all on function public.comment_row_json(public.post_comments, public.posts) from public, anon, authenticated;
revoke all on function public.list_post_comments(uuid) from public;
revoke all on function public.assert_comment_body(text) from public, anon, authenticated;
revoke all on function public.create_post_comment(uuid, uuid, text, boolean) from public;
revoke all on function public.update_post_comment(uuid, text) from public;
revoke all on function public.delete_post_comment(uuid) from public;
revoke all on function public.list_admin_comments(integer) from public;
revoke all on function public.admin_delete_comment(uuid) from public;
revoke all on function public.report_target_ok(uuid, uuid) from public;

grant execute on function public.can_write_comment() to anon, authenticated;
grant execute on function public.public_comment_count(uuid) to anon, authenticated;
grant execute on function public.comment_counts(uuid[]) to anon, authenticated;
grant execute on function public.list_post_comments(uuid) to anon, authenticated;
grant execute on function public.create_post_comment(uuid, uuid, text, boolean) to authenticated;
grant execute on function public.update_post_comment(uuid, text) to authenticated;
grant execute on function public.delete_post_comment(uuid) to authenticated;
grant execute on function public.list_admin_comments(integer) to authenticated;
grant execute on function public.admin_delete_comment(uuid) to authenticated;
grant execute on function public.report_target_ok(uuid, uuid) to anon, authenticated;

commit;
