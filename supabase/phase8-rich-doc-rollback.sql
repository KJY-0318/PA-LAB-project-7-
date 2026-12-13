-- phase8 롤백은 문서 JSON을 삭제하지 않습니다.
-- 이미 저장된 서식과 사진 배치는 posts의 네 컬럼에 그대로 둡니다.
-- 새 저장 함수의 실행 권한과 문서 트리거만 거둡니다.
-- 오래된 문서를 비우는 트리거도 거둡니다. set_post_media의 문서 사진 보호는 그대로 둡니다.
-- 공개 뷰를 이전 모양으로 되돌리면 독자는 서식 대신 일반 텍스트를 보게 됩니다.
-- 그 경우에도 컬럼 데이터는 삭제하지 않습니다.

begin;

revoke all on function public.save_post_documents(uuid, integer, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.commit_rich_post(uuid, integer, jsonb, jsonb) from public, anon, authenticated;
drop trigger if exists post_revisions_apply_documents on public.post_revisions;
drop trigger if exists post_revisions_z_apply_documents on public.post_revisions;
drop trigger if exists post_revisions_a_prepare_documents on public.post_revisions;
drop trigger if exists posts_b_validate_rich_docs on public.posts;
drop trigger if exists posts_a_clear_stale_rich_docs on public.posts;
drop function if exists public.posts_clear_stale_rich_docs();

create or replace function public.posts_close_open_revision()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op <> 'UPDATE' or old.review_status is distinct from '승인' then
    return new;
  end if;
  if coalesce(current_setting('pa.applying_revision', true), '') = '1' then
    return new;
  end if;
  if new.title is not distinct from old.title
    and new.content is not distinct from old.content
    and new.preparation_process is not distinct from old.preparation_process
    and new.difficulties is not distinct from old.difficulties
    and new.advice_to_juniors is not distinct from old.advice_to_juniors
    and new.review_status is not distinct from old.review_status
    and new.review_reason is not distinct from old.review_reason
    and new.edit_version is not distinct from old.edit_version then
    return new;
  end if;
  update public.post_revisions
    set status = '반려',
        review_reason = '공개본이 수정되어 이 수정본은 최신 공개본을 덮어쓸 수 없습니다.',
        reviewed_at = now(),
        reviewed_by = auth.uid(),
        updated_at = now()
    where post_id = new.id and status in ('검토대기', '수정 요청');
  return new;
end;
$$;

revoke all on function public.posts_close_open_revision() from public, anon, authenticated;

commit;
