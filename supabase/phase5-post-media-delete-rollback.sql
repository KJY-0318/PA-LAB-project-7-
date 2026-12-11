-- 5단계 되돌리기. 게시글, 수정본, 이미 업로드된 Storage 파일은 삭제하지 않습니다.
-- post_media 행과 삭제 이력도 남겨 둡니다. Storage 정책을 함수보다 먼저 제거합니다.

begin;

drop trigger if exists posts_block_pending_media on public.posts;
drop trigger if exists posts_publish_media on public.posts;
drop trigger if exists posts_queue_media_delete on public.posts;
drop trigger if exists post_revisions_a_keep_media on public.post_revisions;
drop trigger if exists post_revisions_apply_media on public.post_revisions;
drop trigger if exists post_revisions_block_pending_media on public.post_revisions;

drop policy if exists post_media_insert_owner on storage.objects;
drop policy if exists post_media_select_allowed on storage.objects;
drop policy if exists post_media_delete_owner on storage.objects;

drop function if exists public.sweep_orphan_media();
drop function if exists public.note_media_cleanup_error(text, text);
drop function if exists public.complete_media_cleanup(text[]);
drop function if exists public.claim_media_cleanup(text[]);
drop function if exists public.purge_media_cleanup(text[]);
drop function if exists public.confirm_media_cleanup(text[]);
drop function if exists public.list_media_cleanup();
drop function if exists public.list_cover_paths(uuid[]);
drop function if exists public.list_post_media(uuid, uuid);
drop function if exists public.set_post_media(uuid, jsonb, integer, integer);
drop function if exists public.set_post_media(uuid, jsonb, integer, boolean);
drop function if exists public.finalize_post_media(uuid, text, integer, integer, text);
drop function if exists public.prepare_post_media(uuid, boolean, integer, integer);
drop function if exists public.prepare_post_media(uuid, boolean);
drop function if exists public.begin_post_media(uuid, integer, integer);
drop function if exists public.delete_post(uuid, text, integer);
drop function if exists public.posts_block_pending_media();
drop function if exists public.posts_publish_media();
drop function if exists public.revisions_keep_media_body();
drop function if exists public.revisions_apply_media();
drop function if exists public.revisions_block_pending_media();
drop function if exists public.posts_queue_media_delete();
drop function if exists public.queue_media_cleanup(uuid, text[]);
drop function if exists public.media_change_allowed();
drop function if exists public.can_delete_media_path(text);
drop function if exists public.can_stage_media_path(text);
drop function if exists public.can_read_media_path(text);

commit;
