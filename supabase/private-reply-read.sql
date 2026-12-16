-- 비밀 댓글을 쓴 사람이 그 댓글에 달린 답글을 읽을 수 있게 합니다.
-- Supabase SQL Editor에서 이 파일만 한 번 실행하면 됩니다.
-- 댓글 행은 지우거나 바꾸지 않습니다.

begin;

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

notify pgrst, 'reload schema';

commit;
