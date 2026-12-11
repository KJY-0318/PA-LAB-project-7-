-- =============================================================================
-- 4단계: 작성자 수정·재승인, 비로그인 등록 차단
-- 적용 순서: phase2-auth.sql → phase3-admin-invite.sql → 이 파일
-- phase2-disable-legacy-anon.sql 과 같이 실행해도 게시글은 지우지 않습니다.
-- 이 파일이 can_submit_experience 에서 비로그인 등록을 빼고 anon 실행 권한을 회수합니다.
-- 제출 조회 RPC는 기본으로 유지합니다. 외부 제출자가 없다고 확인한 뒤에만
--   select public.set_submission_lookup(false);
-- 기존 게시글, 접수번호, 조회 토큰, 관리자 계정은 삭제하지 않습니다.
-- =============================================================================

begin;

insert into public.site_settings (key, value)
select 'phase4_prev_legacy_anon', coalesce((select s.value from public.site_settings s where s.key = 'allow_legacy_anon_submit'), 'true'::jsonb)
where not exists (select 1 from public.site_settings where key = 'phase4_prev_legacy_anon');

insert into public.site_settings (key, value)
select 'phase4_prev_anon_execute', to_jsonb(has_function_privilege('anon', 'public.submit_experience(jsonb)', 'execute'))
where not exists (select 1 from public.site_settings where key = 'phase4_prev_anon_execute');

insert into public.site_settings (key, value, updated_at)
values ('allow_legacy_anon_submit', 'false'::jsonb, now())
on conflict (key) do update
  set value = 'false'::jsonb, updated_at = now();

alter table public.posts add column if not exists edit_version integer not null default 1;

insert into public.site_settings (key, value)
select 'phase4_prev_submission_lookup', coalesce((select s.value from public.site_settings s where s.key = 'allow_submission_lookup'), 'true'::jsonb)
where not exists (select 1 from public.site_settings where key = 'phase4_prev_submission_lookup');

insert into public.site_settings (key, value)
values ('allow_submission_lookup', 'true'::jsonb)
on conflict (key) do nothing;

create table if not exists public.post_author_gate (
  id int primary key check (id = 1),
  nonce text not null default ''
);
insert into public.post_author_gate (id, nonce) values (1, '')
on conflict (id) do nothing;

create table if not exists public.post_revisions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  status text not null check (status in ('검토대기', '수정 요청', '반려', '승인')),
  body jsonb not null,
  review_reason text not null default '',
  version integer not null default 1,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);

create unique index if not exists post_revisions_one_open
  on public.post_revisions (post_id)
  where status in ('검토대기', '수정 요청');

alter table public.post_author_gate enable row level security;
alter table public.post_revisions enable row level security;
revoke all on public.post_author_gate from public, anon, authenticated;
revoke all on public.post_revisions from public, anon, authenticated;

create or replace function public.lock_post_author_edits()
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform 1 from public.post_author_gate where id = 1 for update;
end;
$$;

create or replace function public.posts_guard_write()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_nonce text := coalesce(current_setting('pa.post_author_nonce', true), '');
  v_gate text := coalesce((select nonce from public.post_author_gate where id = 1), '');
  v_author boolean := v_nonce <> '' and v_nonce = v_gate;
  v_author_tags text[];
begin
  if tg_op = 'INSERT' then
    new.like_count := 0;
    if auth.uid() is not null or coalesce(auth.role(), '') in ('anon', 'authenticated') then
      new.submitted_by := auth.uid();
      new.review_status := '검토대기';
      new.review_reason := '';
      new.reviewed_at := null;
      new.reviewed_by := null;
      new.is_virtual := false;
      new.data_source := 'user';
      new.view_count := 0;
      new.ai_summary := '{}';
      new.ai_tags := '{}';
      new.ai_status := 'none';
      new.ai_content_hash := '';
      new.ai_generated_at := null;
      new.summary_source := 'rule-based';
      if new.consent is null then new.consent := '미동의'; end if;
      if new.ai_consent is null or new.ai_consent not in ('동의', '미동의') then
        new.ai_consent := '미동의';
      end if;
    end if;
  elsif tg_op = 'UPDATE' then
    if v_author and old.review_status = '승인' and coalesce(new.consent, '') <> '동의' then
      new.review_status := '비공개';
      new.consent := '미동의';
      new.review_reason := '';
    end if;
    if new.review_status = '승인' and new.consent <> '동의' then
      raise exception '공개동의가 없는 게시글은 승인할 수 없습니다.';
    end if;
    if not public.is_admin() then
      new.submitted_by := old.submitted_by;
      new.submitter_code := old.submitter_code;
      new.is_virtual := old.is_virtual;
      new.data_source := old.data_source;
      if not v_author then
        new.review_status := old.review_status;
        new.review_reason := old.review_reason;
        new.reviewed_at := old.reviewed_at;
        new.reviewed_by := old.reviewed_by;
        new.ai_consent := old.ai_consent;
        new.ai_summary := old.ai_summary;
        new.ai_tags := old.ai_tags;
        new.ai_status := old.ai_status;
        new.ai_content_hash := old.ai_content_hash;
        new.ai_generated_at := old.ai_generated_at;
        new.summary_source := old.summary_source;
      elsif new.review_status = '승인' and old.review_status is distinct from '승인' then
        raise exception '작성자는 게시글을 승인할 수 없습니다.';
      elsif old.review_status = '승인' and new.review_status = '비공개' then
        null;
      elsif new.review_status is distinct from old.review_status
        and not (new.review_status = '검토대기' and old.review_status in ('검토대기', '수정 요청', '반려', '비공개')) then
        raise exception '검토 상태는 변경할 수 없습니다.';
      end if;
    end if;
    if public.is_admin()
      and coalesce(current_setting('pa.applying_revision', true), '') is distinct from '1'
      and exists (
        select 1 from public.post_revisions r
        where r.post_id = new.id and r.status in ('검토대기', '수정 요청')
      )
      and (
        new.title is distinct from old.title or new.content is distinct from old.content
        or new.preparation_process is distinct from old.preparation_process
        or new.difficulties is distinct from old.difficulties
        or new.advice_to_juniors is distinct from old.advice_to_juniors
        or new.review_status is distinct from old.review_status
        or new.review_reason is distinct from old.review_reason
      ) then
      raise exception '검토 중인 수정본이 있으면 공개본을 직접 검토하거나 내용을 바꿀 수 없습니다.';
    end if;
    if public.is_admin()
      and coalesce(current_setting('pa.applying_revision', true), '') is distinct from '1'
      and (
        new.review_status is distinct from old.review_status
        or new.review_reason is distinct from old.review_reason
      ) then
      new.reviewed_by := auth.uid();
      new.reviewed_at := (timezone('Asia/Seoul', now()))::date;
    end if;
    if (to_jsonb(new) - array['view_count', 'like_count', 'updated_at'])
       = (to_jsonb(old) - array['view_count', 'like_count', 'updated_at']) then
      new.updated_at := old.updated_at;
      return new;
    end if;
    if coalesce(current_setting('pa.writing_ai', true), '') is distinct from '1'
      and (
        new.title is distinct from old.title
        or new.content is distinct from old.content
        or new.preparation_process is distinct from old.preparation_process
        or new.difficulties is distinct from old.difficulties
        or new.advice_to_juniors is distinct from old.advice_to_juniors
        or (new.ai_consent = '미동의' and old.ai_consent is distinct from '미동의')
        or (old.review_status = '승인' and new.review_status = '비공개')
      ) then
      if new.ai_consent = '미동의' and old.ai_consent is distinct from '미동의'
        and new.tags is not distinct from old.tags
        and coalesce(old.ai_tags, '{}'::text[]) <> '{}'::text[]
        and old.tags = old.ai_tags then
        select public.json_text_array(r.body, 'tags', 'tags')
          into v_author_tags
        from public.post_revisions r
        where r.post_id = new.id and r.body ? 'tags'
        order by r.updated_at desc
        limit 1;
        new.tags := coalesce(v_author_tags, '{}'::text[]);
      end if;
      new.ai_summary := '{}';
      new.ai_tags := '{}';
      new.ai_status := 'none';
      new.ai_content_hash := '';
      new.ai_generated_at := null;
      if new.edit_version is not distinct from old.edit_version then
        new.edit_version := old.edit_version + 1;
      end if;
    end if;
  end if;
  new.updated_at := (timezone('Asia/Seoul', now()))::date;
  return new;
end;
$$;

create or replace function public.can_submit_experience()
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select public.is_admin()
    or public.is_school_member()
    or (public.is_guest_account() and public.is_test_mode());
$$;

create or replace function public.post_form_body(p_payload jsonb)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'title', left(coalesce(p_payload->>'title', ''), 200),
    'content', coalesce(p_payload->>'content', ''),
    'experience_type', coalesce(p_payload->>'experience_type', p_payload->>'experienceType', '합격수기'),
    'career_field', coalesce(p_payload->>'career_field', p_payload->>'careerField', '기타'),
    'experience_subtype', coalesce(p_payload->>'experience_subtype', p_payload->>'experienceSubtype', '기타'),
    'campus_experience_kind', coalesce(p_payload->>'campus_experience_kind', p_payload->>'campusExperienceKind', ''),
    'preparation_period', coalesce(p_payload->>'preparation_period', p_payload->>'preparationPeriod', '해당 없음'),
    'preparation_process', coalesce(p_payload->>'preparation_process', p_payload->>'preparationProcess', ''),
    'difficulties', coalesce(p_payload->>'difficulties', ''),
    'advice_to_juniors', coalesce(p_payload->>'advice_to_juniors', p_payload->>'adviceToJuniors', ''),
    'job_detail', coalesce(p_payload->>'job_detail', p_payload->>'jobDetail', ''),
    'visibility', coalesce(p_payload->>'visibility', '진로 분야 중심 공개'),
    'consent', case when coalesce(p_payload->>'consent', '미동의') = '동의' then '동의' else '미동의' end,
    'ai_consent', case when coalesce(p_payload->>'ai_consent', p_payload->>'aiConsent', '미동의') = '동의' then '동의' else '미동의' end,
    'author_name', coalesce(nullif(p_payload->>'author_name', ''), nullif(p_payload->>'authorName', ''), '익명'),
    'tags', public.json_text_array(p_payload, 'tags', 'tags'),
    'related_courses', public.json_text_array(p_payload, 'related_courses', 'relatedCourses')
  );
$$;

create or replace function public.list_my_submissions()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rows jsonb;
begin
  if auth.uid() is null then
    return '[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'title', p.title,
    'created_at', p.created_at,
    'updated_at', p.updated_at,
    'review_status', p.review_status,
    'review_reason', p.review_reason,
    'consent', p.consent,
    'experience_type', p.experience_type,
    'edit_version', p.edit_version,
    'revision_status', r.status,
    'revision_reason', r.review_reason
  ) order by p.created_at desc, p.id desc), '[]'::jsonb)
  into v_rows
  from public.posts p
  left join lateral (
    select r.status, r.review_reason
    from public.post_revisions r
    where r.post_id = p.id and r.status in ('검토대기', '수정 요청', '반려')
    order by r.updated_at desc
    limit 1
  ) r on true
  where p.submitted_by = auth.uid();
  return v_rows;
end;
$$;

create or replace function public.get_my_post(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_rev public.post_revisions%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select * into v_post from public.posts where id = p_id and submitted_by = auth.uid();
  if not found then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select * into v_rev from public.post_revisions
  where post_id = p_id and status in ('검토대기', '수정 요청', '반려')
  order by updated_at desc
  limit 1;
  return jsonb_build_object(
    'ok', true,
    'post', to_jsonb(v_post),
    'revision', case when v_rev.id is null then null else jsonb_build_object(
      'id', v_rev.id, 'status', v_rev.status, 'body', v_rev.body,
      'review_reason', v_rev.review_reason, 'version', v_rev.version
    ) end
  );
end;
$$;

drop function if exists public.save_my_post(uuid, jsonb, integer);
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
    if (v_body->>'ai_consent') = '미동의' and v_post.ai_consent is distinct from '미동의' then
      v_nonce := encode(extensions.gen_random_bytes(16), 'hex');
      update public.post_author_gate set nonce = v_nonce where id = 1;
      perform set_config('pa.post_author_nonce', v_nonce, true);
      update public.posts
        set ai_consent = '미동의', edit_version = edit_version + 1
        where id = v_post.id and submitted_by = auth.uid();
      update public.post_author_gate set nonce = '' where id = 1;
      perform set_config('pa.post_author_nonce', '', true);
    end if;
    if v_rev.id is not null and v_rev.status in ('검토대기', '수정 요청', '반려') then
      update public.post_revisions
        set body = v_body, status = '검토대기', review_reason = '', version = version + 1, updated_at = now()
        where id = v_rev.id;
    else
      insert into public.post_revisions (post_id, status, body, created_by)
      values (v_post.id, '검토대기', v_body, auth.uid());
    end if;
    insert into public.review_history (post_id, status, reason, acted_by)
    values (v_post.id, '검토대기', '작성자 수정본 제출', auth.uid());
    return jsonb_build_object('ok', true, 'mode', 'revision');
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

create or replace function public.list_open_revisions()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rows jsonb;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'post_id', r.post_id,
    'status', r.status,
    'body', r.body,
    'review_reason', r.review_reason,
    'version', r.version,
    'published_title', p.title,
    'published_status', p.review_status
  ) order by r.updated_at desc), '[]'::jsonb)
  into v_rows
  from public.post_revisions r
  join public.posts p on p.id = r.post_id
  where r.status = '검토대기';
  return jsonb_build_object('ok', true, 'revisions', v_rows);
end;
$$;

drop function if exists public.decide_post_revision(uuid, text, text);
create or replace function public.decide_post_revision(p_revision_id uuid, p_status text, p_reason text, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_rev public.post_revisions%rowtype;
  v_post public.posts%rowtype;
  v_body jsonb;
begin
  if p_status not in ('승인', '수정 요청', '반려') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_status in ('수정 요청', '반려') and length(btrim(coalesce(p_reason, ''))) = 0 then
    return jsonb_build_object('ok', false, 'code', 'reason');
  end if;
  perform public.lock_post_author_edits();
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select * into v_rev from public.post_revisions where id = p_revision_id for update;
  if not found or v_rev.status <> '검토대기' or v_rev.version is distinct from p_version then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  select * into v_post from public.posts where id = v_rev.post_id for update;
  if not found or v_post.review_status is distinct from '승인' then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;
  if p_status = '승인' then
    v_body := v_rev.body;
    if (v_body->>'consent') <> '동의' then
      return jsonb_build_object('ok', false, 'code', 'consent');
    end if;
    perform set_config('pa.applying_revision', '1', true);
    insert into public.post_revisions (post_id, status, body, created_by, review_reason)
    values (
      v_post.id,
      '승인',
      jsonb_build_object(
        'title', v_post.title,
        'content', v_post.content,
        'consent', v_post.consent,
        'ai_consent', v_post.ai_consent,
        'ai_summary', to_jsonb(v_post.ai_summary),
        'ai_tags', to_jsonb(v_post.ai_tags),
        'ai_content_hash', v_post.ai_content_hash
      ),
      auth.uid(),
      '승인본 교체 전 보존'
    );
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
      consent = '동의',
      ai_consent = v_body->>'ai_consent',
      author_name = v_body->>'author_name',
      tags = public.json_text_array(v_body, 'tags', 'tags'),
      related_courses = public.json_text_array(v_body, 'related_courses', 'relatedCourses'),
      ai_summary = '{}',
      ai_tags = '{}',
      ai_status = 'none',
      ai_content_hash = '',
      ai_generated_at = null,
      review_status = '승인',
      review_reason = coalesce(p_reason, ''),
      reviewed_at = (timezone('Asia/Seoul', now()))::date,
      reviewed_by = auth.uid(),
      edit_version = edit_version + 1
    where id = v_post.id;
  end if;
  update public.post_revisions
    set status = p_status,
        review_reason = coalesce(p_reason, ''),
        reviewed_at = now(),
        reviewed_by = auth.uid(),
        updated_at = now()
    where id = v_rev.id and status = '검토대기';
  if not found then
    raise exception 'revision_conflict';
  end if;
  insert into public.review_history (post_id, status, reason, acted_by)
  values (v_post.id, p_status, coalesce(p_reason, ''), auth.uid());
  return jsonb_build_object('ok', true, 'post_id', v_post.id, 'ai_consent', coalesce(v_rev.body->>'ai_consent', '미동의'));
end;
$$;

create or replace function public.set_submission_lookup(p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  insert into public.site_settings (key, value, updated_at, updated_by)
  values ('allow_submission_lookup', to_jsonb(coalesce(p_enabled, false)), now(), auth.uid())
  on conflict (key) do update
    set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by;
  return jsonb_build_object('ok', true, 'allow_submission_lookup', coalesce(p_enabled, false));
end;
$$;

create or replace function public.submit_experience(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_id uuid := gen_random_uuid();
  v_consent text := coalesce(p_payload->>'consent', '미동의');
  v_ai_consent text := coalesce(p_payload->>'ai_consent', p_payload->>'aiConsent', '미동의');
  v_type text := coalesce(p_payload->>'experience_type', p_payload->>'experienceType', '합격수기');
  v_subtype text := coalesce(p_payload->>'experience_subtype', p_payload->>'experienceSubtype', '기타');
  v_limit int;
  v_count int;
  v_owner_email text := '';
  v_submitted_by uuid := auth.uid();
begin
  if not public.can_submit_experience() then
    return jsonb_build_object('ok', false, 'error', '지금은 경험정보를 등록할 수 없습니다. 학교 Google 계정으로 로그인하거나 테스트 모드를 확인해 주세요.');
  end if;
  if v_submitted_by is null then
    return jsonb_build_object('ok', false, 'error', '게시글 등록은 로그인한 계정만 할 수 있습니다.');
  end if;
  delete from public.experience_submit_log where attempted_at < now() - interval '7 days';
  insert into public.experience_submit_log (user_id) values (v_submitted_by);
  v_limit := case when public.is_guest_account() then 5 else 20 end;
  select count(*) into v_count
  from public.experience_submit_log
  where user_id = v_submitted_by and attempted_at > now() - interval '24 hours';
  if v_count > v_limit then
    return jsonb_build_object('ok', false, 'error', '등록 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  end if;
  if coalesce(p_payload->>'title', '') = '' or coalesce(p_payload->>'content', '') = '' then
    raise exception '제목과 본문을 입력해 주세요.';
  end if;
  if v_consent not in ('동의', '미동의') then v_consent := '미동의'; end if;
  if v_ai_consent not in ('동의', '미동의') then v_ai_consent := '미동의'; end if;
  if public.is_school_member() or public.is_admin() then
    v_owner_email := coalesce((select u.email from auth.users u where u.id = auth.uid()), '');
  end if;
  insert into public.posts (
    id, is_virtual, data_source, title, experience_type, career_field, experience_subtype,
    campus_experience_kind, related_courses, preparation_period, short_tip, content,
    preparation_process, difficulties, advice_to_juniors, job_detail, tags, ai_summary,
    ai_tags, summary_source, author_name, visibility, consent, ai_consent, review_status,
    submitted_by, owner_email, submitter_code, ai_status, ai_content_hash, ai_generated_at
  ) values (
    v_id, false, 'user',
    left(p_payload->>'title', 200),
    v_type,
    coalesce(p_payload->>'career_field', p_payload->>'careerField', '기타'),
    v_subtype,
    coalesce(p_payload->>'campus_experience_kind', p_payload->>'campusExperienceKind', case when v_type = '학교생활경험' then v_subtype else '' end),
    public.json_text_array(p_payload, 'related_courses', 'relatedCourses'),
    coalesce(p_payload->>'preparation_period', p_payload->>'preparationPeriod', '해당 없음'),
    '',
    p_payload->>'content',
    coalesce(p_payload->>'preparation_process', p_payload->>'preparationProcess', ''),
    coalesce(p_payload->>'difficulties', ''),
    coalesce(p_payload->>'advice_to_juniors', p_payload->>'adviceToJuniors', ''),
    coalesce(p_payload->>'job_detail', p_payload->>'jobDetail', ''),
    public.json_text_array(p_payload, 'tags', 'tags'),
    '{}', '{}', 'rule-based',
    coalesce(nullif(p_payload->>'author_name', ''), nullif(p_payload->>'authorName', ''), '익명'),
    coalesce(p_payload->>'visibility', '진로 분야 중심 공개'),
    v_consent, v_ai_consent, '검토대기',
    v_submitted_by, v_owner_email,
    'post-' || replace(v_id::text, '-', ''),
    'none', '', null
  );
  return jsonb_build_object('ok', true, 'id', v_id, 'review_status', '검토대기');
end;
$$;

create or replace function public.lookup_submission(p_code text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_code text := trim(coalesce(p_code, ''));
  v_token text := trim(coalesce(p_token, ''));
  v_hash text;
  v_ip inet := inet_client_addr();
  v_count int;
  v_row public.posts%rowtype;
  v_matched boolean := false;
begin
  if not coalesce((select value = 'true'::jsonb from public.site_settings where key = 'allow_submission_lookup'), true) then
    return jsonb_build_object('ok', false, 'error', '제출 조회는 종료되었습니다. 로그인한 뒤 마이페이지에서 확인해 주세요.');
  end if;
  if v_code = '' or v_token = '' then
    return jsonb_build_object('ok', false, 'error', '접수번호와 확인 토큰을 모두 입력해 주세요.');
  end if;
  v_hash := encode(extensions.digest(convert_to(v_token, 'UTF8'), 'sha256'), 'hex');
  select count(*) into v_count
  from public.submission_lookup_log
  where attempted_at > now() - interval '15 minutes'
    and (submitter_code = v_code or (v_ip is not null and client_addr = v_ip));
  if v_count >= 20 then
    return jsonb_build_object('ok', false, 'error', '조회 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  end if;
  select p.* into v_row
  from public.posts p
  join public.submission_lookups s on s.post_id = p.id
  where s.submitter_code = v_code and s.token_hash = v_hash;
  v_matched := found;
  insert into public.submission_lookup_log (submitter_code, client_addr, success)
  values (v_code, v_ip, v_matched);
  if not v_matched then
    return jsonb_build_object('ok', false, 'error', '일치하는 제출 내역이 없습니다.');
  end if;
  return jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'title', v_row.title,
    'experience_type', v_row.experience_type,
    'career_field', v_row.career_field,
    'experience_subtype', v_row.experience_subtype,
    'consent', v_row.consent,
    'review_status', v_row.review_status,
    'review_reason', v_row.review_reason,
    'submitter_code', v_row.submitter_code,
    'created_at', v_row.created_at,
    'is_virtual', v_row.is_virtual,
    'data_source', v_row.data_source
  );
end;
$$;

revoke all on function public.lock_post_author_edits() from public, anon, authenticated;
revoke all on function public.post_form_body(jsonb) from public, anon, authenticated;
revoke all on function public.submit_experience(jsonb) from public, anon;
grant execute on function public.submit_experience(jsonb) to authenticated;
revoke all on function public.get_my_post(uuid) from public, anon;
revoke all on function public.save_my_post(uuid, jsonb, integer, integer) from public, anon;
revoke all on function public.list_open_revisions() from public, anon;
revoke all on function public.decide_post_revision(uuid, text, text, integer) from public, anon;
revoke all on function public.set_submission_lookup(boolean) from public, anon;
grant execute on function public.list_my_submissions() to authenticated;
grant execute on function public.get_my_post(uuid) to authenticated;
grant execute on function public.save_my_post(uuid, jsonb, integer, integer) to authenticated;
grant execute on function public.list_open_revisions() to authenticated;
grant execute on function public.decide_post_revision(uuid, text, text, integer) to authenticated;
grant execute on function public.set_submission_lookup(boolean) to authenticated;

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
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if p_status not in ('pending', 'ready', 'failed', 'none', 'skipped') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  perform public.lock_post_author_edits();
  select * into v_post from public.posts where id = p_id for update;
  if not found or v_post.edit_version is distinct from p_edit_version then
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
