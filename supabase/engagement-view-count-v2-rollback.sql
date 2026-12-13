-- =============================================================================
-- 조회수 집계 v2 복구
-- 이 파일을 먼저 실행한 뒤 프런트엔드를 이전 버전으로 되돌립니다.
-- 2인자와 3인자 RPC를 모두 제공하므로 어느 배포 버전도 중간에 실패하지 않습니다.
-- 새 post_views 행, request_id 및 posts.view_count는 보존합니다.
-- 일별 고유 인덱스는 이미 같은 날 여러 열람이 있을 수 있어 복구하지 않습니다.
-- 기존 한국시간 날짜당 제한은 게시물 행 잠금과 RPC 검사로 다시 적용합니다.
-- =============================================================================

begin;

create or replace function public.record_public_view(p_post_id uuid, p_viewer_key text, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_key text := btrim(coalesce(p_viewer_key, ''));
  v_views integer;
  v_public boolean;
  v_view_id uuid;
begin
  if p_post_id is null or p_request_id is null or v_key !~ '^[A-Za-z0-9:_-]{8,80}$' then
    return jsonb_build_object('ok', false, 'error', '잘못된 요청입니다.');
  end if;
  if not public.engagement_rate_ok('view', v_key, 40) then
    return jsonb_build_object('ok', false, 'error', '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  end if;

  select public.is_public_experience(p_post_id) into v_public;
  if not v_public then
    return jsonb_build_object('ok', false, 'error', '공개된 게시물만 집계됩니다.');
  end if;

  perform 1 from public.posts where id = p_post_id for update;
  select public.is_public_experience(p_post_id) into v_public;
  if not v_public then
    return jsonb_build_object('ok', false, 'error', '공개된 게시물만 집계됩니다.');
  end if;

  if exists (
    select 1 from public.post_views
    where post_id = p_post_id
      and viewer_key = v_key
      and (viewed_at at time zone 'Asia/Seoul')::date = (timezone('Asia/Seoul', now()))::date
  ) then
    select view_count into v_views from public.posts where id = p_post_id;
    return jsonb_build_object('ok', true, 'counted', false, 'view_count', coalesce(v_views, 0));
  end if;

  insert into public.post_views (post_id, viewer_key, request_id)
  values (p_post_id, v_key, p_request_id)
  on conflict (post_id, request_id) where request_id is not null do nothing
  returning id into v_view_id;

  if v_view_id is null then
    select view_count into v_views from public.posts where id = p_post_id;
    return jsonb_build_object('ok', true, 'counted', false, 'view_count', coalesce(v_views, 0));
  end if;

  update public.posts
  set view_count = view_count + 1
  where id = p_post_id
    and consent = '동의'
    and review_status = '승인'
  returning view_count into v_views;

  if v_views is null then
    raise exception 'public_post_changed';
  end if;
  return jsonb_build_object('ok', true, 'counted', true, 'view_count', v_views);
end;
$$;

-- 구버전 클라이언트용 호환 함수. 24시간 정책과 행 잠금은 위 함수에서 처리합니다.
create or replace function public.record_public_view(p_post_id uuid, p_viewer_key text)
returns jsonb
language sql
security definer
set search_path = public, extensions, pg_temp
as $$
  select public.record_public_view(p_post_id, p_viewer_key, gen_random_uuid());
$$;

revoke all on function public.record_public_view(uuid, text, uuid) from public;
revoke all on function public.record_public_view(uuid, text) from public;
grant execute on function public.record_public_view(uuid, text, uuid) to anon, authenticated;
grant execute on function public.record_public_view(uuid, text) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
