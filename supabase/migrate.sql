-- =============================================================================
-- 기존 데이터 보존용 마이그레이션
-- 경로: supabase/migrate.sql
-- 대상: 이미 supabase/schema.sql(또는 이전 버전)을 실행한 프로젝트
-- 방법: SQL Editor에 이 파일 전체 붙여넣기 → Run
-- 게시글·프로필 행은 삭제하지 않습니다.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;
grant usage on schema public to anon, authenticated;
grant usage on schema extensions to anon, authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text not null default '',
  role text not null default 'student' check (role in ('student', 'admin')),
  created_at timestamptz not null default now()
);

alter table public.posts add column if not exists related_courses text[] not null default '{}';
alter table public.posts add column if not exists job_detail text not null default '';
alter table public.posts add column if not exists campus_experience_kind text not null default '';
alter table public.posts add column if not exists preparation_process text not null default '';
alter table public.posts add column if not exists difficulties text not null default '';
alter table public.posts add column if not exists advice_to_juniors text not null default '';
alter table public.posts add column if not exists is_virtual boolean not null default false;
alter table public.posts add column if not exists data_source text not null default 'user';
alter table public.posts alter column consent set default '미동의';
alter table public.posts alter column review_status set default '검토대기';

create table if not exists public.submission_lookups (
  post_id uuid primary key references public.posts (id) on delete cascade,
  submitter_code text not null unique,
  token_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.submission_lookup_log (
  id bigint generated always as identity primary key,
  submitter_code text,
  client_addr inet,
  success boolean not null default false,
  attempted_at timestamptz not null default now()
);

create index if not exists submission_lookup_log_recent_idx
  on public.submission_lookup_log (submitter_code, attempted_at desc);
create index if not exists posts_related_courses_gin_idx
  on public.posts using gin (related_courses);

-- 기존 Auth 사용자 프로필 보충 (role은 덮어쓰지 않음)
insert into public.profiles (id, email, display_name, role)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data->>'display_name', split_part(coalesce(u.email, ''), '@', 1)),
  'student'
from auth.users u
on conflict (id) do update
set email = excluded.email,
    display_name = case
      when public.profiles.display_name in ('', split_part(coalesce(public.profiles.email, ''), '@', 1))
      then excluded.display_name
      else public.profiles.display_name
    end;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(coalesce(new.email, ''), '@', 1)),
    'student'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null then
    raise exception '관리자 권한은 콘솔에서만 지정할 수 있습니다.';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role
  before update on public.profiles
  for each row execute procedure public.protect_profile_role();

create or replace function public.posts_guard_write()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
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
  end if;
  new.updated_at := (timezone('Asia/Seoul', now()))::date;
  return new;
end;
$$;

drop trigger if exists posts_guard_write on public.posts;
drop trigger if exists posts_force_pending_on_insert on public.posts;
drop trigger if exists posts_guard_approval on public.posts;
create trigger posts_guard_write
  before insert or update on public.posts
  for each row execute procedure public.posts_guard_write();

create or replace function public.public_author_label(p_visibility text, p_author_name text, p_career_field text)
returns text
language sql
immutable
set search_path = public, extensions, pg_temp
as $$
  select case p_visibility
    when '실명 공개' then coalesce(nullif(p_author_name, ''), '익명')
    when '진로 분야 중심 공개' then coalesce(p_career_field, '관련') || ' 분야 선배'
    else '익명'
  end;
$$;

create or replace view public.public_posts as
select
  p.id, p.is_virtual, p.data_source, p.title, p.experience_type, p.career_field,
  p.experience_subtype, p.campus_experience_kind, p.related_courses, p.preparation_period,
  p.short_tip, p.content, p.preparation_process, p.difficulties, p.advice_to_juniors,
  p.job_detail, p.tags, p.ai_summary,
  public.public_author_label(p.visibility, p.author_name, p.career_field) as author_name,
  p.visibility, p.consent, p.review_status, p.view_count, p.created_at, p.updated_at
from public.posts p
where p.consent = '동의' and p.review_status = '승인';

create or replace function public.json_text_array(p jsonb, a text, b text)
returns text[]
language sql
immutable
set search_path = public, extensions, pg_temp
as $$
  select case
    when jsonb_typeof(coalesce(p->a, p->b)) = 'array'
      then coalesce(array(select jsonb_array_elements_text(coalesce(p->a, p->b))), '{}'::text[])
    else '{}'::text[]
  end;
$$;

create or replace function public.submit_experience(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_id uuid := gen_random_uuid();
  v_code text;
  v_token text := encode(gen_random_bytes(32), 'hex');
  v_hash text := encode(digest(convert_to(v_token, 'UTF8'), 'sha256'), 'hex');
  v_consent text := coalesce(p_payload->>'consent', '미동의');
  v_type text := coalesce(p_payload->>'experience_type', p_payload->>'experienceType', '합격수기');
  v_subtype text := coalesce(p_payload->>'experience_subtype', p_payload->>'experienceSubtype', '기타');
begin
  if coalesce(p_payload->>'title', '') = '' or coalesce(p_payload->>'content', '') = '' then
    raise exception '제목과 본문을 입력해 주세요.';
  end if;
  if v_consent not in ('동의', '미동의') then
    v_consent := '미동의';
  end if;

  v_code := 'GC-' || upper(replace(v_id::text, '-', ''));

  insert into public.posts (
    id, is_virtual, data_source, title, experience_type, career_field, experience_subtype,
    campus_experience_kind, related_courses, preparation_period, short_tip, content,
    preparation_process, difficulties, advice_to_juniors, job_detail, tags, ai_summary,
    summary_source, author_name, visibility, consent, review_status, submitted_by,
    owner_email, submitter_code
  ) values (
    v_id, false, 'user',
    left(p_payload->>'title', 200),
    v_type,
    coalesce(p_payload->>'career_field', p_payload->>'careerField', '기타'),
    v_subtype,
    coalesce(
      p_payload->>'campus_experience_kind',
      p_payload->>'campusExperienceKind',
      case when v_type = '학교생활경험' then v_subtype else '' end
    ),
    public.json_text_array(p_payload, 'related_courses', 'relatedCourses'),
    coalesce(p_payload->>'preparation_period', p_payload->>'preparationPeriod', '해당 없음'),
    coalesce(p_payload->>'short_tip', p_payload->>'shortTip', ''),
    p_payload->>'content',
    coalesce(p_payload->>'preparation_process', p_payload->>'preparationProcess', ''),
    coalesce(p_payload->>'difficulties', ''),
    coalesce(p_payload->>'advice_to_juniors', p_payload->>'adviceToJuniors', ''),
    coalesce(p_payload->>'job_detail', p_payload->>'jobDetail', ''),
    public.json_text_array(p_payload, 'tags', 'tags'),
    public.json_text_array(p_payload, 'ai_summary', 'aiSummary'),
    coalesce(p_payload->>'summary_source', p_payload->>'summarySource', 'rule-based'),
    coalesce(nullif(p_payload->>'author_name', ''), nullif(p_payload->>'authorName', ''), '익명'),
    coalesce(p_payload->>'visibility', '진로 분야 중심 공개'),
    v_consent,
    '검토대기',
    auth.uid(),
    coalesce(p_payload->>'owner_email', p_payload->>'ownerEmail', ''),
    v_code
  );

  insert into public.submission_lookups (post_id, submitter_code, token_hash)
  values (v_id, v_code, v_hash);

  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'submitter_code', v_code,
    'lookup_token', v_token,
    'review_status', '검토대기'
  );
end;
$$;

create or replace function public.lookup_submission(p_code text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_code text := trim(coalesce(p_code, ''));
  v_token text := trim(coalesce(p_token, ''));
  v_hash text;
  v_ip inet := inet_client_addr();
  v_count int;
  v_row public.posts%rowtype;
  v_matched boolean := false;
begin
  if v_code = '' or v_token = '' then
    return jsonb_build_object('ok', false, 'error', '접수번호와 확인 토큰을 모두 입력해 주세요.');
  end if;

  v_hash := encode(digest(convert_to(v_token, 'UTF8'), 'sha256'), 'hex');

  select count(*) into v_count
  from public.submission_lookup_log
  where attempted_at > now() - interval '15 minutes'
    and (
      submitter_code = v_code
      or (v_ip is not null and client_addr = v_ip)
    );

  if v_count >= 20 then
    return jsonb_build_object('ok', false, 'error', '조회 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  end if;

  select p.* into v_row
  from public.posts p
  join public.submission_lookups s on s.post_id = p.id
  where s.submitter_code = v_code
    and s.token_hash = v_hash;
  v_matched := found;

  insert into public.submission_lookup_log (submitter_code, client_addr, success)
  values (v_code, v_ip, v_matched);

  if not v_matched then
    return jsonb_build_object('ok', false, 'error', '일치하는 제출 내역이 없습니다.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'title', v_row.title,
    'experience_type', v_row.experience_type,
    'career_field', v_row.career_field,
    'experience_subtype', v_row.experience_subtype,
    'consent', v_row.consent,
    'review_status', v_row.review_status,
    'review_reason', v_row.review_reason,
    'submitter_code', v_row.submitter_code,
    'created_at', v_row.created_at,
    'is_virtual', v_row.is_virtual,
    'data_source', v_row.data_source
  );
end;
$$;

alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.submission_lookups enable row level security;
alter table public.submission_lookup_log enable row level security;

drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_update_own_profile on public.profiles;
drop policy if exists profiles_select_own_or_admin on public.profiles;
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_select_own on public.profiles for select
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own_profile on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists posts_select_owner on public.posts;
drop policy if exists posts_select_admin on public.posts;
drop policy if exists posts_update_admin on public.posts;
drop policy if exists posts_delete_admin on public.posts;
drop policy if exists posts_select_public on public.posts;
drop policy if exists posts_insert_anyone on public.posts;
create policy posts_select_owner on public.posts for select
  using (submitted_by is not null and submitted_by = auth.uid());
create policy posts_select_admin on public.posts for select
  using (public.is_admin());
create policy posts_update_admin on public.posts for update
  using (public.is_admin()) with check (public.is_admin());
create policy posts_delete_admin on public.posts for delete
  using (public.is_admin());

revoke all on function public.is_admin() from public;
revoke all on function public.submit_experience(jsonb) from public;
revoke all on function public.lookup_submission(text, text) from public;
revoke all on function public.public_author_label(text, text, text) from public;
revoke all on function public.json_text_array(jsonb, text, text) from public;

grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.submit_experience(jsonb) to anon, authenticated;
grant execute on function public.lookup_submission(text, text) to anon, authenticated;
grant execute on function public.public_author_label(text, text, text) to anon, authenticated;
grant execute on function public.json_text_array(jsonb, text, text) to anon, authenticated;
grant select on public.public_posts to anon, authenticated;
grant usage on schema extensions to anon, authenticated;
