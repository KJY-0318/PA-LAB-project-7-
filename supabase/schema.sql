-- =============================================================================
-- 가천대학교 행정학과 경험정보 통합 플랫폼
-- Supabase SQL Editor에 이 파일 전체를 복사해 한 번에 실행하면 됩니다.
-- 실행 전: 새 프로젝트에서 1회만 실행하세요. 이미 만든 테이블이 있으면 오류가 납니다.
-- =============================================================================

-- 0) 확장
create extension if not exists "pgcrypto";

-- 1) 관리자 여부 확인 (RLS에서 사용)
create table if not exists public.profiles (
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
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

-- 회원가입 시 프로필 자동 생성 (기본 역할: student)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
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

-- 2) 게시글 (등록 양식 + 검색 필터 + 검토 상태)
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  -- 가상 시드 vs 실제 제출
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
  summary_source text not null default 'rule-based',

  author_name text not null default '익명',
  visibility text not null default '진로 분야 중심 공개' check (
    visibility in ('실명 공개', '진로 분야 중심 공개', '완전 익명')
  ),
  consent text not null default '동의' check (consent in ('동의', '미동의')),

  review_status text not null default '검토대기' check (
    review_status in ('검토대기', '수정 요청', '승인', '반려', '비공개')
  ),
  review_reason text not null default '',
  reviewed_at date,
  reviewed_by uuid references public.profiles (id),

  -- 로그인 제출자(선택). 비로그인 제출은 null
  submitted_by uuid references auth.users (id),
  owner_email text not null default '',
  submitter_code text not null unique,

  view_count integer not null default 0 check (view_count >= 0),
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

-- 3) 제출 조회용 비밀값 (접수번호 + 토큰 해시). 일반 SELECT로 노출하지 않음
create table public.submission_lookups (
  post_id uuid primary key references public.posts (id) on delete cascade,
  submitter_code text not null unique,
  token_hash text not null,
  created_at timestamptz not null default now()
);

-- 4) 검토 이력
create table public.review_history (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  status text not null check (status in ('검토대기', '수정 요청', '승인', '반려', '비공개')),
  reason text not null default '',
  acted_by uuid references public.profiles (id),
  acted_at date not null default (timezone('Asia/Seoul', now()))::date
);

-- 5) 오류·신고
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  type text not null default '오류 신고',
  body text not null,
  status text not null default '미처리' check (status in ('미처리', '처리완료')),
  created_at timestamptz not null default now()
);

-- 6) 조회·좋아요·북마크 (현재는 브라우저 저장. 이후 연동용)
create table public.post_views (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  viewer_key text not null,
  viewed_at timestamptz not null default now()
);

create unique index post_views_once_per_day_idx
  on public.post_views (post_id, viewer_key, ((viewed_at at time zone 'Asia/Seoul')::date));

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

-- 7) 비관리자 INSERT 시 검토대기·실제데이터로 고정
create or replace function public.posts_force_pending_on_insert()
returns trigger
language plpgsql
as $$
begin
  -- 웹(anon/로그인한 비관리자)에서 넣을 때만 강제. SQL Editor(postgres) 시드 INSERT는 그대로 둠.
  if coalesce(auth.role(), '') in ('anon', 'authenticated') and not public.is_admin() then
    new.review_status := '검토대기';
    new.review_reason := '';
    new.reviewed_at := null;
    new.reviewed_by := null;
    new.is_virtual := false;
    new.data_source := 'user';
    new.view_count := 0;
    if new.submitter_code is null or new.submitter_code = '' then
      new.submitter_code := 'GC-' || upper(replace(new.id::text, '-', ''));
    end if;
  end if;
  new.updated_at := (timezone('Asia/Seoul', now()))::date;
  return new;
end;
$$;

drop trigger if exists posts_force_pending_on_insert on public.posts;
create trigger posts_force_pending_on_insert
  before insert on public.posts
  for each row execute procedure public.posts_force_pending_on_insert();

-- 승인 규칙: 공개동의 없는 글은 승인 불가 (현재 관리자 화면과 동일)
create or replace function public.posts_guard_approval()
returns trigger
language plpgsql
as $$
begin
  if new.review_status = '승인' and new.consent <> '동의' then
    raise exception '공개동의가 없는 게시글은 승인할 수 없습니다.';
  end if;
  return new;
end;
$$;

drop trigger if exists posts_guard_approval on public.posts;
create trigger posts_guard_approval
  before update of review_status on public.posts
  for each row execute procedure public.posts_guard_approval();

-- 8) 공개 목록용 뷰 (토큰 해시·이메일 제외)
create or replace view public.public_posts
with (security_invoker = true) as
select
  id,
  is_virtual,
  data_source,
  title,
  experience_type,
  career_field,
  experience_subtype,
  campus_experience_kind,
  related_courses,
  preparation_period,
  short_tip,
  content,
  preparation_process,
  difficulties,
  advice_to_juniors,
  tags,
  ai_summary,
  author_name,
  visibility,
  consent,
  review_status,
  view_count,
  created_at,
  updated_at
from public.posts
where consent = '동의'
  and review_status = '승인';

-- 9) 제출 조회 RPC (접수번호 + SHA-256 토큰 해시)
create or replace function public.lookup_submission(p_code text, p_token_hash text)
returns table (
  id uuid,
  title text,
  experience_type text,
  career_field text,
  experience_subtype text,
  consent text,
  review_status text,
  review_reason text,
  submitter_code text,
  created_at date,
  is_virtual boolean,
  data_source text
)
language sql
security definer
set search_path = public
as $$
  select
    p.id,
    p.title,
    p.experience_type,
    p.career_field,
    p.experience_subtype,
    p.consent,
    p.review_status,
    p.review_reason,
    p.submitter_code,
    p.created_at,
    p.is_virtual,
    p.data_source
  from public.posts p
  join public.submission_lookups s on s.post_id = p.id
  where s.submitter_code = trim(p_code)
    and s.token_hash = lower(trim(p_token_hash));
$$;

-- 10) RLS
alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.submission_lookups enable row level security;
alter table public.review_history enable row level security;
alter table public.reports enable row level security;
alter table public.post_views enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_bookmarks enable row level security;

-- profiles
create policy profiles_select_own_or_admin
  on public.profiles for select
  using (id = auth.uid() or public.is_admin());

create policy profiles_update_own
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid() and role = (select p.role from public.profiles p where p.id = auth.uid()));

-- posts: 일반 방문자는 공개동의+승인만
create policy posts_select_public
  on public.posts for select
  using (consent = '동의' and review_status = '승인');

create policy posts_select_owner
  on public.posts for select
  using (submitted_by is not null and submitted_by = auth.uid());

create policy posts_select_admin
  on public.posts for select
  using (public.is_admin());

create policy posts_insert_anyone
  on public.posts for insert
  with check (
    review_status = '검토대기'
    and is_virtual = false
    and data_source = 'user'
  );

create policy posts_update_admin
  on public.posts for update
  using (public.is_admin())
  with check (public.is_admin());

create policy posts_delete_admin
  on public.posts for delete
  using (public.is_admin());

-- 조회 비밀값: 직접 조회 금지. 삽입은 본인 글 또는 방금 만든 글
create policy lookups_insert_with_post
  on public.submission_lookups for insert
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_id
        and (
          public.is_admin()
          or p.submitted_by = auth.uid()
          or p.review_status = '검토대기'
        )
    )
  );

create policy lookups_select_admin
  on public.submission_lookups for select
  using (public.is_admin());

-- 검토 이력
create policy review_history_select_admin
  on public.review_history for select
  using (public.is_admin());

create policy review_history_insert_admin
  on public.review_history for insert
  with check (public.is_admin());

-- 신고: 누구나 작성, 관리자만 목록
create policy reports_insert_anyone
  on public.reports for insert
  with check (true);

create policy reports_select_admin
  on public.reports for select
  using (public.is_admin());

create policy reports_update_admin
  on public.reports for update
  using (public.is_admin());

-- 참여 지표: 공개글에 한해 기록
create policy views_insert_public_post
  on public.post_views for insert
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.consent = '동의' and p.review_status = '승인'
    )
  );

create policy views_select_admin
  on public.post_views for select
  using (public.is_admin());

create policy likes_select_public_count
  on public.post_likes for select
  using (true);

create policy likes_write_own_key
  on public.post_likes for all
  using (true)
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.consent = '동의' and p.review_status = '승인'
    )
  );

create policy bookmarks_select_own_or_admin
  on public.post_bookmarks for select
  using (true);

create policy bookmarks_write
  on public.post_bookmarks for all
  using (true)
  with check (
    exists (
      select 1 from public.posts p
      where p.id = post_id and p.consent = '동의' and p.review_status = '승인'
    )
  );

-- 11) 권한
grant usage on schema public to anon, authenticated;

grant select on public.public_posts to anon, authenticated;

revoke all on public.posts from anon, authenticated;
grant insert on public.posts to anon, authenticated;
grant update, delete on public.posts to authenticated;
-- 방문자는 접수번호·이메일을 볼 수 없음. 로그인한 관리자는 전체 컬럼.
grant select (
  id, is_virtual, data_source, title, experience_type, career_field,
  experience_subtype, campus_experience_kind, related_courses,
  preparation_period, short_tip, content, preparation_process,
  difficulties, advice_to_juniors, job_detail, tags, ai_summary,
  summary_source, author_name, visibility, consent, review_status,
  review_reason, view_count, created_at, updated_at
) on public.posts to anon;
grant select on public.posts to authenticated;

grant insert on public.submission_lookups to anon, authenticated;
grant select on public.submission_lookups to authenticated;

grant select, insert on public.review_history to authenticated;
grant insert on public.reports to anon, authenticated;
grant select, update on public.reports to authenticated;

grant insert on public.post_views to anon, authenticated;
grant select on public.post_views to authenticated;
grant select, insert, delete on public.post_likes to anon, authenticated;
grant select, insert, delete on public.post_bookmarks to anon, authenticated;

grant select on public.profiles to authenticated;
grant update on public.profiles to authenticated;

grant execute on function public.lookup_submission(text, text) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- 12) 가상 데이터와 실제 데이터를 구분하는 시드 1건 예시
--    나머지 가상 글은 웹 연동 후 관리자가 넣거나, 다음 단계에서 일괄 INSERT 하면 됩니다.
insert into public.posts (
  is_virtual, data_source, title, experience_type, career_field, experience_subtype,
  preparation_period, short_tip, content, author_name, visibility, consent, review_status,
  tags, ai_summary, summary_source, submitter_code, created_at, updated_at
) values (
  true,
  'seed',
  '[가상] 국가직 9급 행정직 합격 준비 과정',
  '합격수기',
  '공무원',
  '공무원 시험',
  '1~2년',
  '전공과목과 기출을 함께 반복하는 것이 가장 효율적이었습니다.',
  E'행정학과 전공수업을 들으며 행정학 기본 개념을 정리한 뒤, 헌법과 한국사를 병행했습니다.\n\n[가상데이터] 본 게시글은 가천대학교 행정학과 P-실무프로젝트 7조 프로토타입용으로 작성된 가상 사례이며, 실제 선배·졸업생의 경험이 아닙니다.',
  '김가천',
  '실명 공개',
  '동의',
  '승인',
  array['공무원', '행정학', '헌법', '자격증'],
  array[
    '행정학과 전공과목을 활용하여 필기시험의 기초를 마련함.',
    '자격증 취득과 기출 문제풀이를 병행함.',
    '현장실습 경험을 자기소개서와 면접 준비에 활용함.'
  ],
  'seed-example',
  'GC-SEED-P001',
  '2026-11-20',
  '2026-11-22'
);
