-- =============================================================================
-- 경로: supabase/rls-tests.sql
-- SQL Editor에서 블록 단위로 실행하세요.
-- =============================================================================

-- A. 공개 목록 (동의+승인만, 표시 이름은 공개 설정 반영)
select id, title, author_name, visibility, consent, review_status, is_virtual, data_source, related_courses
from public.public_posts;

-- B. public_posts 에 owner_email / submitter_code 컬럼이 없어야 합니다.
--    아래를 실행했을 때 오류가 나면 정상입니다.
-- select owner_email from public.public_posts;

-- C. 잘못된 토큰: 예외가 아니라 ok=false JSON이어야 하고, 로그가 남아야 합니다.
-- select public.lookup_submission('GC-NOT-EXIST', 'wrong-token');
-- select count(*) from public.submission_lookup_log
-- where submitter_code = 'GC-NOT-EXIST' and success = false;

-- D. 기존 Auth 사용자 프로필 누락 여부
-- select u.id, u.email, p.role
-- from auth.users u
-- left join public.profiles p on p.id = u.id
-- where p.id is null;
-- 결과가 0행이면 정상입니다.

-- E. 관리자 지정 (SQL Editor에서만)
-- update public.profiles set role = 'admin' where email = '조교이메일@gachon.ac.kr';
