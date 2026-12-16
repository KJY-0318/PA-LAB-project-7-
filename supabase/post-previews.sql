-- 공개 미리보기. public_posts, RLS, 학내 인증 함수는 바꾸지 않습니다.
-- 게시글 행과 posts.tags, ai_tags, ai_consent 값은 수정하지 않습니다.
-- preview_tags는 posts.tags 전체입니다.
-- preview_ai_tags는 ai_consent가 동의인 글의 ai_tags만 반환합니다.
-- preview_display_tags는 작성자 태그 뒤에 동의된 AI 태그를 붙이고, 중복을 뺀 뒤 4개까지 반환합니다.
-- 본문은 120자 한 줄만 만들고, 전체 본문 컬럼은 반환하지 않습니다.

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
  p.tags as preview_tags,
  case
    when p.ai_consent = '동의' then coalesce(p.ai_tags, '{}'::text[])
    else '{}'::text[]
  end as preview_ai_tags,
  p.ai_consent,
  (
    select coalesce((array_agg(unique_tags.tag order by unique_tags.ord))[1:4], '{}'::text[])
    from (
      select ranked.tag, ranked.ord
      from (
        select
          btrim(item.tag) as tag,
          item.ord,
          row_number() over (partition by lower(btrim(item.tag)) order by item.ord) as rn
        from (
          select source.tag, source.ordinality as ord
          from unnest(coalesce(p.tags, '{}'::text[])) with ordinality as source(tag, ordinality)
          union all
          select source.tag, 100000 + source.ordinality
          from unnest(
            case
              when p.ai_consent = '동의' then coalesce(p.ai_tags, '{}'::text[])
              else '{}'::text[]
            end
          ) with ordinality as source(tag, ordinality)
        ) as item
        where btrim(coalesce(item.tag, '')) <> ''
      ) as ranked
      where ranked.rn = 1
    ) as unique_tags
  ) as preview_display_tags
from public.posts p
where p.consent = '동의'
  and p.review_status = '승인';

alter view public.post_previews set (security_invoker = false);

revoke all on public.post_previews from public, anon, authenticated;
grant select on public.post_previews to anon, authenticated;

notify pgrst, 'reload schema';

commit;
