-- =============================================================================
-- 3단계 관리자 초대 되돌리기
-- 게시글, 프로필 행, 기존 관리자 역할은 삭제하거나 바꾸지 않는다.
-- admin_invites 와 admin_role_events 기록은 남긴다.
-- =============================================================================

begin;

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

drop function if exists public.accept_admin_invite(text);
drop function if exists public.revoke_admin(uuid);
drop function if exists public.cancel_admin_invite(uuid);
drop function if exists public.list_admin_team();
drop function if exists public.create_admin_invite(text);
drop function if exists public.admin_invite_status(text, timestamptz);
drop function if exists public.lock_admin_role_changes();

drop table if exists public.admin_role_gate;

commit;
