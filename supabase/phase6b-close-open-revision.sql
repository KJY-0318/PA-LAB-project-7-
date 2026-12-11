-- 승인된 글에 검토 대기 수정본이 있어도 공개본 수정을 막지 않습니다.
-- 수정본 행은 지우지 않고 반려로 닫아, 이후 승인이 최신 공개본을 덮지 못하게 합니다.
-- phase6 적용 후 이 파일만 실행합니다.

begin;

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

drop trigger if exists posts_a_close_open_revision on public.posts;
create trigger posts_a_close_open_revision
  before update on public.posts
  for each row execute procedure public.posts_close_open_revision();

revoke all on function public.posts_close_open_revision() from public, anon, authenticated;

commit;
