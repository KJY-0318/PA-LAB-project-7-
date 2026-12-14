-- 공개 목록에는 AI 동의 값 자체를 내려주지 않고,
-- 공개 동의·승인·AI 동의가 모두 있는 글의 ai_tags만 노출한다.
-- posts.ai_tags와 동의 기록은 변경하지 않는다.
-- 적용 후에만 운영에 반영한다. 되돌리기는 public-ai-tags-mask-rollback.sql.

begin;

create or replace view public.public_posts as
select
  p.id, p.is_virtual, p.data_source, p.title, p.experience_type, p.career_field,
  p.experience_subtype, p.campus_experience_kind, p.related_courses, p.preparation_period,
  p.short_tip, p.content, p.preparation_process, p.difficulties, p.advice_to_juniors,
  p.job_detail, p.tags, p.ai_summary,
  public.public_author_label(p.visibility, p.author_name, p.career_field) as author_name,
  p.visibility, p.consent, p.review_status, p.view_count, p.created_at, p.updated_at,
  p.like_count,
  case
    when p.ai_consent = '동의' then p.ai_tags
    else '{}'::text[]
  end as ai_tags,
  p.ai_status,
  public.public_comment_count(p.id) as comment_count,
  p.content_doc,
  p.preparation_doc,
  p.difficulties_doc,
  p.advice_doc
from public.posts p
where p.consent = '동의' and p.review_status = '승인';

grant select on public.public_posts to anon, authenticated;

notify pgrst, 'reload schema';

commit;
