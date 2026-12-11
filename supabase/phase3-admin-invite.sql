-- =============================================================================
-- 3단계 관리자 초대 (운영 게시글·기존 관리자 역할은 변경하지 않음)
-- 역할 변경은 protect_profile_role 이 허용하는 일회용 nonce 안에서만 수행한다.
-- 판정 기준은 src/lib/adminInviteRules.js 와 같다.
-- =============================================================================

begin;

alter table public.profiles add column if not exists admin_granted_at timestamptz;

create table if not exists public.admin_role_gate (
  id int primary key check (id = 1),
  nonce text not null default ''
);

insert into public.admin_role_gate (id, nonce) values (1, '')
on conflict (id) do nothing;

create table if not exists public.admin_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  token_hash text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'cancelled')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid,
  cancelled_at timestamptz,
  cancelled_by uuid
);

create index if not exists admin_invites_email_idx on public.admin_invites (email, status);

create table if not exists public.admin_role_events (
  id bigint generated always as identity primary key,
  action text not null check (action in ('invite_created', 'invite_cancelled', 'invite_accepted', 'grant', 'revoke')),
  actor_id uuid,
  target_user_id uuid,
  target_email text,
  invite_id uuid,
  created_at timestamptz not null default now()
);

alter table public.admin_role_gate enable row level security;
alter table public.admin_invites enable row level security;
alter table public.admin_role_events enable row level security;

revoke all on public.admin_role_gate from public, anon, authenticated;
revoke all on public.admin_invites from public, anon, authenticated;
revoke all on public.admin_role_events from public, anon, authenticated;

create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_nonce text := coalesce(current_setting('pa.admin_role_nonce', true), '');
  v_gate text := coalesce((select nonce from public.admin_role_gate where id = 1), '');
  v_allowed boolean := v_nonce <> '' and v_nonce = v_gate;
begin
  if tg_op = 'INSERT' then
    if new.role = 'admin' and auth.uid() is not null then
      raise exception '관리자 권한은 초대 수락으로만 부여할 수 있습니다.';
    end if;
    if new.admin_granted_at is not null and auth.uid() is not null then
      raise exception '권한 부여일은 직접 지정할 수 없습니다.';
    end if;
    return new;
  end if;
  if new.id is distinct from old.id then
    raise exception '프로필 ID는 변경할 수 없습니다.';
  end if;
  if new.role is not distinct from old.role and new.admin_granted_at is not distinct from old.admin_granted_at then
    return new;
  end if;
  if auth.uid() is null then
    return new;
  end if;
  if not v_allowed then
    raise exception '역할은 관리자 초대 절차로만 변경할 수 있습니다.';
  end if;
  if not (
    (old.role = 'student' and new.role = 'admin')
    or (old.role = 'admin' and new.role = 'student')
  ) then
    raise exception '허용되지 않은 역할 변경입니다.';
  end if;
  return new;
end;
$$;

-- 역할 변경과 초대 변경은 모두 이 행을 먼저 잠근 뒤 다른 행을 잠근다.
create or replace function public.lock_admin_role_changes()
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform 1 from public.admin_role_gate where id = 1 for update;
end;
$$;

create or replace function public.admin_invite_status(p_status text, p_expires timestamptz)
returns text
language sql
stable
set search_path = public, extensions, pg_temp
as $$
  select case
    when p_status = 'pending' and p_expires <= now() then 'expired'
    else p_status
  end;
$$;

create or replace function public.create_admin_invite(p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_token text;
  v_hash text;
  v_id uuid;
  v_expires timestamptz := now() + interval '24 hours';
begin
  if not public.is_allowed_school_email(v_email) then
    return jsonb_build_object('ok', false, 'code', 'domain');
  end if;
  perform public.lock_admin_role_changes();
  perform pg_advisory_xact_lock(hashtextextended(v_email, 0));
  perform 1 from public.admin_invites
  where email = v_email and status = 'pending' and expires_at > now()
  order by id
  for update;
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if exists (
    select 1
    from auth.users u
    join public.profiles p on p.id = u.id
    where p.role = 'admin'
      and lower(btrim(coalesce(u.email, ''))) = v_email
  ) then
    return jsonb_build_object('ok', false, 'code', 'already_admin');
  end if;
  if exists (
    select 1 from public.admin_invites
    where email = v_email and status = 'pending' and expires_at > now()
  ) then
    return jsonb_build_object('ok', false, 'code', 'duplicate');
  end if;
  v_token := translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_');
  v_hash := encode(extensions.digest(convert_to(v_token, 'utf8'), 'sha256'), 'hex');
  insert into public.admin_invites (email, token_hash, status, created_by, expires_at)
  values (v_email, v_hash, 'pending', auth.uid(), v_expires)
  returning id into v_id;
  insert into public.admin_role_events (action, actor_id, target_email, invite_id)
  values ('invite_created', auth.uid(), v_email, v_id);
  return jsonb_build_object('ok', true, 'invite_id', v_id, 'email', v_email, 'expires_at', v_expires, 'token', v_token);
end;
$$;

create or replace function public.list_admin_team()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_admins jsonb;
  v_invites jsonb;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_admins
  from (
    select p.id, p.email, p.display_name as name, p.admin_granted_at as granted_at, true as active
    from public.profiles p
    where p.role = 'admin'
    order by p.admin_granted_at nulls first, p.email
  ) t;
  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_invites
  from (
    select
      i.id,
      i.email,
      public.admin_invite_status(i.status, i.expires_at) as status,
      i.created_at,
      i.expires_at,
      i.accepted_at,
      i.cancelled_at,
      a.email as created_by_email
    from public.admin_invites i
    left join public.profiles a on a.id = i.created_by
    order by i.created_at desc
  ) t;
  return jsonb_build_object('ok', true, 'admins', v_admins, 'invites', v_invites);
end;
$$;

create or replace function public.cancel_admin_invite(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_row public.admin_invites%rowtype;
begin
  perform public.lock_admin_role_changes();
  select * into v_row from public.admin_invites where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'missing');
  end if;
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_row.status <> 'pending' or v_row.expires_at <= now() then
    return jsonb_build_object('ok', false, 'code', public.admin_invite_status(v_row.status, v_row.expires_at));
  end if;
  update public.admin_invites
    set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid()
    where id = v_row.id;
  insert into public.admin_role_events (action, actor_id, target_email, invite_id)
  values ('invite_cancelled', auth.uid(), v_row.email, v_row.id);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.revoke_admin(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_role text;
  v_email text;
  v_count int;
  v_nonce text;
begin
  if p_user_id = auth.uid() then
    return jsonb_build_object('ok', false, 'code', 'self');
  end if;
  perform public.lock_admin_role_changes();
  perform 1 from public.profiles where role = 'admin' order by id for update;
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select count(*) into v_count from public.profiles where role = 'admin';
  if v_count <= 1 then
    return jsonb_build_object('ok', false, 'code', 'last_admin');
  end if;
  select p.role, lower(btrim(coalesce(u.email, '')))
    into v_role, v_email
  from public.profiles p
  left join auth.users u on u.id = p.id
  where p.id = p_user_id
  for update of p;
  if not found or v_role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'not_admin');
  end if;
  v_nonce := encode(extensions.gen_random_bytes(16), 'hex');
  update public.admin_role_gate set nonce = v_nonce where id = 1;
  perform set_config('pa.admin_role_nonce', v_nonce, true);
  update public.profiles
    set role = 'student', admin_granted_at = null
    where id = p_user_id and role = 'admin';
  update public.admin_role_gate set nonce = '' where id = 1;
  perform set_config('pa.admin_role_nonce', '', true);
  insert into public.admin_role_events (action, actor_id, target_user_id, target_email)
  values ('revoke', auth.uid(), p_user_id, v_email);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.accept_admin_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_hash text;
  v_row public.admin_invites%rowtype;
  v_email text;
  v_role text;
  v_nonce text;
  v_status text;
begin
  if auth.uid() is null or public.is_guest_account() then
    return jsonb_build_object('ok', false, 'code', 'not_school');
  end if;
  if p_token is null or length(btrim(p_token)) < 20 or length(p_token) > 200 then
    return jsonb_build_object('ok', false, 'code', 'missing');
  end if;
  v_hash := encode(extensions.digest(convert_to(btrim(p_token), 'utf8'), 'sha256'), 'hex');
  perform public.lock_admin_role_changes();
  select * into v_row from public.admin_invites where token_hash = v_hash for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'missing');
  end if;
  if not public.is_school_member() then
    return jsonb_build_object('ok', false, 'code', 'not_school');
  end if;
  v_status := public.admin_invite_status(v_row.status, v_row.expires_at);
  if v_status <> 'pending' then
    return jsonb_build_object('ok', false, 'code', case v_status when 'expired' then 'expired' when 'cancelled' then 'cancelled' else 'used' end);
  end if;
  select lower(btrim(coalesce(email, ''))) into v_email from auth.users where id = auth.uid();
  if v_email is distinct from v_row.email then
    return jsonb_build_object('ok', false, 'code', 'email_mismatch');
  end if;
  select role into v_role from public.profiles where id = auth.uid() for update;
  if not found or v_role = 'guest' then
    return jsonb_build_object('ok', false, 'code', 'not_school');
  end if;
  if v_role <> 'admin' and v_role <> 'student' then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if v_role = 'student' then
    v_nonce := encode(extensions.gen_random_bytes(16), 'hex');
    update public.admin_role_gate set nonce = v_nonce where id = 1;
    perform set_config('pa.admin_role_nonce', v_nonce, true);
    update public.profiles
      set role = 'admin', admin_granted_at = now()
      where id = auth.uid() and role = 'student';
    if not found then
      raise exception 'role_conflict';
    end if;
    update public.admin_role_gate set nonce = '' where id = 1;
    perform set_config('pa.admin_role_nonce', '', true);
    insert into public.admin_role_events (action, actor_id, target_user_id, target_email, invite_id)
    values ('grant', auth.uid(), auth.uid(), v_row.email, v_row.id);
  end if;
  update public.admin_invites
    set status = 'accepted', accepted_at = now(), accepted_by = auth.uid()
    where id = v_row.id and status = 'pending';
  if not found then
    raise exception 'invite_conflict';
  end if;
  insert into public.admin_role_events (action, actor_id, target_user_id, target_email, invite_id)
  values ('invite_accepted', auth.uid(), auth.uid(), v_row.email, v_row.id);
  return jsonb_build_object('ok', true, 'code', 'granted');
end;
$$;

revoke all on function public.lock_admin_role_changes() from public, anon, authenticated;
revoke all on function public.admin_invite_status(text, timestamptz) from public, anon, authenticated;
revoke all on function public.create_admin_invite(text) from public, anon;
revoke all on function public.list_admin_team() from public, anon;
revoke all on function public.cancel_admin_invite(uuid) from public, anon;
revoke all on function public.revoke_admin(uuid) from public, anon;
revoke all on function public.accept_admin_invite(text) from public, anon;

grant execute on function public.create_admin_invite(text) to authenticated;
grant execute on function public.list_admin_team() to authenticated;
grant execute on function public.cancel_admin_invite(uuid) to authenticated;
grant execute on function public.revoke_admin(uuid) to authenticated;
grant execute on function public.accept_admin_invite(text) to authenticated;

commit;
