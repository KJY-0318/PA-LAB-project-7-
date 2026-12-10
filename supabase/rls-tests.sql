-- =============================================================================
-- RLS 점검용 (SQL Editor에서 한 블록씩 실행)
-- 실제 서비스 데이터가 있는 프로젝트에서는 시드만 확인하세요.
-- =============================================================================

-- A. 공개 목록: 동의+승인 글만, 작성자 표시명은 공개 설정에 따름
select id, title, author_name, visibility, consent, review_status, is_virtual, data_source
from public.public_posts;

-- B. posts 테이블에는 owner_email / submitter_code 가 있지만
--    public_posts 뷰에는 없어야 합니다. (컬럼이 보이면 실패)
-- select owner_email from public.public_posts;  -- 오류가 나야 정상

-- C. 비로그인 등록 (anon 키로 앱에서 호출하는 것과 동일하게 쓰려면
--    Dashboard → API 가 아니라 앱 연동 후 확인하세요.)
-- select public.submit_experience(jsonb_build_object(
--   'title', '테스트 제출',
--   'content', '본문',
--   'short_tip', '팁',
--   'experience_type', '합격수기',
--   'career_field', '공무원',
--   'experience_subtype', '공무원 시험',
--   'consent', '미동의'
-- ));

-- D. 관리자 지정 (SQL Editor에서만 가능. 앱에서는 역할 변경이 거절되어야 함)
-- update public.profiles set role = 'admin' where email = '조교이메일@gachon.ac.kr';

-- E. 역할별 기대 결과
-- 방문자(anon)
--   public_posts SELECT 가능
--   posts SELECT 불가(권한 없음 또는 0건)
--   submit_experience, lookup_submission EXECUTE 가능
--   post_likes / post_bookmarks SELECT 불가
--
-- 일반 로그인(student)
--   자신의 profiles만 SELECT/UPDATE (role 변경 시 오류)
--   남의 posts 행 SELECT 불가
--   public_posts만으로 공개글 조회
--
-- 제출자
--   lookup_submission(접수번호, 토큰)으로 본인 상태만 조회
--   잘못된 토큰 20회/15분이면 차단
--
-- 관리자(admin)
--   posts 전체 SELECT, 승인/반려 UPDATE
--   consent = 미동의 인 글은 승인 시 오류
