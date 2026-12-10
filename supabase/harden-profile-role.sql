-- 로그인된 일반 사용자가 자신의 profiles.role을 admin으로 바꿀 수 없도록 합니다.
-- SQL Editor(인증 없음)에서 기존처럼 관리자 지정은 가능합니다.

create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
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

drop policy if exists profiles_update_own_profile on public.profiles;
create policy profiles_update_own_profile on public.profiles
  for update
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );
