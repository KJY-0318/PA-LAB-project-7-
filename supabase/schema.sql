-- =============================================================================
-- 신규 설치용
-- 경로: supabase/schema.sql
-- 대상: 아직 테이블을 만들지 않은 프로젝트
-- 방법: Supabase → SQL Editor → New query → 이 파일 전체 붙여넣기 → Run
-- 이미 테이블이 있으면 이 파일 대신 supabase/migrate.sql 을 실행하세요.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

grant usage on schema public to anon, authenticated;
grant usage on schema extensions to anon, authenticated;
revoke all on schema public from public;

-- 프로필
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text not null default '',
  role text not null default 'student' check (role in ('student', 'admin')),
  created_at timestamptz not null default now()
);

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

-- 게시글 (등록 양식 필드 포함: 전공과목 related_courses, 직무 상세 job_detail 등)
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  is_virtual boolean not null default false,
  data_source text not null default 'user' check (data_source in ('seed', 'user')),
  title text not null,
  experience_type text not null check (experience_type in ('합격수기', '학교생활경험')),
  career_field text not null check (
    career_field in ('공무원', '공기업', '사기업', '전문직', '대학원 진학', '기타')
  ),
  experience_subtype text not null,
  campus_experience_kind text not null default '',
  related_courses text[] not null default '{}',
  preparation_period text not null default '해당 없음' check (
    preparation_period in ('3개월 미만', '3~6개월', '6개월~1년', '1~2년', '2년 이상', '해당 없음')
  ),
  short_tip text not null default '',
  content text not null,
  preparation_process text not null default '',
  difficulties text not null default '',
  advice_to_juniors text not null default '',
  job_detail text not null default '',
  tags text[] not null default '{}',
  ai_summary text[] not null default '{}',
  ai_tags text[] not null default '{}',
  ai_generated_at timestamptz,
  ai_status text not null default 'none' check (ai_status in ('none', 'pending', 'ready', 'failed', 'skipped')),
  ai_content_hash text not null default '',
  summary_source text not null default 'rule-based',
  author_name text not null default '익명',
  visibility text not null default '진로 분야 중심 공개' check (
    visibility in ('실명 공개', '진로 분야 중심 공개', '완전 익명')
  ),
  consent text not null default '미동의' check (consent in ('동의', '미동의')),
  ai_consent text not null default '미동의' check (ai_consent in ('동의', '미동의')),
  review_status text not null default '검토대기' check (
    review_status in ('검토대기', '수정 요청', '승인', '반려', '비공개')
  ),
  review_reason text not null default '',
  reviewed_at date,
  reviewed_by uuid references public.profiles (id),
  submitted_by uuid references auth.users (id),
  owner_email text not null default '',
  submitter_code text not null unique,
  view_count integer not null default 0 check (view_count >= 0),
  like_count integer not null default 0 check (like_count >= 0),
  created_at date not null default (timezone('Asia/Seoul', now()))::date,
  updated_at date not null default (timezone('Asia/Seoul', now()))::date,
  constraint posts_subtype_pass_chk check (
    experience_type <> '합격수기'
    or experience_subtype in (
      '공무원 시험', '공기업 취업', '사기업 취업', '전문직 시험',
      '자격증 취득', '대학원 진학', '기타'
    )
  ),
  constraint posts_subtype_campus_chk check (
    experience_type <> '학교생활경험'
    or experience_subtype in (
      '공모전', '인턴십', '현장실습', '교환학생',
      '대외활동', '동아리 및 학회', '교내 프로그램', '기타'
    )
  )
);

create index posts_public_list_idx
  on public.posts (created_at desc)
  where consent = '동의' and review_status = '승인';
create index posts_filter_idx
  on public.posts (experience_type, career_field, experience_subtype);
create index posts_review_idx
  on public.posts (review_status, created_at desc);
create index posts_tags_gin_idx
  on public.posts using gin (tags);
create index posts_ai_tags_gin_idx
  on public.posts using gin (ai_tags);
create index posts_ai_status_idx
  on public.posts (ai_status);
create index posts_related_courses_gin_idx
  on public.posts using gin (related_courses);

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
      new.ai_summary := '{}';
      new.ai_tags := '{}';
      new.ai_status := 'none';
      new.ai_content_hash := '';
      new.ai_generated_at := null;
      new.summary_source := 'rule-based';
      if new.consent is null then
        new.consent := '미동의';
      end if;
      if new.ai_consent is null or new.ai_consent not in ('동의', '미동의') then
        new.ai_consent := '미동의';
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
      new.ai_summary := old.ai_summary;
      new.ai_tags := old.ai_tags;
      new.ai_status := old.ai_status;
      new.ai_content_hash := old.ai_content_hash;
      new.ai_generated_at := old.ai_generated_at;
      new.summary_source := old.summary_source;
      new.ai_consent := old.ai_consent;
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

drop trigger if exists posts_guard_write on public.posts;
create trigger posts_guard_write
  before insert or update on public.posts
  for each row execute procedure public.posts_guard_write();

create table public.submission_lookups (
  post_id uuid primary key references public.posts (id) on delete cascade,
  submitter_code text not null unique,
  token_hash text not null,
  created_at timestamptz not null default now()
);

create table public.submission_lookup_log (
  id bigint generated always as identity primary key,
  submitter_code text,
  client_addr inet,
  success boolean not null default false,
  attempted_at timestamptz not null default now()
);
create index submission_lookup_log_recent_idx
  on public.submission_lookup_log (submitter_code, attempted_at desc);

create table public.review_history (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  status text not null check (status in ('검토대기', '수정 요청', '승인', '반려', '비공개')),
  reason text not null default '',
  acted_by uuid references public.profiles (id),
  acted_at date not null default (timezone('Asia/Seoul', now()))::date
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  type text not null default '오류 신고',
  body text not null,
  status text not null default '미처리' check (status in ('미처리', '처리완료')),
  created_at timestamptz not null default now()
);

create table public.post_views (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  viewer_key text not null,
  viewed_at timestamptz not null default now()
);
create unique index post_views_post_viewer_day_uidx
  on public.post_views (
    post_id,
    viewer_key,
    ((viewed_at at time zone 'Asia/Seoul')::date)
  );
create table public.post_likes (
  user_key text not null,
  post_id uuid not null references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_key, post_id)
);
create table public.post_bookmarks (
  user_key text not null,
  post_id uuid not null references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_key, post_id)
);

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
  p.visibility, p.consent, p.review_status, p.view_count, p.created_at, p.updated_at,
  p.like_count,
  p.ai_tags,
  p.ai_status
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
  v_ai_consent text := coalesce(p_payload->>'ai_consent', p_payload->>'aiConsent', '미동의');
  v_type text := coalesce(p_payload->>'experience_type', p_payload->>'experienceType', '합격수기');
  v_subtype text := coalesce(p_payload->>'experience_subtype', p_payload->>'experienceSubtype', '기타');
begin
  if coalesce(p_payload->>'title', '') = '' or coalesce(p_payload->>'content', '') = '' then
    raise exception '제목과 본문을 입력해 주세요.';
  end if;
  if v_consent not in ('동의', '미동의') then
    v_consent := '미동의';
  end if;
  if v_ai_consent not in ('동의', '미동의') then
    v_ai_consent := '미동의';
  end if;

  v_code := 'GC-' || upper(replace(v_id::text, '-', ''));

  insert into public.posts (
    id, is_virtual, data_source, title, experience_type, career_field, experience_subtype,
    campus_experience_kind, related_courses, preparation_period, short_tip, content,
    preparation_process, difficulties, advice_to_juniors, job_detail, tags, ai_summary,
    ai_tags, summary_source, author_name, visibility, consent, ai_consent, review_status,
    submitted_by, owner_email, submitter_code, ai_status, ai_content_hash, ai_generated_at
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
    '{}',
    '{}',
    'rule-based',
    coalesce(nullif(p_payload->>'author_name', ''), nullif(p_payload->>'authorName', ''), '익명'),
    coalesce(p_payload->>'visibility', '진로 분야 중심 공개'),
    v_consent,
    v_ai_consent,
    '검토대기',
    auth.uid(),
    coalesce(p_payload->>'owner_email', p_payload->>'ownerEmail', ''),
    v_code,
    'none',
    '',
    null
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

-- FOUND가 INSERT에 덮이지 않도록 v_matched 사용.
-- 실패 시 RAISE 대신 JSON을 반환해 조회 로그가 커밋되도록 함.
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
alter table public.review_history enable row level security;
alter table public.reports enable row level security;
alter table public.post_views enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_bookmarks enable row level security;

create policy profiles_select_own on public.profiles for select
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own_profile on public.profiles for update
  using (id = auth.uid()) with check (id = auth.uid());
create policy posts_select_owner on public.posts for select
  using (submitted_by is not null and submitted_by = auth.uid());
create policy posts_select_admin on public.posts for select
  using (public.is_admin());
create policy posts_update_admin on public.posts for update
  using (public.is_admin()) with check (public.is_admin());
create policy posts_delete_admin on public.posts for delete
  using (public.is_admin());
create policy lookups_admin_only on public.submission_lookups for all
  using (public.is_admin()) with check (public.is_admin());
create policy review_history_admin on public.review_history for all
  using (public.is_admin()) with check (public.is_admin());
create policy reports_insert_anyone on public.reports for insert with check (true);
create policy reports_admin_read on public.reports for select using (public.is_admin());
create policy reports_admin_update on public.reports for update using (public.is_admin());

revoke all on public.posts from public, anon, authenticated;
revoke all on public.submission_lookups from public, anon, authenticated;
revoke all on public.submission_lookup_log from public, anon, authenticated;
revoke all on public.review_history from public, anon, authenticated;
revoke all on public.reports from public, anon, authenticated;
revoke all on public.post_views from public, anon, authenticated;
revoke all on public.post_likes from public, anon, authenticated;
revoke all on public.post_bookmarks from public, anon, authenticated;
revoke all on public.profiles from public, anon, authenticated;

grant select on public.public_posts to anon, authenticated;
grant select, update, delete on public.posts to authenticated;
grant select, insert, update, delete on public.review_history to authenticated;
grant insert on public.reports to anon, authenticated;
grant select, update on public.reports to authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.submission_lookups to authenticated;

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

create or replace function public.record_public_view(p_post_id uuid, p_viewer_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_key text := btrim(coalesce(p_viewer_key, ''));
  v_counted boolean := false;
  v_views int;
begin
  if p_post_id is null or v_key !~ '^[A-Za-z0-9:_-]{8,80}$' then
    return jsonb_build_object('ok', false, 'error', '잘못된 요청입니다.');
  end if;
  if not public.is_public_experience(p_post_id) then
    return jsonb_build_object('ok', false, 'error', '공개된 게시물만 집계됩니다.');
  end if;

  if exists (
    select 1 from public.post_views
    where post_id = p_post_id
      and viewer_key = v_key
      and viewed_at > now() - interval '24 hours'
  ) then
    select view_count into v_views from public.posts where id = p_post_id;
    return jsonb_build_object('ok', true, 'counted', false, 'view_count', coalesce(v_views, 0));
  end if;

  insert into public.post_views (post_id, viewer_key)
  values (p_post_id, v_key);

  update public.posts
  set view_count = view_count + 1
  where id = p_post_id
  returning view_count into v_views;
  v_counted := true;

  return jsonb_build_object('ok', true, 'counted', v_counted, 'view_count', coalesce(v_views, 0));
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
begin
  if p_post_id is null or v_key !~ '^[A-Za-z0-9:_-]{8,80}$' then
    return jsonb_build_object('ok', false, 'error', '잘못된 요청입니다.');
  end if;
  if not public.is_public_experience(p_post_id) then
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
end;
$$;

revoke all on function public.record_public_view(uuid, text) from public;
revoke all on function public.toggle_public_like(uuid, text) from public;
revoke all on function public.is_public_experience(uuid) from public;
grant execute on function public.record_public_view(uuid, text) to anon, authenticated;
grant execute on function public.toggle_public_like(uuid, text) to anon, authenticated;
grant execute on function public.is_public_experience(uuid) to anon, authenticated;
