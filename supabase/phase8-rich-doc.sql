-- =============================================================================
-- 8단계: 서식 문서 JSON 컬럼 (최종 적용본)
-- 적용 순서: phase7까지 반영된 운영 DB에서 이 파일만 실행합니다.
-- 실행 전 백업: posts, post_media, post_revisions 를 SQL Editor에서 내보내거나 대시보드 백업을 만듭니다.
-- 이 파일은 기존 텍스트 컬럼과 post_media, Storage, 정리 대기열을 바꾸지 않습니다.
-- 문서가 null이면 기존 일반 텍스트와 상단 갤러리를 그대로 사용합니다.
-- 검색과 AI 요약은 계속 content, preparation_process, difficulties, advice_to_juniors 를 읽습니다.
-- 서식과 본문, 사진 목록은 commit_rich_post 한 번으로만 저장합니다.
-- save_post_documents는 더 이상 글을 수정하지 않습니다.
-- 기존 save_my_post·관리자 본문 수정은 텍스트만 바꿉니다. 해당 칸의 텍스트가 바뀌고 *_doc가 같이 안 바뀌면 그 문서를 비웁니다.
-- 기존 set_post_media는 문서가 가리키는 사진을 갤러리 목록에서 빼도 삭제하지 않습니다.
-- 수정본 body에 media가 없으면 공개 사진을 유지합니다. media 배열이 있을 때만 그 목록과 문서 사진을 남기고 나머지를 지웁니다.
-- 사진 위치는 문서의 mediaId에만 둡니다. 서명 URL은 저장하지 않습니다.
-- 수정본 승인 시 mediaId 속성만 바꾸고, 사진 공개 트리거 다음에 문서를 반영합니다.
-- 이미지 노드의 mediaId는 문자열 UUID여야 합니다. 없거나 null이면 거절합니다.
-- 적용 확인:
--   select column_name from information_schema.columns
--     where table_schema = 'public' and table_name = 'posts' and column_name like '%_doc';
--   select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--     where n.nspname = 'public' and proname = 'commit_rich_post';
-- 실패 시: 트랜잭션이 열려 있으면 rollback; 이미 commit 되었으면 phase8-rich-doc-rollback.sql 을 실행합니다.
-- 롤백은 문서 컬럼과 기존 글을 삭제하지 않습니다.
-- =============================================================================

begin;

alter table public.posts
  add column if not exists content_doc jsonb,
  add column if not exists preparation_doc jsonb,
  add column if not exists difficulties_doc jsonb,
  add column if not exists advice_doc jsonb;

comment on column public.posts.content_doc is '서식 문서 버전 1 JSON. null이면 기존 content 텍스트를 표시합니다.';
comment on column public.posts.preparation_doc is '서식 문서 버전 1 JSON. null이면 기존 preparation_process 텍스트를 표시합니다.';
comment on column public.posts.difficulties_doc is '서식 문서 버전 1 JSON. null이면 기존 difficulties 텍스트를 표시합니다.';
comment on column public.posts.advice_doc is '서식 문서 버전 1 JSON. null이면 기존 advice_to_juniors 텍스트를 표시합니다.';

create or replace function public.rich_keys_ok(p_node jsonb, p_keys text[])
returns boolean
language sql
immutable
as $$
  select p_node is not null
    and jsonb_typeof(p_node) = 'object'
    and not exists (
      select 1 from jsonb_object_keys(p_node) as k
      where k <> all (p_keys)
    );
$$;

revoke all on function public.rich_keys_ok(jsonb, text[]) from public, anon, authenticated;

create or replace function public.rich_clean_inline(p_nodes jsonb, p_map jsonb)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_node jsonb;
  v_out jsonb := '[]'::jsonb;
  v_text text;
  v_mark jsonb;
  v_marks jsonb := '[]'::jsonb;
  v_attrs jsonb;
  v_style jsonb := '{}'::jsonb;
  v_id text;
  v_width integer;
  v_built jsonb;
begin
  if p_nodes is null then
    return '[]'::jsonb;
  end if;
  if jsonb_typeof(p_nodes) is distinct from 'array' then
    raise exception 'invalid_rich_doc';
  end if;
  for v_node in select value from jsonb_array_elements(p_nodes) loop
    if jsonb_typeof(v_node) is distinct from 'object' then
      raise exception 'invalid_rich_doc';
    end if;
    if v_node->>'type' = 'text' then
      if not public.rich_keys_ok(v_node, array['type', 'text', 'marks']) then
        raise exception 'invalid_rich_doc';
      end if;
      v_text := v_node->>'text';
      if v_text is null or char_length(v_text) > 20000 or v_text ~* 'data:image|<script|javascript:' then
        raise exception 'invalid_rich_doc';
      end if;
      v_marks := '[]'::jsonb;
      if v_node ? 'marks' then
        if jsonb_typeof(v_node->'marks') is distinct from 'array' or jsonb_array_length(v_node->'marks') > 4 then
          raise exception 'invalid_rich_doc';
        end if;
        for v_mark in select value from jsonb_array_elements(v_node->'marks') loop
          if v_mark->>'type' = 'textStyle' then
            if not public.rich_keys_ok(v_mark, array['type', 'attrs']) or not public.rich_keys_ok(v_mark->'attrs', array['color', 'fontSize']) then
              raise exception 'invalid_rich_doc';
            end if;
            v_style := '{}'::jsonb;
            if (v_mark->'attrs') ? 'color' then
              if coalesce(v_mark->'attrs'->>'color', '') !~ '^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$' then
                raise exception 'invalid_rich_doc';
              end if;
              v_style := v_style || jsonb_build_object('color', v_mark->'attrs'->>'color');
            end if;
            if (v_mark->'attrs') ? 'fontSize' then
              if coalesce(v_mark->'attrs'->>'fontSize', '') not in ('16px', '18px', '20px') then
                raise exception 'invalid_rich_doc';
              end if;
              v_style := v_style || jsonb_build_object('fontSize', v_mark->'attrs'->>'fontSize');
            end if;
            if v_style = '{}'::jsonb then
              raise exception 'invalid_rich_doc';
            end if;
            v_marks := v_marks || jsonb_build_array(jsonb_build_object('type', 'textStyle', 'attrs', v_style));
          elsif coalesce(v_mark->>'type', '') in ('bold', 'italic', 'underline') and public.rich_keys_ok(v_mark, array['type']) then
            v_marks := v_marks || jsonb_build_array(jsonb_build_object('type', v_mark->>'type'));
          else
            raise exception 'invalid_rich_doc';
          end if;
        end loop;
      end if;
      v_built := jsonb_build_object('type', 'text', 'text', v_text);
      if jsonb_array_length(v_marks) > 0 then
        v_built := v_built || jsonb_build_object('marks', v_marks);
      end if;
      v_out := v_out || jsonb_build_array(v_built);
    elsif v_node->>'type' = 'hardBreak' then
      if not public.rich_keys_ok(v_node, array['type']) then
        raise exception 'invalid_rich_doc';
      end if;
      v_out := v_out || jsonb_build_array(jsonb_build_object('type', 'hardBreak'));
    elsif v_node->>'type' = 'image' then
      if not public.rich_keys_ok(v_node, array['type', 'attrs']) or not public.rich_keys_ok(v_node->'attrs', array['mediaId', 'caption', 'width']) then
        raise exception 'invalid_rich_doc';
      end if;
      v_attrs := v_node->'attrs';
      if v_attrs is null or jsonb_typeof(v_attrs) is distinct from 'object'
        or not (v_attrs ? 'mediaId')
        or jsonb_typeof(v_attrs->'mediaId') is distinct from 'string' then
        raise exception 'invalid_rich_doc';
      end if;
      v_id := v_attrs->>'mediaId';
      if p_map is not null and v_id is not null and p_map ? v_id then
        v_id := p_map->>v_id;
      end if;
      if v_id is null or v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
        raise exception 'temporary_media_id';
      end if;
      if v_attrs ? 'width' then
        if jsonb_typeof(v_attrs->'width') is distinct from 'number'
          or (v_attrs->>'width')::numeric <> trunc((v_attrs->>'width')::numeric) then
          raise exception 'invalid_rich_doc';
        end if;
        v_width := (v_attrs->>'width')::integer;
      else
        v_width := 100;
      end if;
      if v_width < 30 or v_width > 100 or char_length(coalesce(v_attrs->>'caption', '')) > 200 then
        raise exception 'invalid_rich_doc';
      end if;
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'type', 'image',
        'attrs', jsonb_build_object('mediaId', v_id, 'caption', coalesce(v_attrs->>'caption', ''), 'width', v_width)
      ));
    else
      raise exception 'invalid_rich_doc';
    end if;
  end loop;
  return v_out;
end;
$$;

revoke all on function public.rich_clean_inline(jsonb, jsonb) from public, anon, authenticated;

create or replace function public.rich_clean_blocks(p_nodes jsonb, p_map jsonb, p_depth integer)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_node jsonb;
  v_out jsonb := '[]'::jsonb;
  v_content jsonb;
  v_level integer;
  v_child jsonb;
begin
  if p_nodes is null or jsonb_typeof(p_nodes) is distinct from 'array' or p_depth > 6 then
    raise exception 'invalid_rich_doc';
  end if;
  for v_node in select value from jsonb_array_elements(p_nodes) loop
    if jsonb_typeof(v_node) is distinct from 'object' then
      raise exception 'invalid_rich_doc';
    end if;
    if v_node->>'type' = 'paragraph' then
      if not public.rich_keys_ok(v_node, array['type', 'content']) then
        raise exception 'invalid_rich_doc';
      end if;
      v_out := v_out || jsonb_build_array(jsonb_build_object('type', 'paragraph', 'content', public.rich_clean_inline(v_node->'content', p_map)));
    elsif v_node->>'type' = 'heading' then
      if not public.rich_keys_ok(v_node, array['type', 'attrs', 'content'])
        or not public.rich_keys_ok(v_node->'attrs', array['level'])
        or jsonb_typeof(v_node->'attrs'->'level') is distinct from 'number' then
        raise exception 'invalid_rich_doc';
      end if;
      v_level := (v_node->'attrs'->>'level')::integer;
      if v_level not in (2, 3) or (v_node->'attrs'->>'level')::numeric <> v_level then
        raise exception 'invalid_rich_doc';
      end if;
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'type', 'heading',
        'attrs', jsonb_build_object('level', v_level),
        'content', public.rich_clean_inline(v_node->'content', p_map)
      ));
    elsif v_node->>'type' in ('bulletList', 'orderedList') then
      if not public.rich_keys_ok(v_node, array['type', 'content']) or jsonb_typeof(v_node->'content') is distinct from 'array' then
        raise exception 'invalid_rich_doc';
      end if;
      for v_child in select value from jsonb_array_elements(v_node->'content') loop
        if v_child->>'type' is distinct from 'listItem' then
          raise exception 'invalid_rich_doc';
        end if;
      end loop;
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'type', v_node->>'type',
        'content', public.rich_clean_blocks(v_node->'content', p_map, p_depth + 1)
      ));
    elsif v_node->>'type' = 'listItem' then
      if not public.rich_keys_ok(v_node, array['type', 'content']) then
        raise exception 'invalid_rich_doc';
      end if;
      v_content := public.rich_clean_blocks(v_node->'content', p_map, p_depth + 1);
      for v_child in select value from jsonb_array_elements(v_content) loop
        if v_child->>'type' not in ('paragraph', 'heading', 'bulletList', 'orderedList') then
          raise exception 'invalid_rich_doc';
        end if;
      end loop;
      v_out := v_out || jsonb_build_array(jsonb_build_object('type', 'listItem', 'content', v_content));
    else
      raise exception 'invalid_rich_doc';
    end if;
  end loop;
  return v_out;
end;
$$;

revoke all on function public.rich_clean_blocks(jsonb, jsonb, integer) from public, anon, authenticated;

create or replace function public.rich_doc_value(p_value jsonb)
returns jsonb
language plpgsql
immutable
as $$
begin
  if p_value is null or p_value = 'null'::jsonb then
    return null;
  end if;
  if octet_length(p_value::text) > 200000
    or not public.rich_keys_ok(p_value, array['version', 'type', 'content'])
    or p_value->>'type' is distinct from 'doc'
    or p_value->>'version' is distinct from '1' then
    raise exception 'invalid_rich_doc';
  end if;
  return jsonb_build_object(
    'version', 1,
    'type', 'doc',
    'content', public.rich_clean_blocks(p_value->'content', null, 0)
  );
end;
$$;

revoke all on function public.rich_doc_value(jsonb) from public, anon, authenticated;

create or replace function public.remap_rich_doc(p_doc jsonb, p_map jsonb)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_map jsonb := coalesce(p_map, '{}'::jsonb);
begin
  if p_doc is null or p_doc = 'null'::jsonb then
    return null;
  end if;
  if jsonb_typeof(v_map) is distinct from 'object' or octet_length(p_doc::text) > 200000 then
    raise exception 'invalid_rich_doc';
  end if;
  if not public.rich_keys_ok(p_doc, array['version', 'type', 'content'])
    or p_doc->>'type' is distinct from 'doc'
    or p_doc->>'version' is distinct from '1' then
    raise exception 'invalid_rich_doc';
  end if;
  return jsonb_build_object(
    'version', 1,
    'type', 'doc',
    'content', public.rich_clean_blocks(p_doc->'content', v_map, 0)
  );
end;
$$;

revoke all on function public.remap_rich_doc(jsonb, jsonb) from public, anon, authenticated;

create or replace function public.doc_media_ids(p_doc jsonb)
returns uuid[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct (m[1])::uuid), '{}')
  from regexp_matches(coalesce(p_doc, '{}'::jsonb)::text, '"mediaId"\s*:\s*"([0-9a-fA-F-]{36})"', 'g') as m;
$$;

revoke all on function public.doc_media_ids(jsonb) from public, anon, authenticated;

create or replace function public.assert_doc_media(p_post_id uuid, p_doc jsonb, p_revision_id uuid)
returns void
language plpgsql
stable
as $$
declare
  v_id uuid;
begin
  if p_doc is null then
    return;
  end if;
  foreach v_id in array public.doc_media_ids(p_doc) loop
    if not exists (
      select 1 from public.post_media m
      where m.id = v_id
        and m.post_id = p_post_id
        and m.state = 'ready'
        and (m.revision_id is null or m.revision_id = p_revision_id)
    ) then
      raise exception 'foreign_media';
    end if;
  end loop;
end;
$$;

revoke all on function public.assert_doc_media(uuid, jsonb, uuid) from public, anon, authenticated;

create or replace function public.set_post_media(p_post_id uuid, p_items jsonb, p_version integer, p_revision_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_item jsonb;
  v_id uuid;
  v_sort integer := 0;
  v_keep uuid[] := '{}';
  v_seen uuid[] := '{}';
  v_paths text[];
  v_next_version integer;
begin
  if auth.uid() is null or not public.media_change_allowed() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 10 then
    return jsonb_build_object('ok', false, 'code', 'limit');
  end if;
  perform public.lock_post_author_edits();
  select * into v_post from public.posts where id = p_post_id for update;
  if not found or (v_post.submitted_by is distinct from auth.uid() and not public.is_admin()) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_version is null or v_post.edit_version is distinct from p_version then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  foreach v_item in array array(select value from jsonb_array_elements(p_items)) loop
    v_id := nullif(v_item->>'id', '')::uuid;
    if v_id is null or v_id = any (v_seen) then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
    if not exists (
      select 1 from public.post_media m
      where m.id = v_id and m.post_id = v_post.id and m.state = 'ready' and m.revision_id is null
    ) then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
    v_seen := v_seen || v_id;
  end loop;
  foreach v_item in array array(select value from jsonb_array_elements(p_items)) loop
    v_id := (v_item->>'id')::uuid;
    v_keep := v_keep || v_id;
    update public.post_media
      set caption = left(coalesce(v_item->>'caption', ''), 200),
          sort_order = v_sort
      where id = v_id and post_id = v_post.id and revision_id is null;
    v_sort := v_sort + 1;
  end loop;
  v_keep := v_keep
    || public.doc_media_ids(v_post.content_doc)
    || public.doc_media_ids(v_post.preparation_doc)
    || public.doc_media_ids(v_post.difficulties_doc)
    || public.doc_media_ids(v_post.advice_doc);
  select coalesce(array_agg(storage_path), '{}') into v_paths
  from public.post_media
  where post_id = v_post.id and revision_id is null and not (id = any (v_keep));
  perform public.queue_media_cleanup(v_post.id, v_paths);
  delete from public.post_media
  where post_id = v_post.id and revision_id is null and not (id = any (v_keep));
  if v_post.review_status = '승인' and v_post.consent = '동의' then
    update public.post_media
      set published = true
      where post_id = v_post.id and id = any (v_keep) and revision_id is null and state = 'ready';
  end if;
  update public.posts set media_pending = false, edit_version = edit_version + 1 where id = v_post.id returning edit_version into v_next_version;
  return jsonb_build_object('ok', true, 'mode', 'inplace', 'paths', to_jsonb(v_paths), 'edit_version', v_next_version, 'revision_version', null);
end;
$$;

create or replace function public.save_post_documents(
  p_id uuid,
  p_version integer,
  p_content_doc jsonb,
  p_preparation_doc jsonb,
  p_difficulties_doc jsonb,
  p_advice_doc jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  return jsonb_build_object('ok', false, 'code', 'use_commit');
end;
$$;

revoke all on function public.save_post_documents(uuid, integer, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;

create or replace view public.public_posts as
select
  p.id, p.is_virtual, p.data_source, p.title, p.experience_type, p.career_field,
  p.experience_subtype, p.campus_experience_kind, p.related_courses, p.preparation_period,
  p.short_tip, p.content, p.preparation_process, p.difficulties, p.advice_to_juniors,
  p.job_detail, p.tags, p.ai_summary,
  public.public_author_label(p.visibility, p.author_name, p.career_field) as author_name,
  p.visibility, p.consent, p.review_status, p.view_count, p.created_at, p.updated_at,
  p.like_count,
  p.ai_tags,
  p.ai_status,
  public.public_comment_count(p.id) as comment_count,
  p.content_doc,
  p.preparation_doc,
  p.difficulties_doc,
  p.advice_doc
from public.posts p
where p.consent = '동의' and p.review_status = '승인';

grant select on public.public_posts to anon, authenticated;

create or replace function public.commit_rich_post(
  p_id uuid,
  p_version integer,
  p_payload jsonb,
  p_media jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_rev public.post_revisions%rowtype;
  v_body jsonb;
  v_content jsonb;
  v_preparation jsonb;
  v_difficulties jsonb;
  v_advice jsonb;
  v_item jsonb;
  v_id uuid;
  v_sort integer := 0;
  v_keep uuid[] := '{}';
  v_doc_ids uuid[] := '{}';
  v_protected uuid[] := '{}';
  v_paths text[];
  v_next integer;
  v_status text;
  v_nonce text;
  v_revision_version integer;
begin
  if auth.uid() is null or not public.can_submit_experience() or not public.media_change_allowed() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_media is null or jsonb_typeof(p_media) is distinct from 'array' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if jsonb_array_length(p_media) > 10 then
    return jsonb_build_object('ok', false, 'code', 'limit');
  end if;
  perform public.lock_post_author_edits();
  select * into v_post from public.posts where id = p_id for update;
  if not found or (v_post.submitted_by is distinct from auth.uid() and not public.is_admin()) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_version is null or v_post.edit_version is distinct from p_version then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  v_body := public.post_form_body(p_payload);
  if coalesce(v_body->>'title', '') = '' or coalesce(v_body->>'content', '') = '' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  v_content := public.rich_doc_value(p_payload->'content_doc');
  v_preparation := public.rich_doc_value(p_payload->'preparation_doc');
  v_difficulties := public.rich_doc_value(p_payload->'difficulties_doc');
  v_advice := public.rich_doc_value(p_payload->'advice_doc');
  perform public.assert_doc_media(v_post.id, v_content, null);
  perform public.assert_doc_media(v_post.id, v_preparation, null);
  perform public.assert_doc_media(v_post.id, v_difficulties, null);
  perform public.assert_doc_media(v_post.id, v_advice, null);
  v_doc_ids := public.doc_media_ids(v_content)
    || public.doc_media_ids(v_preparation)
    || public.doc_media_ids(v_difficulties)
    || public.doc_media_ids(v_advice);
  for v_item in select value from jsonb_array_elements(p_media) loop
    if jsonb_typeof(v_item) is distinct from 'object' then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
    if coalesce(v_item->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
    v_id := (v_item->>'id')::uuid;
    if v_id = any (v_keep) then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
    if not exists (
      select 1 from public.post_media m
      where m.id = v_id and m.post_id = v_post.id and m.state = 'ready' and m.revision_id is null
    ) then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
    v_keep := v_keep || v_id;
  end loop;
  if exists (select 1 from unnest(v_doc_ids) as doc_id where not (doc_id = any (v_keep))) then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_post.review_status = '승인' then
    select * into v_rev from public.post_revisions
    where post_id = v_post.id and status in ('검토대기', '수정 요청', '반려')
    order by updated_at desc
    limit 1
    for update;
    begin
      v_revision_version := nullif(p_payload->>'revision_version', '')::integer;
    exception
      when invalid_text_representation then
        return jsonb_build_object('ok', false, 'code', 'conflict');
    end;
    if v_rev.id is not null and v_rev.version is distinct from v_revision_version then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
    if v_rev.id is null and nullif(p_payload->>'revision_version', '') is not null then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
  end if;
  v_status := case
    when v_post.review_status = '승인' and (v_body->>'consent') = '미동의' and v_post.consent = '동의' then '비공개'
    when v_post.review_status = '승인' then '승인'
    else '검토대기'
  end;
  if v_post.review_status = '승인' and v_status = '승인' then
    insert into public.post_revisions (post_id, status, body, created_by, review_reason)
    values (
      v_post.id,
      '승인',
      jsonb_build_object(
        'title', v_post.title,
        'content', v_post.content,
        'experience_type', v_post.experience_type,
        'career_field', v_post.career_field,
        'experience_subtype', v_post.experience_subtype,
        'campus_experience_kind', v_post.campus_experience_kind,
        'preparation_period', v_post.preparation_period,
        'preparation_process', v_post.preparation_process,
        'difficulties', v_post.difficulties,
        'advice_to_juniors', v_post.advice_to_juniors,
        'job_detail', v_post.job_detail,
        'visibility', v_post.visibility,
        'consent', v_post.consent,
        'ai_consent', v_post.ai_consent,
        'author_name', v_post.author_name,
        'tags', to_jsonb(v_post.tags),
        'related_courses', to_jsonb(v_post.related_courses),
        'content_doc', v_post.content_doc,
        'preparation_doc', v_post.preparation_doc,
        'difficulties_doc', v_post.difficulties_doc,
        'advice_doc', v_post.advice_doc,
        'record_kind', 'author_live_snapshot'
      ),
      auth.uid(),
      '작성자 수정 전 공개본'
    );
  end if;
  if not public.is_admin() then
    v_nonce := encode(extensions.gen_random_bytes(16), 'hex');
    update public.post_author_gate set nonce = v_nonce where id = 1;
    perform set_config('pa.post_author_nonce', v_nonce, true);
  end if;
  update public.posts set
    title = v_body->>'title',
    content = v_body->>'content',
    experience_type = v_body->>'experience_type',
    career_field = v_body->>'career_field',
    experience_subtype = v_body->>'experience_subtype',
    campus_experience_kind = v_body->>'campus_experience_kind',
    preparation_period = v_body->>'preparation_period',
    preparation_process = v_body->>'preparation_process',
    difficulties = v_body->>'difficulties',
    advice_to_juniors = v_body->>'advice_to_juniors',
    job_detail = v_body->>'job_detail',
    visibility = v_body->>'visibility',
    consent = case when v_status = '비공개' then '미동의' else v_body->>'consent' end,
    ai_consent = case
      when v_status = '비공개' and (v_body->>'ai_consent') = '미동의' then '미동의'
      when v_status = '비공개' then ai_consent
      else v_body->>'ai_consent'
    end,
    author_name = v_body->>'author_name',
    tags = public.json_text_array(v_body, 'tags', 'tags'),
    related_courses = public.json_text_array(v_body, 'related_courses', 'relatedCourses'),
    content_doc = v_content,
    preparation_doc = v_preparation,
    difficulties_doc = v_difficulties,
    advice_doc = v_advice,
    review_status = v_status,
    review_reason = '',
    media_pending = false,
    edit_version = edit_version + 1
  where id = v_post.id
  returning edit_version, review_status into v_next, v_status;
  if v_nonce is not null then
    update public.post_author_gate set nonce = '' where id = 1;
    perform set_config('pa.post_author_nonce', '', true);
  end if;
  if v_post.review_status <> '승인' then
    update public.post_revisions
      set status = '반려',
          review_reason = '새 수정이 제출되어 이전 수정본은 승인할 수 없습니다.',
          reviewed_at = now(),
          reviewed_by = auth.uid(),
          updated_at = now()
      where post_id = v_post.id and status in ('검토대기', '수정 요청');
  elsif v_status = '비공개' then
    update public.post_revisions
      set status = '반려',
          review_reason = '공개 동의 철회로 수정본이 무효가 되었습니다.',
          reviewed_at = now(),
          reviewed_by = auth.uid(),
          updated_at = now()
      where post_id = v_post.id and status in ('검토대기', '수정 요청');
  end if;
  insert into public.review_history (post_id, status, reason, acted_by)
  values (
    v_post.id,
    v_status,
    case
      when v_status = '비공개' then '작성자 공개 동의 철회'
      when v_post.review_status = '승인' then '작성자 즉시 수정. 관리자 재승인 기록이 아닙니다.'
      else '작성자 수정 후 재제출'
    end,
    auth.uid()
  );
  select coalesce(array_agg(m.id), '{}'::uuid[]) into v_protected
  from public.post_media m
  where m.post_id = v_post.id
    and m.revision_id is null
    and not (m.id = any (v_keep))
    and exists (
      select 1 from public.post_revisions r
      where r.post_id = v_post.id
        and r.status in ('검토대기', '수정 요청')
        and position(m.id::text in r.body::text) > 0
    );
  for v_item in select value from jsonb_array_elements(p_media) loop
    update public.post_media
      set caption = left(coalesce(v_item->>'caption', ''), 200),
          sort_order = v_sort
      where id = (v_item->>'id')::uuid and post_id = v_post.id and revision_id is null;
    v_sort := v_sort + 1;
  end loop;
  select coalesce(array_agg(storage_path), '{}') into v_paths
  from public.post_media
  where post_id = v_post.id
    and revision_id is null
    and not (id = any (v_keep))
    and not (id = any (v_protected));
  perform public.queue_media_cleanup(v_post.id, v_paths);
  delete from public.post_media
  where post_id = v_post.id
    and revision_id is null
    and not (id = any (v_keep))
    and not (id = any (v_protected));
  if v_status = '승인' and v_body->>'consent' = '동의' then
    update public.post_media
      set published = true
      where post_id = v_post.id and id = any (v_keep) and revision_id is null and state = 'ready';
  end if;
  return jsonb_build_object('ok', true, 'edit_version', v_next, 'review_status', v_status);
exception
  when others then
    return jsonb_build_object('ok', false, 'code', 'invalid');
end;
$$;

revoke all on function public.commit_rich_post(uuid, integer, jsonb, jsonb) from public, anon;
grant execute on function public.commit_rich_post(uuid, integer, jsonb, jsonb) to authenticated;

create or replace function public.posts_validate_rich_docs()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op = 'UPDATE'
    and new.content_doc is not distinct from old.content_doc
    and new.preparation_doc is not distinct from old.preparation_doc
    and new.difficulties_doc is not distinct from old.difficulties_doc
    and new.advice_doc is not distinct from old.advice_doc then
    return new;
  end if;
  new.content_doc := public.rich_doc_value(new.content_doc);
  new.preparation_doc := public.rich_doc_value(new.preparation_doc);
  new.difficulties_doc := public.rich_doc_value(new.difficulties_doc);
  new.advice_doc := public.rich_doc_value(new.advice_doc);
  perform public.assert_doc_media(new.id, new.content_doc, null);
  perform public.assert_doc_media(new.id, new.preparation_doc, null);
  perform public.assert_doc_media(new.id, new.difficulties_doc, null);
  perform public.assert_doc_media(new.id, new.advice_doc, null);
  return new;
end;
$$;

drop trigger if exists posts_b_validate_rich_docs on public.posts;
create trigger posts_b_validate_rich_docs
  before insert or update on public.posts
  for each row execute procedure public.posts_validate_rich_docs();

revoke all on function public.posts_validate_rich_docs() from public, anon, authenticated;

create or replace function public.posts_clear_stale_rich_docs()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;
  if new.content is distinct from old.content and new.content_doc is not distinct from old.content_doc then
    new.content_doc := null;
  end if;
  if new.preparation_process is distinct from old.preparation_process and new.preparation_doc is not distinct from old.preparation_doc then
    new.preparation_doc := null;
  end if;
  if new.difficulties is distinct from old.difficulties and new.difficulties_doc is not distinct from old.difficulties_doc then
    new.difficulties_doc := null;
  end if;
  if new.advice_to_juniors is distinct from old.advice_to_juniors and new.advice_doc is not distinct from old.advice_doc then
    new.advice_doc := null;
  end if;
  return new;
end;
$$;

drop trigger if exists posts_a_clear_stale_rich_docs on public.posts;
create trigger posts_a_clear_stale_rich_docs
  before update on public.posts
  for each row execute procedure public.posts_clear_stale_rich_docs();

revoke all on function public.posts_clear_stale_rich_docs() from public, anon, authenticated;

create or replace function public.posts_close_open_revision()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op <> 'UPDATE' or old.review_status is distinct from '승인' then
    return new;
  end if;
  if coalesce(current_setting('pa.applying_revision', true), '') = '1' then
    return new;
  end if;
  if new.title is not distinct from old.title
    and new.content is not distinct from old.content
    and new.preparation_process is not distinct from old.preparation_process
    and new.difficulties is not distinct from old.difficulties
    and new.advice_to_juniors is not distinct from old.advice_to_juniors
    and new.content_doc is not distinct from old.content_doc
    and new.preparation_doc is not distinct from old.preparation_doc
    and new.difficulties_doc is not distinct from old.difficulties_doc
    and new.advice_doc is not distinct from old.advice_doc
    and new.review_status is not distinct from old.review_status
    and new.review_reason is not distinct from old.review_reason
    and new.edit_version is not distinct from old.edit_version then
    return new;
  end if;
  update public.post_revisions
    set status = '반려',
        review_reason = '공개본이 수정되어 이 수정본은 최신 공개본을 덮어쓸 수 없습니다.',
        reviewed_at = now(),
        reviewed_by = auth.uid(),
        updated_at = now()
    where post_id = new.id and status in ('검토대기', '수정 요청');
  return new;
end;
$$;

revoke all on function public.posts_close_open_revision() from public, anon, authenticated;

create or replace function public.revisions_prepare_documents()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_map jsonb := coalesce(new.body->'media_id_map', '{}'::jsonb);
  v_content jsonb;
  v_preparation jsonb;
  v_difficulties jsonb;
  v_advice jsonb;
  v_media jsonb;
  v_id uuid;
  v_caption text;
  v_media_listed boolean;
begin
  if tg_op <> 'UPDATE' or old.status is distinct from '검토대기' or new.status is distinct from '승인' then
    return new;
  end if;
  v_content := public.remap_rich_doc(new.body->'content_doc', v_map);
  v_preparation := public.remap_rich_doc(new.body->'preparation_doc', v_map);
  v_difficulties := public.remap_rich_doc(new.body->'difficulties_doc', v_map);
  v_advice := public.remap_rich_doc(new.body->'advice_doc', v_map);
  perform public.assert_doc_media(new.post_id, v_content, new.id);
  perform public.assert_doc_media(new.post_id, v_preparation, new.id);
  perform public.assert_doc_media(new.post_id, v_difficulties, new.id);
  perform public.assert_doc_media(new.post_id, v_advice, new.id);
  new.body := new.body
    || jsonb_build_object(
      'content_doc', v_content,
      'preparation_doc', v_preparation,
      'difficulties_doc', v_difficulties,
      'advice_doc', v_advice
    );
  v_media_listed := (new.body ? 'media') and jsonb_typeof(new.body->'media') = 'array';
  if not v_media_listed then
    if new.body ? 'media' then
      new.body := new.body - 'media';
    end if;
    return new;
  end if;
  v_media := new.body->'media';
  foreach v_id in array (
    public.doc_media_ids(v_content)
    || public.doc_media_ids(v_preparation)
    || public.doc_media_ids(v_difficulties)
    || public.doc_media_ids(v_advice)
  ) loop
    if not exists (
      select 1 from jsonb_array_elements(v_media) as item
      where item->>'id' = v_id::text
    ) then
      select left(coalesce(caption, ''), 200) into v_caption
      from public.post_media
      where id = v_id and post_id = new.post_id;
      v_media := v_media || jsonb_build_array(jsonb_build_object('id', v_id, 'caption', coalesce(v_caption, '')));
    end if;
  end loop;
  new.body := jsonb_set(new.body, '{media}', v_media, true);
  return new;
end;
$$;

drop trigger if exists post_revisions_a_prepare_documents on public.post_revisions;
create trigger post_revisions_a_prepare_documents
  before update on public.post_revisions
  for each row execute procedure public.revisions_prepare_documents();

revoke all on function public.revisions_prepare_documents() from public, anon, authenticated;

create or replace function public.revisions_apply_media()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_item jsonb;
  v_id uuid;
  v_sort integer := 0;
  v_keep uuid[] := '{}';
  v_paths text[];
begin
  if tg_op <> 'UPDATE' or old.status is distinct from '검토대기' or new.status is distinct from '승인' then
    return new;
  end if;
  if not (new.body ? 'media') or jsonb_typeof(new.body->'media') is distinct from 'array' then
    return new;
  end if;
  for v_item in select value from jsonb_array_elements(new.body->'media') loop
    v_id := nullif(v_item->>'id', '')::uuid;
    if v_id is null then
      continue;
    end if;
    v_keep := v_keep || v_id;
    update public.post_media
      set caption = left(coalesce(v_item->>'caption', ''), 200),
          sort_order = v_sort,
          published = true,
          revision_id = null,
          state = 'ready'
      where id = v_id and post_id = new.post_id;
    v_sort := v_sort + 1;
  end loop;
  foreach v_id in array (
    public.doc_media_ids(new.body->'content_doc')
    || public.doc_media_ids(new.body->'preparation_doc')
    || public.doc_media_ids(new.body->'difficulties_doc')
    || public.doc_media_ids(new.body->'advice_doc')
  ) loop
    if not (v_id = any (v_keep)) then
      v_keep := v_keep || v_id;
    end if;
  end loop;
  select coalesce(array_agg(storage_path), '{}') into v_paths
  from public.post_media
  where post_id = new.post_id and published and revision_id is null and not (id = any (v_keep));
  perform public.queue_media_cleanup(new.post_id, v_paths);
  delete from public.post_media
  where post_id = new.post_id and published and revision_id is null and not (id = any (v_keep));
  return new;
end;
$$;

drop trigger if exists post_revisions_apply_media on public.post_revisions;
create trigger post_revisions_apply_media
  after update on public.post_revisions
  for each row execute procedure public.revisions_apply_media();

revoke all on function public.revisions_apply_media() from public, anon, authenticated;

create or replace function public.revisions_apply_documents()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_content jsonb := new.body->'content_doc';
  v_preparation jsonb := new.body->'preparation_doc';
  v_difficulties jsonb := new.body->'difficulties_doc';
  v_advice jsonb := new.body->'advice_doc';
  v_id uuid;
begin
  if tg_op <> 'UPDATE' or old.status is distinct from '검토대기' or new.status is distinct from '승인' then
    return new;
  end if;
  if v_content = 'null'::jsonb then v_content := null; end if;
  if v_preparation = 'null'::jsonb then v_preparation := null; end if;
  if v_difficulties = 'null'::jsonb then v_difficulties := null; end if;
  if v_advice = 'null'::jsonb then v_advice := null; end if;
  foreach v_id in array (
    public.doc_media_ids(v_content)
    || public.doc_media_ids(v_preparation)
    || public.doc_media_ids(v_difficulties)
    || public.doc_media_ids(v_advice)
  ) loop
    if not exists (
      select 1 from public.post_media m
      where m.id = v_id
        and m.post_id = new.post_id
        and m.state = 'ready'
        and m.published
        and m.revision_id is null
    ) then
      raise exception 'foreign_media';
    end if;
  end loop;
  update public.posts set
    content = coalesce(new.body->>'content', content),
    preparation_process = coalesce(new.body->>'preparation_process', preparation_process),
    difficulties = coalesce(new.body->>'difficulties', difficulties),
    advice_to_juniors = coalesce(new.body->>'advice_to_juniors', advice_to_juniors),
    content_doc = v_content,
    preparation_doc = v_preparation,
    difficulties_doc = v_difficulties,
    advice_doc = v_advice
  where id = new.post_id;
  return new;
end;
$$;

drop trigger if exists post_revisions_apply_documents on public.post_revisions;
drop trigger if exists post_revisions_z_apply_documents on public.post_revisions;
create trigger post_revisions_z_apply_documents
  after update on public.post_revisions
  for each row execute procedure public.revisions_apply_documents();

revoke all on function public.revisions_apply_documents() from public, anon, authenticated;

commit;
