-- =============================================================================
-- AI 요약·태그 컬럼 추가 (기존 행 삭제 없음)
-- 경로: supabase/ai-columns.sql
-- 방법: Supabase → SQL Editor → 이 파일 전체 붙여넣기 → Run
-- 중간에 오류가 나면 BEGIN/COMMIT 때문에 전부 롤백됩니다.
-- =============================================================================

begin;

-- 기존 스키마(schema.sql / migrate.sql)에 ai_summary text[] 가 이미 있습니다.
-- 없을 때만 추가합니다. 기존 값은 유지됩니다.
alter table public.posts add column if not exists ai_summary text[] not null default '{}';
alter table public.posts add column if not exists ai_tags text[] not null default '{}';
alter table public.posts add column if not exists ai_generated_at timestamptz;
alter table public.posts add column if not exists ai_status text not null default 'none';
alter table public.posts add column if not exists ai_content_hash text not null default '';
alter table public.posts add column if not exists ai_consent text not null default '미동의';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'posts_ai_status_chk'
  ) then
    alter table public.posts
      add constraint posts_ai_status_chk
      check (ai_status in ('none', 'pending', 'ready', 'failed', 'skipped'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'posts_ai_consent_chk'
  ) then
    alter table public.posts
      add constraint posts_ai_consent_chk
      check (ai_consent in ('동의', '미동의'));
  end if;
end $$;

create index if not exists posts_ai_status_idx on public.posts (ai_status);
create index if not exists posts_ai_tags_gin_idx on public.posts using gin (ai_tags);

-- 제출 시 AI 요약·출처·태그를 클라이언트가 넣지 못하게 고정합니다.
-- 조회수/좋아요는 INSERT 시 0으로 두고, 승인·공개동의 검사는 기존과 같습니다.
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

-- 기존 컬럼 순서·타입 유지. ai_tags, ai_status만 맨 뒤에 추가.
-- (이전에 잘못된 순서로 교체됐어도 DROP 후 재생성하면 데이터가 지워지지 않습니다.)
drop view if exists public.public_posts;
create view public.public_posts as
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

grant select on public.public_posts to anon, authenticated;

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

grant execute on function public.submit_experience(jsonb) to anon, authenticated;

commit;
