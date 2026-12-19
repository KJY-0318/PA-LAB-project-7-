-- post_previews 조회만 닫습니다. 다른 뷰와 테이블 권한은 건드리지 않습니다.
-- 적용 전 supabase/privacy-readonly-check.sql 결과를 확인하세요.
-- post-previews.sql을 다시 실행하면 조회 권한이 다시 열릴 수 있으므로 재적용하지 마세요.

begin;

revoke select on public.post_previews from public, anon, authenticated;

commit;
