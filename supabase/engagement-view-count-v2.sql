-- =============================================================================
-- 조회수 집계 v2 (2026-12-14 개발 기준)
-- 적용 대상: Phase8 및 기존 engagement-rpc.sql 적용이 끝난 운영/스테이징 DB
-- 목적: 기존 2인자 RPC는 일별 제한을 유지하고, 새 3인자 RPC는 페이지 진입별로 멱등 집계
--
-- 보존: 기존 post_views 행과 posts.view_count를 삭제·초기화·재계산하지 않습니다.
--       post_views의 기존 행에는 request_id가 NULL로 남습니다.
-- 정책: 2인자(구 앱)는 한국시간 날짜당 1회, 3인자(신 앱)는 새 페이지 진입마다 1회 추가합니다.
-- 제한: 기존 engagement_rate_ok('view', actor_key, 40) 15분 제한을 유지합니다.
-- 조건: 기존처럼 consent='동의' AND review_status='승인'인 글만 집계합니다.
-- 적용 순서: 백업 확인 -> 이 파일 전체를 SQL Editor에서 1회 실행 -> 코드 배포.
-- 롤백: engagement-view-count-v2-rollback.sql 을 먼저 실행한 뒤
--       이전 프런트엔드 버전으로 되돌립니다.
--       롤백은 새 post_views 행과 view_count를 보존하며 일별 인덱스를 복구하지 않습니다.
-- =============================================================================

begin;

alter table public.post_views
  add column if not exists request_id uuid;

drop index if exists public.post_views_post_viewer_day_uidx;

create unique index if not exists post_views_post_request_uidx
  on public.post_views (post_id, request_id)
  where request_id is not null;

create or replace function public.record_public_view(
  p_post_id uuid,
  p_viewer_key text,
  p_request_id uuid
)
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
  if p_post_id is null
    or p_request_id is null
    or v_key !~ '^[A-Za-z0-9:_-]{8,80}$' then
    return jsonb_build_object('ok', false, 'error', '잘못된 요청입니다.');
  end if;
  if not public.engagement_rate_ok('view', v_key, 40) then
    return jsonb_build_object('ok', false, 'error', '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  end if;

  select public.is_public_experience(p_post_id) into v_public;
  if not v_public then
    return jsonb_build_object('ok', false, 'error', '공개된 게시물만 집계됩니다.');
  end if;

  -- 상태 확인과 집계를 직렬화해 승인 철회와의 경합을 막습니다.
  perform 1 from public.posts where id = p_post_id for update;
  select public.is_public_experience(p_post_id) into v_public;
  if not v_public then
    return jsonb_build_object('ok', false, 'error', '공개된 게시물만 집계됩니다.');
  end if;

  -- 한 페이지 진입의 재전송은 같은 요청 ID로 식별해 한 번만 기록합니다.
  insert into public.post_views (post_id, viewer_key, request_id)
  values (p_post_id, v_key, p_request_id)
  on conflict (post_id, request_id) where request_id is not null do nothing
  returning id into v_view_id;

  if v_view_id is null then
    select view_count into v_views from public.posts where id = p_post_id;
    return jsonb_build_object('ok', true, 'counted', false, 'view_count', coalesce(v_views, 0));
  end if;

  -- 원자적 증가로 기존 누적값을 보존하고 동시 조회의 lost update를 막습니다.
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

-- 구버전 프런트엔드는 계속 이 2인자 서명을 호출합니다.
-- 구버전 정책은 한국시간 날짜당 게시물·브라우저별 1회이며, 행 잠금으로 경합을 직렬화합니다.
create or replace function public.record_public_view(p_post_id uuid, p_viewer_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_key text := btrim(coalesce(p_viewer_key, ''));
  v_day date := (timezone('Asia/Seoul', now()))::date;
  v_views integer;
  v_public boolean;
begin
  if p_post_id is null or v_key !~ '^[A-Za-z0-9:_-]{8,80}$' then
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
      and (viewed_at at time zone 'Asia/Seoul')::date = v_day
  ) then
    select view_count into v_views from public.posts where id = p_post_id;
    return jsonb_build_object('ok', true, 'counted', false, 'view_count', coalesce(v_views, 0));
  end if;

  insert into public.post_views (post_id, viewer_key)
  values (p_post_id, v_key);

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

revoke all on function public.record_public_view(uuid, text) from public;
grant execute on function public.record_public_view(uuid, text) to anon, authenticated;

revoke all on function public.record_public_view(uuid, text, uuid) from public;
grant execute on function public.record_public_view(uuid, text, uuid) to anon, authenticated;

notify pgrst, 'reload schema';

commit;
