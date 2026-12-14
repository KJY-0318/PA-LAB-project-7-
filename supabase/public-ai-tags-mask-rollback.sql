-- public_posts의 ai_tags 노출을 이 변경 전 정의로 되돌린다.
-- 동의 설정, 게시물, AI 태그 저장값은 건드리지 않는다.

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
  p.ai_tags,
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
