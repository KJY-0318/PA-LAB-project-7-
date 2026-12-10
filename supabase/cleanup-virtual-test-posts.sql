-- =============================================================================
-- 가상·테스트 게시물만 정리 (실제 작성자 글·관리자 계정·테이블은 건드리지 않음)
-- 1) 아래 SELECT를 먼저 실행해 대상을 확인하세요.
-- 2) 목록이 맞으면 같은 파일 하단 DELETE만 실행하세요.
-- =============================================================================

-- [1단계] 삭제 대상 확인
select
  id,
  is_virtual,
  data_source,
  title,
  author_name,
  consent,
  review_status,
  submitter_code,
  created_at
from public.posts
where is_virtual = true
   or data_source = 'seed'
   or title like '[가상]%'
   or submitter_code like 'GC-SEED%'
   or title like '연결 테스트 글%'
   or title = '웹 등록 연결 테스트'
   or title = '미동의 승인차단 테스트'
order by created_at desc;

-- [2단계] 위 SELECT 결과가 맞을 때만 실행
-- delete from public.posts
-- where is_virtual = true
--    or data_source = 'seed'
--    or title like '[가상]%'
--    or submitter_code like 'GC-SEED%'
--    or title like '연결 테스트 글%'
--    or title = '웹 등록 연결 테스트'
--    or title = '미동의 승인차단 테스트';
