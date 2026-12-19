-- AI 동의 검증을 ai-v2로 변경하고 본인·관리자 버전 확인 및 학내 요약 비공개 처리를 적용합니다.
-- 기존 동의 이력과 글 내용은 바꾸지 않습니다. enforce는 켜지 않습니다.
-- 적용 전 privacy-consent-v1.sql이 이미 적용되어 있어야 합니다.
-- 함수가 없으면 중단합니다.

begin;

do $$
declare
  v_def text;
begin
  if to_regprocedure('public.assert_consent_payload(jsonb)') is null then
    raise exception 'assert_consent_payload가 없어 중단합니다.';
  end if;
  select pg_get_functiondef('public.assert_consent_payload(jsonb)'::regprocedure) into v_def;
  if v_def not like '%author-profile-v1%' or v_def not like '%ai-v1-draft%' then
    raise exception '현재 동의 함수가 author-profile-v1 및 ai-v1-draft 기준이 아니어서 중단합니다.';
  end if;
end $$;

create or replace function public.assert_consent_payload(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if auth.uid() is null or public.can_submit_experience() is distinct from true then
    raise exception '로그인 후 글을 등록해 주세요.' using errcode = '42501';
  end if;
  if p_payload->'privacy_consent' is distinct from 'true'::jsonb
    or (p_payload->>'privacy_consent_version') is distinct from 'privacy-v1-draft'
    or (p_payload->>'public_consent_version') is distinct from 'public-v1-draft'
    or (p_payload->>'ai_consent_version') is distinct from 'ai-v2'
    or (p_payload->>'author_profile_consent_version') is distinct from 'author-profile-v1'
    or coalesce(p_payload->>'consent', '') not in ('동의', '미동의')
    or coalesce(p_payload->>'ai_consent', '') not in ('동의', '미동의')
    or coalesce(p_payload->>'author_profile_consent', '') not in ('동의', '미동의') then
    raise exception '동의 항목을 확인해 주세요.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.assert_consent_payload(jsonb) from public, anon, authenticated;

-- Only a school-authenticated owner or admin can see the matching version.
create or replace function public.current_ai_consent_version(p_id uuid)
returns text language sql stable security definer set search_path = pg_catalog, pg_temp
as $$
  select case when e.accepted = (p.ai_consent = '동의') and e.actor_id = p.submitted_by
              then e.consent_version end
  from public.posts p
  join lateral (
    select accepted, consent_version, actor_id from public.post_consent_events
    where post_id = p.id and consent_type = 'ai'
    order by recorded_at desc, id desc limit 1
  ) e on true
  where p.id = p_id and public.is_school_member()
    and (p.submitted_by = auth.uid() or public.is_admin());
$$;
revoke all on function public.current_ai_consent_version(uuid) from public, anon;
grant execute on function public.current_ai_consent_version(uuid) to authenticated;

-- Preserve the existing campus filter and column order. Do not expose the ledger.
create or replace view public.public_posts as
select p.id, p.is_virtual, p.data_source, p.title, p.experience_type, p.career_field,
  p.experience_subtype, p.campus_experience_kind, p.related_courses, p.preparation_period,
  p.short_tip, p.content, p.preparation_process, p.difficulties, p.advice_to_juniors,
  p.job_detail, p.tags, case when p.ai_consent = '동의' then p.ai_summary else '{}'::text[] end as ai_summary,
  case when p.author_profile_consent = '동의'
    then public.public_author_label(p.visibility,p.author_name,p.career_field)
    else '익명' end as author_name,
  p.visibility, p.consent, p.review_status, p.view_count, p.created_at, p.updated_at, p.like_count,
  case when p.ai_consent = '동의' then p.ai_tags else '{}'::text[] end as ai_tags,
  p.ai_status, public.public_comment_count(p.id) as comment_count,
  p.content_doc, p.preparation_doc, p.difficulties_doc, p.advice_doc,
  case when p.ai_consent = '동의' then '동의' else '미동의' end as ai_consent
from public.posts p
where p.consent = '동의' and p.review_status = '승인' and public.can_read_campus_content();
revoke select on public.public_posts from public, anon;
notify pgrst, 'reload schema';
commit;
