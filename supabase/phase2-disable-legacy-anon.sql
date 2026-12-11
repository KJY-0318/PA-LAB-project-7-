-- =============================================================================
-- 신규 웹사이트 배포가 끝난 뒤에만 실행하세요.
-- 비로그인 RPC 등록을 끄고 anon의 submit_experience 실행 권한을 회수합니다.
-- 게시글·계정은 삭제하지 않습니다.
-- =============================================================================

begin;

insert into public.site_settings (key, value, updated_at)
values ('allow_legacy_anon_submit', 'false'::jsonb, now())
on conflict (key) do update
  set value = 'false'::jsonb,
      updated_at = now();

revoke all on function public.submit_experience(jsonb) from public, anon;
grant execute on function public.submit_experience(jsonb) to authenticated;

commit;
