-- 마이페이지에서 로그인 사용자가 자신이 단 댓글만 보게 합니다.
-- Supabase SQL Editor에서 이 파일만 한 번 실행하면 됩니다.
-- 댓글 행, 게시글, 기존 함수는 지우거나 바꾸지 않습니다.

begin;

create or replace function public.list_my_comments(p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_rows jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', '로그인한 뒤 댓글을 볼 수 있습니다.');
  end if;
  select coalesce(jsonb_agg(row_to_json(x)::jsonb), '[]'::jsonb)
    into v_rows
  from (
    select
      c.id,
      c.post_id,
      p.title as post_title,
      c.parent_id,
      case when c.deleted_at is null then c.body else null end as body,
      c.is_private,
      c.deleted_at is not null as deleted,
      c.created_at,
      (p.consent = '동의' and p.review_status = '승인') as post_public
    from public.post_comments c
    join public.posts p on p.id = c.post_id
    where c.author_id = auth.uid()
    order by c.created_at desc
    limit v_limit
  ) x;
  return jsonb_build_object('ok', true, 'comments', v_rows);
end;
$$;

revoke all on function public.list_my_comments(integer) from public;
grant execute on function public.list_my_comments(integer) to authenticated;

create or replace function public.list_comments_on_my_posts(p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_rows jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', '로그인한 뒤 댓글을 볼 수 있습니다.');
  end if;
  select coalesce(jsonb_agg(row_to_json(x)::jsonb), '[]'::jsonb)
    into v_rows
  from (
    select
      c.id,
      c.post_id,
      p.title as post_title,
      c.parent_id,
      case when c.deleted_at is null then c.body else null end as body,
      c.is_private,
      c.deleted_at is not null as deleted,
      c.created_at,
      public.comment_author_label(c.author_id) as author_label,
      (p.consent = '동의' and p.review_status = '승인') as post_public
    from public.post_comments c
    join public.posts p on p.id = c.post_id
    where p.submitted_by = auth.uid()
      and c.author_id is distinct from auth.uid()
    order by c.created_at desc
    limit v_limit
  ) x;
  return jsonb_build_object('ok', true, 'comments', v_rows);
end;
$$;

revoke all on function public.list_comments_on_my_posts(integer) from public;
grant execute on function public.list_comments_on_my_posts(integer) to authenticated;

notify pgrst, 'reload schema';

commit;
