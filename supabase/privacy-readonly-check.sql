-- 읽기 전용 확인. 이 파일은 권한, 정책, 데이터를 바꾸지 않습니다.
-- 운영자가 결과를 확인한 뒤에만 증분 SQL 적용 여부를 결정합니다.

select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('post_previews', 'public_posts', 'posts', 'post_comments', 'post_media')
order by table_name, grantee, privilege_type;

select c.relname, c.reloptions
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('post_previews', 'public_posts');

select pg_get_viewdef('public.post_previews'::regclass, true) as post_previews_def;
select pg_get_viewdef('public.public_posts'::regclass, true) as public_posts_def;

select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('posts', 'post_comments', 'post_media', 'profiles')
order by tablename, policyname;

select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'is_school_member', 'is_admin', 'list_cover_paths', 'list_post_media',
    'list_post_comments', 'list_my_comments', 'comment_readable'
  )
order by p.proname;

select routine_name, grantee, privilege_type
from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name in ('list_cover_paths', 'list_post_media', 'list_post_comments', 'is_school_member')
order by routine_name, grantee;

select id, name, public
from storage.buckets
where id = 'post-media' or name = 'post-media';
