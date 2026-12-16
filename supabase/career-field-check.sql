-- 진로 분야 검사에 전문직을 포함합니다.
-- 기존 게시글 행은 지우거나 바꾸지 않습니다.
-- Supabase SQL Editor에서 이 파일만 한 번 실행하면 됩니다.

alter table public.posts drop constraint if exists posts_career_field_check;

alter table public.posts
  add constraint posts_career_field_check
  check (career_field in ('공무원', '공기업', '사기업', '전문직', '대학원 진학', '기타'));
