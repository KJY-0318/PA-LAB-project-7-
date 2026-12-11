-- 이미 승인된 글의 작성자 수정은 재검토 없이 공개본에 반영합니다.
-- 최초 등록은 계속 검토대기입니다. 기존 글, 수정 이력, 사진 파일은 삭제하지 않습니다.
-- phase4, phase5를 적용한 뒤 이 파일만 실행합니다.

begin;

create or replace function public.save_my_post(p_id uuid, p_payload jsonb, p_version integer, p_revision_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_body jsonb;
  v_rev public.post_revisions%rowtype;
  v_nonce text;
begin
  if auth.uid() is null or not public.can_submit_experience() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if coalesce(p_payload->>'title', '') = '' or coalesce(p_payload->>'content', '') = '' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  perform public.lock_post_author_edits();
  select * into v_post from public.posts where id = p_id for update;
  if not found or v_post.submitted_by is distinct from auth.uid() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_version is null or v_post.edit_version is distinct from p_version then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  v_body := public.post_form_body(p_payload);
  if v_post.review_status = '승인' then
    select * into v_rev from public.post_revisions
    where post_id = v_post.id and status in ('검토대기', '수정 요청', '반려')
    order by updated_at desc
    limit 1
    for update;
    if v_rev.id is not null and v_rev.version is distinct from p_revision_version then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
    if v_rev.id is null and p_revision_version is not null then
      return jsonb_build_object('ok', false, 'code', 'conflict');
    end if;
    if (v_body->>'consent') = '미동의' and v_post.consent = '동의' then
      v_nonce := encode(extensions.gen_random_bytes(16), 'hex');
      update public.post_author_gate set nonce = v_nonce where id = 1;
      perform set_config('pa.post_author_nonce', v_nonce, true);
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
        consent = '미동의',
        ai_consent = case when (v_body->>'ai_consent') = '미동의' then '미동의' else ai_consent end,
        author_name = v_body->>'author_name',
        tags = public.json_text_array(v_body, 'tags', 'tags'),
        related_courses = public.json_text_array(v_body, 'related_courses', 'relatedCourses'),
        review_status = '비공개',
        review_reason = '',
        edit_version = edit_version + 1
        where id = v_post.id and submitted_by = auth.uid();
      update public.post_author_gate set nonce = '' where id = 1;
      perform set_config('pa.post_author_nonce', '', true);
      update public.post_revisions
        set status = '반려',
            review_reason = '공개 동의 철회로 수정본이 무효가 되었습니다.',
            reviewed_at = now(),
            reviewed_by = auth.uid(),
            updated_at = now()
        where post_id = v_post.id and status in ('검토대기', '수정 요청');
      insert into public.review_history (post_id, status, reason, acted_by)
      values (v_post.id, '비공개', '작성자 공개 동의 철회', auth.uid());
      return jsonb_build_object('ok', true, 'mode', 'unpublished');
    end if;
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
        'record_kind', 'author_live_snapshot'
      ),
      auth.uid(),
      '작성자 수정 전 공개본'
    );
    v_nonce := encode(extensions.gen_random_bytes(16), 'hex');
    update public.post_author_gate set nonce = v_nonce where id = 1;
    perform set_config('pa.post_author_nonce', v_nonce, true);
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
      consent = v_body->>'consent',
      ai_consent = v_body->>'ai_consent',
      author_name = v_body->>'author_name',
      tags = public.json_text_array(v_body, 'tags', 'tags'),
      related_courses = public.json_text_array(v_body, 'related_courses', 'relatedCourses'),
      review_status = '승인',
      review_reason = '',
      edit_version = edit_version + 1
    where id = v_post.id and submitted_by = auth.uid();
    update public.post_author_gate set nonce = '' where id = 1;
    perform set_config('pa.post_author_nonce', '', true);
    update public.post_revisions
      set status = '반려',
          review_reason = '작성자가 승인본을 바로 수정하여 관리자 승인 없이 종료된 수정본입니다.',
          reviewed_at = now(),
          reviewed_by = auth.uid(),
          updated_at = now()
      where post_id = v_post.id and status in ('검토대기', '수정 요청');
    insert into public.review_history (post_id, status, reason, acted_by)
    values (v_post.id, '승인', '작성자 즉시 수정. 관리자 재승인 기록이 아닙니다.', auth.uid());
    return jsonb_build_object('ok', true, 'mode', 'published');
  end if;
  update public.post_revisions
    set status = '반려',
        review_reason = '새 수정이 제출되어 이전 수정본은 승인할 수 없습니다.',
        reviewed_at = now(),
        reviewed_by = auth.uid(),
        updated_at = now()
    where post_id = v_post.id and status in ('검토대기', '수정 요청');
  v_nonce := encode(extensions.gen_random_bytes(16), 'hex');
  update public.post_author_gate set nonce = v_nonce where id = 1;
  perform set_config('pa.post_author_nonce', v_nonce, true);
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
    consent = v_body->>'consent',
    ai_consent = v_body->>'ai_consent',
    author_name = v_body->>'author_name',
    tags = public.json_text_array(v_body, 'tags', 'tags'),
    related_courses = public.json_text_array(v_body, 'related_courses', 'relatedCourses'),
    review_status = '검토대기',
    review_reason = '',
    edit_version = edit_version + 1
  where id = v_post.id and submitted_by = auth.uid();
  update public.post_author_gate set nonce = '' where id = 1;
  perform set_config('pa.post_author_nonce', '', true);
  insert into public.review_history (post_id, status, reason, acted_by)
  values (v_post.id, '검토대기', '작성자 수정 후 재제출', auth.uid());
  return jsonb_build_object('ok', true, 'mode', 'inplace');
end;
$$;

create or replace function public.begin_post_media(p_post_id uuid, p_version integer, p_revision_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
begin
  if auth.uid() is null or not public.media_change_allowed() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  perform public.lock_post_author_edits();
  select * into v_post from public.posts where id = p_post_id for update;
  if not found or (v_post.submitted_by is distinct from auth.uid() and not public.is_admin()) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_version is null or v_post.edit_version is distinct from p_version then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  update public.posts set media_pending = true where id = v_post.id;
  return jsonb_build_object('ok', true, 'mode', 'inplace', 'edit_version', v_post.edit_version, 'revision_version', null);
end;
$$;

create or replace function public.prepare_post_media(p_post_id uuid, p_for_revision boolean, p_version integer, p_revision_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_id uuid := gen_random_uuid();
  v_count integer;
  v_path text;
begin
  if auth.uid() is null or not public.media_change_allowed() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  perform public.lock_post_author_edits();
  select * into v_post from public.posts where id = p_post_id for update;
  if not found or (v_post.submitted_by is distinct from auth.uid() and not public.is_admin()) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_version is null or v_post.edit_version is distinct from p_version or not v_post.media_pending then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  select count(*) into v_count from public.post_media
  where post_id = p_post_id and revision_id is null and state in ('pending', 'ready');
  if v_count >= 20 then
    return jsonb_build_object('ok', false, 'code', 'limit');
  end if;
  if coalesce(p_for_revision, false) and v_post.review_status is distinct from '승인' then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  v_path := 'p/' || p_post_id::text || '/' || v_id::text || '.jpg';
  insert into public.post_media (id, post_id, revision_id, storage_path, created_by, state, published)
  values (v_id, p_post_id, null, v_path, auth.uid(), 'pending', false);
  return jsonb_build_object('ok', true, 'id', v_id, 'path', v_path);
end;
$$;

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

create or replace function public.list_media_counts(p_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rows jsonb;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return '[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('post_id', x.post_id, 'count', x.photo_count)), '[]'::jsonb)
  into v_rows
  from (
    select m.post_id, count(*)::integer as photo_count
    from public.post_media m
    join public.posts p on p.id = m.post_id
    where m.post_id = any (p_ids[:100])
      and m.state = 'ready'
      and m.revision_id is null
      and (
        p.submitted_by = auth.uid()
        or public.is_admin()
        or (m.published and p.consent = '동의' and p.review_status = '승인')
      )
    group by m.post_id
  ) x;
  return v_rows;
end;
$$;

revoke all on function public.list_media_counts(uuid[]) from public;
grant execute on function public.list_media_counts(uuid[]) to anon, authenticated;

create or replace function public.apply_post_ai(
  p_id uuid,
  p_edit_version integer,
  p_status text,
  p_summary text[],
  p_tags text[],
  p_hash text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_status not in ('pending', 'ready', 'failed', 'none', 'skipped') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  perform public.lock_post_author_edits();
  select * into v_post from public.posts where id = p_id for update;
  if not found or (not public.is_admin() and v_post.submitted_by is distinct from auth.uid()) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_post.edit_version is distinct from p_edit_version then
    return jsonb_build_object('ok', false, 'code', 'stale');
  end if;
  if v_post.consent <> '동의' or v_post.review_status <> '승인' or v_post.ai_consent <> '동의' then
    perform set_config('pa.writing_ai', '1', true);
    update public.posts
      set ai_summary = '{}', ai_tags = '{}', ai_status = 'none', ai_content_hash = '', ai_generated_at = null
      where id = v_post.id and edit_version = p_edit_version and ai_consent <> '동의';
    return jsonb_build_object('ok', false, 'skipped', true, 'code', 'ineligible');
  end if;
  perform set_config('pa.writing_ai', '1', true);
  update public.posts set
    ai_status = p_status,
    ai_summary = case when p_status = 'ready' then coalesce(p_summary, '{}') else ai_summary end,
    ai_tags = case when p_status = 'ready' then coalesce(p_tags, '{}') else ai_tags end,
    ai_content_hash = case when p_status = 'ready' then coalesce(p_hash, '') else ai_content_hash end,
    ai_generated_at = case when p_status = 'ready' then now() else ai_generated_at end,
    summary_source = case when p_status = 'ready' then 'openai' else summary_source end
  where id = v_post.id and edit_version = p_edit_version;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'stale');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.apply_post_ai(uuid, integer, text, text[], text[], text) from public, anon;
grant execute on function public.apply_post_ai(uuid, integer, text, text[], text[], text) to authenticated;

commit;
