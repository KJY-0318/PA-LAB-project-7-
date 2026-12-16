-- 공개 미리보기. public_posts 와 RLS, 학내 인증 함수는 바꾸지 않습니다.
-- 본문은 120자 한 줄만 만들고, 전체 본문 컬럼은 반환하지 않습니다.
-- 태그는 posts.tags 최대 2개입니다. AI 요약, 작성자, 사진 경로는 포함하지 않습니다.
-- 운영 데이터베이스에는 적용하지 않습니다.

begin;

create or replace view public.post_previews as
select
  p.id,
  p.title,
  p.experience_type,
  p.career_field,
  p.experience_subtype,
  p.created_at,
  left(
    btrim(
      regexp_replace(
        regexp_replace(coalesce(p.content, ''), E'[\\n\\r\\t]+', ' ', 'g'),
        E'\\s{2,}',
        ' ',
        'g'
      )
    ),
    120
  ) as preview_line,
  p.tags[1:2] as preview_tags
from public.posts p
where p.consent = '동의'
  and p.review_status = '승인';

alter view public.post_previews set (security_invoker = false);

revoke all on public.post_previews from public, anon, authenticated;
grant select on public.post_previews to anon, authenticated;

notify pgrst, 'reload schema';

commit;
