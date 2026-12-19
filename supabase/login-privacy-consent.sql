begin;
create table public.login_privacy_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  notice_version text not null,
  accepted_at timestamptz not null default clock_timestamp(),
  primary key (user_id, notice_version)
);
alter table public.login_privacy_consents enable row level security;
revoke all on public.login_privacy_consents from public, anon, authenticated;

create function public.login_privacy_consent(p_user_id uuid, p_version text, p_accept boolean)
returns timestamptz language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or actor is distinct from p_user_id or p_version is distinct from 'login-v1'
     or public.is_school_member() is distinct from true then
    raise exception 'Invalid consent request' using errcode = '42501';
  end if;
  if p_accept is true then
    insert into public.login_privacy_consents(user_id, notice_version)
      values(actor, p_version) on conflict do nothing;
  end if;
  return (select accepted_at from public.login_privacy_consents
          where user_id = actor and notice_version = p_version);
end;
$$;
revoke all on function public.login_privacy_consent(uuid,text,boolean) from public, anon;
grant execute on function public.login_privacy_consent(uuid,text,boolean) to authenticated;
notify pgrst, 'reload schema';
commit;
