-- 4단계 되돌리기. 게시글, 수정본, 검토 이력, 접수번호, 조회 토큰은 삭제하지 않습니다.
-- 작성자 수정 RPC만 제거하고, 등록 가능 여부는 2단계 함수로 되돌립니다.

begin;

create or replace function public.can_submit_experience()
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select
    public.is_admin()
    or public.is_school_member()
    or (public.is_guest_account() and public.is_test_mode())
    or (auth.uid() is null and public.allow_legacy_anon_submit());
$$;

create or replace function public.posts_guard_write()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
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
    if new.review_status = '승인' and new.consent <> '동의' then
      raise exception '공개동의가 없는 게시글은 승인할 수 없습니다.';
    end if;
    if not public.is_admin() then
      new.submitted_by := old.submitted_by;
      new.submitter_code := old.submitter_code;
      new.is_virtual := old.is_virtual;
      new.data_source := old.data_source;
      new.review_status := old.review_status;
      new.ai_summary := old.ai_summary;
      new.ai_tags := old.ai_tags;
      new.ai_status := old.ai_status;
      new.ai_content_hash := old.ai_content_hash;
      new.ai_generated_at := old.ai_generated_at;
      new.summary_source := old.summary_source;
      new.ai_consent := old.ai_consent;
    end if;
    if (to_jsonb(new) - array['view_count', 'like_count', 'updated_at'])
       = (to_jsonb(old) - array['view_count', 'like_count', 'updated_at']) then
      new.updated_at := old.updated_at;
      return new;
    end if;
  end if;
  new.updated_at := (timezone('Asia/Seoul', now()))::date;
  return new;
end;
$$;

drop function if exists public.apply_post_ai(uuid, integer, text, text[], text[], text);
drop function if exists public.decide_post_revision(uuid, text, text, integer);
drop function if exists public.decide_post_revision(uuid, text, text);
drop function if exists public.list_open_revisions();
drop function if exists public.save_my_post(uuid, jsonb, integer, integer);
drop function if exists public.save_my_post(uuid, jsonb, integer);
drop function if exists public.get_my_post(uuid);
drop function if exists public.post_form_body(jsonb);
drop function if exists public.lock_post_author_edits();
drop function if exists public.set_submission_lookup(boolean);
drop table if exists public.post_author_gate;

create or replace function public.submit_experience(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_id uuid := gen_random_uuid();
  v_code text;
  v_token text := encode(gen_random_bytes(32), 'hex');
  v_hash text := encode(digest(convert_to(v_token, 'UTF8'), 'sha256'), 'hex');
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
  if v_submitted_by is not null then
    delete from public.experience_submit_log where attempted_at < now() - interval '7 days';
    insert into public.experience_submit_log (user_id) values (v_submitted_by);
    v_limit := case when public.is_guest_account() then 5 else 20 end;
    select count(*) into v_count
    from public.experience_submit_log
    where user_id = v_submitted_by and attempted_at > now() - interval '24 hours';
    if v_count > v_limit then
      return jsonb_build_object('ok', false, 'error', '등록 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
    end if;
  end if;
  if coalesce(p_payload->>'title', '') = '' or coalesce(p_payload->>'content', '') = '' then
    raise exception '제목과 본문을 입력해 주세요.';
  end if;
  if v_consent not in ('동의', '미동의') then v_consent := '미동의'; end if;
  if v_ai_consent not in ('동의', '미동의') then v_ai_consent := '미동의'; end if;
  if public.is_school_member() or public.is_admin() then
    v_owner_email := coalesce((select u.email from auth.users u where u.id = auth.uid()), '');
  end if;
  v_code := 'GC-' || upper(replace(v_id::text, '-', ''));
  insert into public.posts (
    id, is_virtual, data_source, title, experience_type, career_field, experience_subtype,
    campus_experience_kind, related_courses, preparation_period, short_tip, content,
    preparation_process, difficulties, advice_to_juniors, job_detail, tags, ai_summary,
    ai_tags, summary_source, author_name, visibility, consent, ai_consent, review_status,
    submitted_by, owner_email, submitter_code, ai_status, ai_content_hash, ai_generated_at
  ) values (
    v_id, false, 'user', left(p_payload->>'title', 200), v_type,
    coalesce(p_payload->>'career_field', p_payload->>'careerField', '기타'),
    v_subtype,
    coalesce(p_payload->>'campus_experience_kind', p_payload->>'campusExperienceKind', case when v_type = '학교생활경험' then v_subtype else '' end),
    public.json_text_array(p_payload, 'related_courses', 'relatedCourses'),
    coalesce(p_payload->>'preparation_period', p_payload->>'preparationPeriod', '해당 없음'),
    coalesce(p_payload->>'short_tip', p_payload->>'shortTip', ''),
    p_payload->>'content',
    coalesce(p_payload->>'preparation_process', p_payload->>'preparationProcess', ''),
    coalesce(p_payload->>'difficulties', ''),
    coalesce(p_payload->>'advice_to_juniors', p_payload->>'adviceToJuniors', ''),
    coalesce(p_payload->>'job_detail', p_payload->>'jobDetail', ''),
    public.json_text_array(p_payload, 'tags', 'tags'),
    '{}', '{}', 'rule-based',
    coalesce(nullif(p_payload->>'author_name', ''), nullif(p_payload->>'authorName', ''), '익명'),
    coalesce(p_payload->>'visibility', '진로 분야 중심 공개'),
    v_consent, v_ai_consent, '검토대기', v_submitted_by, v_owner_email, v_code, 'none', '', null
  );
  insert into public.submission_lookups (post_id, submitter_code, token_hash)
  values (v_id, v_code, v_hash);
  return jsonb_build_object('ok', true, 'id', v_id, 'submitter_code', v_code, 'lookup_token', v_token, 'review_status', '검토대기');
end;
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
    'review_status', p.review_status,
    'review_reason', p.review_reason,
    'consent', p.consent,
    'experience_type', p.experience_type
  ) order by p.created_at desc, p.id desc), '[]'::jsonb)
  into v_rows
  from public.posts p
  where p.submitted_by = auth.uid();
  return v_rows;
end;
$$;

do $$
declare
  v_exec boolean;
  v_legacy jsonb;
  v_has_exec boolean := exists (select 1 from public.site_settings where key = 'phase4_prev_anon_execute');
  v_has_legacy boolean := exists (select 1 from public.site_settings where key = 'phase4_prev_legacy_anon');
begin
  if v_has_legacy then
    select value into v_legacy from public.site_settings where key = 'phase4_prev_legacy_anon';
    update public.site_settings
      set value = v_legacy, updated_at = now()
      where key = 'allow_legacy_anon_submit';
  end if;
  if v_has_exec then
    select value = 'true'::jsonb into v_exec from public.site_settings where key = 'phase4_prev_anon_execute';
    if v_exec then
      grant execute on function public.submit_experience(jsonb) to anon;
    else
      revoke all on function public.submit_experience(jsonb) from anon;
    end if;
  end if;
  if exists (select 1 from public.site_settings where key = 'phase4_prev_submission_lookup') then
    update public.site_settings
      set value = (select value from public.site_settings where key = 'phase4_prev_submission_lookup'),
          updated_at = now()
      where key = 'allow_submission_lookup';
  end if;
end;
$$;

commit;
