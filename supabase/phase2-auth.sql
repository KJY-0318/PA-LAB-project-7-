-- =============================================================================
-- 2단계 인증 마이그레이션 (운영 데이터 삭제·초기화 없음)
-- 호환: submitted_by(nullable), profiles.email(nullable), handle_new_user,
--       is_admin, json_text_array, lookup_submission, posts_guard_write
-- Hook 허용 응답: '{}'::jsonb (공식 규격)
-- =============================================================================

begin;

create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

insert into public.site_settings (key, value) values
  ('test_mode', 'true'::jsonb),
  ('allow_legacy_anon_submit', 'true'::jsonb),
  ('school_domains', '["gachon.ac.kr", "gc.gachon.ac.kr"]'::jsonb)
on conflict (key) do nothing;

create table if not exists public.experience_submit_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  attempted_at timestamptz not null default now()
);
create index if not exists experience_submit_log_user_idx
  on public.experience_submit_log (user_id, attempted_at desc);

create table if not exists public.guest_signup_log (
  id bigint generated always as identity primary key,
  attempted_at timestamptz not null default now()
);
create index if not exists guest_signup_log_attempted_idx
  on public.guest_signup_log (attempted_at desc);

alter table public.profiles alter column email drop not null;
do $$
declare
  r record;
begin
  for r in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.profiles'::regclass
      and c.contype = 'u'
      and pg_get_constraintdef(c.oid) ~* 'email'
  loop
    execute format('alter table public.profiles drop constraint %I', r.conname);
  end loop;
end;
$$;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role in ('student', 'guest', 'admin'));

create index if not exists posts_submitted_by_idx on public.posts (submitted_by);

create or replace function public.is_test_mode()
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select coalesce((select (value = 'true'::jsonb) from public.site_settings where key = 'test_mode'), false);
$$;

create or replace function public.allow_legacy_anon_submit()
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select coalesce((select (value = 'true'::jsonb) from public.site_settings where key = 'allow_legacy_anon_submit'), false);
$$;

create or replace function public.school_domains()
returns text[]
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select coalesce(
    (
      select array(select jsonb_array_elements_text(value))
      from public.site_settings
      where key = 'school_domains'
    ),
    array['gachon.ac.kr', 'gc.gachon.ac.kr']::text[]
  );
$$;

create or replace function public.is_allowed_school_email(p_email text)
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from unnest(public.school_domains()) as d(domain)
    where lower(split_part(btrim(coalesce(p_email, '')), '@', 2)) = lower(d.domain)
  );
$$;

create or replace function public.is_anonymous_user()
returns boolean
language sql
stable
set search_path = public, extensions, pg_temp
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
$$;

-- RLS 재귀 방지: profiles 정책을 거치지 않고 역할만 읽음
create or replace function public.profile_role_of(p_id uuid)
returns text
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select role from public.profiles where id = p_id;
$$;

create or replace function public.is_guest_account()
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select auth.uid() is not null
    and coalesce((select is_anonymous from auth.users where id = auth.uid()), false);
$$;

-- 학교 회원: auth.users + auth.identities (Google, 확인된 학교 이메일)
create or replace function public.is_school_member()
returns boolean
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from auth.users u
    join auth.identities i
      on i.user_id = u.id
     and i.provider = 'google'
    where u.id = auth.uid()
      and coalesce(u.is_anonymous, false) = false
      and u.email_confirmed_at is not null
      and lower(coalesce(u.raw_app_meta_data->>'provider', '')) = 'google'
      and public.is_allowed_school_email(u.email)
  );
$$;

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

create or replace function public.get_runtime_config()
returns jsonb
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select jsonb_build_object(
    'test_mode', public.is_test_mode(),
    'allow_legacy_anon_submit', public.allow_legacy_anon_submit(),
    'school_domains', to_jsonb(public.school_domains())
  );
$$;

create or replace function public.set_test_mode(p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', '관리자만 테스트 모드를 변경할 수 있습니다.');
  end if;
  insert into public.site_settings (key, value, updated_at, updated_by)
  values ('test_mode', to_jsonb(coalesce(p_enabled, false)), now(), auth.uid())
  on conflict (key) do update
    set value = excluded.value,
        updated_at = now(),
        updated_by = excluded.updated_by;
  return jsonb_build_object('ok', true, 'test_mode', public.is_test_mode());
end;
$$;

create or replace function public.set_legacy_anon_submit(p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'error', '관리자만 전환 설정을 변경할 수 있습니다.');
  end if;
  insert into public.site_settings (key, value, updated_at, updated_by)
  values ('allow_legacy_anon_submit', to_jsonb(coalesce(p_enabled, false)), now(), auth.uid())
  on conflict (key) do update
    set value = excluded.value,
        updated_at = now(),
        updated_by = excluded.updated_by;
  return jsonb_build_object('ok', true, 'allow_legacy_anon_submit', public.allow_legacy_anon_submit());
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_role text;
  v_name text;
  v_email text;
  v_provider text;
begin
  v_provider := lower(coalesce(new.raw_app_meta_data->>'provider', ''));
  v_email := nullif(btrim(coalesce(new.email, '')), '');

  if coalesce(new.is_anonymous, false) then
    v_role := 'guest';
    v_name := '게스트';
    v_email := null;
  elsif v_provider = 'google' and public.is_allowed_school_email(new.email) then
    v_role := 'student';
    v_name := coalesce(
      nullif(new.raw_user_meta_data->>'full_name', ''),
      split_part(coalesce(new.email, ''), '@', 1)
    );
  else
    v_role := 'student';
    v_name := coalesce(
      nullif(new.raw_user_meta_data->>'display_name', ''),
      split_part(coalesce(new.email, ''), '@', 1)
    );
  end if;

  insert into public.profiles (id, email, display_name, role)
  values (new.id, v_email, coalesce(v_name, ''), v_role)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 로그인된 세션에서는 admin 역할을 INSERT/UPDATE로 만들 수 없음. SQL Editor(auth.uid null)만 허용.
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.role = 'admin' and auth.uid() is not null then
      raise exception '관리자 권한은 SQL Editor에서만 지정할 수 있습니다.';
    end if;
    return new;
  end if;
  if new.id is distinct from old.id then
    raise exception '프로필 ID는 변경할 수 없습니다.';
  end if;
  if new.role is distinct from old.role and auth.uid() is not null then
    raise exception '역할은 SQL Editor에서만 지정할 수 있습니다.';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role
  before insert or update on public.profiles
  for each row execute procedure public.protect_profile_role();

create or replace function public.hook_restrict_auth_users(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user jsonb := coalesce(event->'user', '{}'::jsonb);
  v_email text := lower(btrim(coalesce(v_user->>'email', '')));
  v_anon boolean := coalesce((v_user->>'is_anonymous')::boolean, false);
  v_provider text := lower(coalesce(v_user->'app_metadata'->>'provider', ''));
  v_has_google boolean := false;
  v_hour int;
  v_ident jsonb;
begin
  if v_anon then
    if not public.is_test_mode() then
      return jsonb_build_object(
        'error', jsonb_build_object(
          'message', '게스트 모드는 현재 사용할 수 없습니다.',
          'http_code', 403
        )
      );
    end if;
    delete from public.guest_signup_log where attempted_at < now() - interval '24 hours';
    select count(*) into v_hour from public.guest_signup_log where attempted_at > now() - interval '1 hour';
    if v_hour >= 80 then
      return jsonb_build_object(
        'error', jsonb_build_object(
          'message', '게스트 생성이 많습니다. 잠시 후 다시 시도해 주세요.',
          'http_code', 429
        )
      );
    end if;
    insert into public.guest_signup_log default values;
    return '{}'::jsonb;
  end if;

  for v_ident in select value from jsonb_array_elements(coalesce(v_user->'identities', '[]'::jsonb))
  loop
    if lower(coalesce(v_ident->>'provider', '')) = 'google' then
      v_has_google := true;
    end if;
  end loop;
  if v_provider = 'google' then
    v_has_google := true;
  end if;

  if v_has_google and public.is_allowed_school_email(v_email) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'message', '가천대학교 Google 학교 계정만 회원으로 사용할 수 있습니다.',
      'http_code', 403
    )
  );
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
    where user_id = v_submitted_by
      and attempted_at > now() - interval '24 hours';
    if v_count > v_limit then
      return jsonb_build_object('ok', false, 'error', '등록 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
    end if;
  end if;

  if coalesce(p_payload->>'title', '') = '' or coalesce(p_payload->>'content', '') = '' then
    raise exception '제목과 본문을 입력해 주세요.';
  end if;
  if v_consent not in ('동의', '미동의') then
    v_consent := '미동의';
  end if;
  if v_ai_consent not in ('동의', '미동의') then
    v_ai_consent := '미동의';
  end if;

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
    v_submitted_by,
    v_owner_email,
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

alter table public.site_settings enable row level security;
alter table public.experience_submit_log enable row level security;
alter table public.guest_signup_log enable row level security;
alter table public.profiles enable row level security;
alter table public.posts enable row level security;

drop policy if exists site_settings_admin_all on public.site_settings;
create policy site_settings_admin_all on public.site_settings
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists profiles_update_own_profile on public.profiles;
create policy profiles_update_own_profile on public.profiles
  for update
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists profiles_insert_own on public.profiles;
drop policy if exists profiles_insert_anyone on public.profiles;

drop policy if exists posts_update_admin on public.posts;
create policy posts_update_admin on public.posts
  for update using (public.is_admin()) with check (public.is_admin());
drop policy if exists posts_delete_admin on public.posts;
create policy posts_delete_admin on public.posts
  for delete using (public.is_admin());
drop policy if exists posts_insert_anyone on public.posts;
drop policy if exists posts_insert_owner on public.posts;
drop policy if exists posts_insert_authenticated on public.posts;

revoke all on public.site_settings from public, anon, authenticated;
revoke all on public.experience_submit_log from public, anon, authenticated;
revoke all on public.guest_signup_log from public, anon, authenticated;
revoke insert on public.posts from public, anon, authenticated;
revoke insert on public.profiles from public, anon, authenticated;

revoke all on function public.submit_experience(jsonb) from public;
grant execute on function public.submit_experience(jsonb) to anon, authenticated;

revoke all on function public.get_runtime_config() from public;
grant execute on function public.get_runtime_config() to anon, authenticated;

revoke all on function public.set_test_mode(boolean) from public, anon;
grant execute on function public.set_test_mode(boolean) to authenticated;

revoke all on function public.set_legacy_anon_submit(boolean) from public, anon;
grant execute on function public.set_legacy_anon_submit(boolean) to authenticated;

revoke all on function public.list_my_submissions() from public, anon;
grant execute on function public.list_my_submissions() to authenticated;

revoke all on function public.can_submit_experience() from public;
grant execute on function public.can_submit_experience() to anon, authenticated;

revoke all on function public.is_test_mode() from public;
grant execute on function public.is_test_mode() to anon, authenticated;

revoke all on function public.profile_role_of(uuid) from public, anon, authenticated;

revoke all on function public.hook_restrict_auth_users(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_restrict_auth_users(jsonb) to supabase_auth_admin;
grant execute on function public.is_test_mode() to supabase_auth_admin;
grant execute on function public.is_allowed_school_email(text) to supabase_auth_admin;
grant execute on function public.school_domains() to supabase_auth_admin;

grant execute on function public.lookup_submission(text, text) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

commit;
