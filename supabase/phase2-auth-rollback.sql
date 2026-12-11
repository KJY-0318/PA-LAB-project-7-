-- =============================================================================
-- 2단계 인증 롤백 (게시글·사용자 행 삭제 없음)
-- 기존 비로그인 submit_experience / 관리자 비밀번호 로그인으로 되돌립니다.
-- Dashboard에서 Before User Created Hook 연결을 끊는 것을 권장합니다.
-- =============================================================================

begin;

create or replace function public.hook_restrict_auth_users(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  return '{}'::jsonb;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(coalesce(new.email, ''), '@', 1)),
    'student'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    return new;
  end if;
  if new.role is distinct from old.role and auth.uid() is not null then
    raise exception '관리자 권한은 SQL Editor에서만 지정할 수 있습니다.';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role
  before update on public.profiles
  for each row execute procedure public.protect_profile_role();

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
begin
  if coalesce(p_payload->>'title', '') = '' or coalesce(p_payload->>'content', '') = '' then
    raise exception '제목과 본문을 입력해 주세요.';
  end if;
  if v_consent not in ('동의', '미동의') then
    v_consent := '미동의';
  end if;
  if v_ai_consent not in ('동의', '미동의') then
    v_ai_consent := '미동의';
  end if;

  v_code := 'GC-' || upper(replace(v_id::text, '-', ''));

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
    coalesce(
      p_payload->>'campus_experience_kind',
      p_payload->>'campusExperienceKind',
      case when v_type = '학교생활경험' then v_subtype else '' end
    ),
    public.json_text_array(p_payload, 'related_courses', 'relatedCourses'),
    coalesce(p_payload->>'preparation_period', p_payload->>'preparationPeriod', '해당 없음'),
    coalesce(p_payload->>'short_tip', p_payload->>'shortTip', ''),
    p_payload->>'content',
    coalesce(p_payload->>'preparation_process', p_payload->>'preparationProcess', ''),
    coalesce(p_payload->>'difficulties', ''),
    coalesce(p_payload->>'advice_to_juniors', p_payload->>'adviceToJuniors', ''),
    coalesce(p_payload->>'job_detail', p_payload->>'jobDetail', ''),
    public.json_text_array(p_payload, 'tags', 'tags'),
    '{}',
    '{}',
    'rule-based',
    coalesce(nullif(p_payload->>'author_name', ''), nullif(p_payload->>'authorName', ''), '익명'),
    coalesce(p_payload->>'visibility', '진로 분야 중심 공개'),
    v_consent,
    v_ai_consent,
    '검토대기',
    auth.uid(),
    coalesce(p_payload->>'owner_email', p_payload->>'ownerEmail', ''),
    v_code,
    'none',
    '',
    null
  );

  insert into public.submission_lookups (post_id, submitter_code, token_hash)
  values (v_id, v_code, v_hash);

  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'submitter_code', v_code,
    'lookup_token', v_token,
    'review_status', '검토대기'
  );
end;
$$;

revoke all on function public.submit_experience(jsonb) from public;
grant execute on function public.submit_experience(jsonb) to anon, authenticated;

-- guest 행이 있을 수 있어 role 제약은 student/guest/admin을 유지합니다.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role in ('student', 'guest', 'admin'));

insert into public.site_settings (key, value, updated_at)
values
  ('allow_legacy_anon_submit', 'true'::jsonb, now()),
  ('test_mode', 'true'::jsonb, now())
on conflict (key) do update
  set value = excluded.value, updated_at = now();

commit;
