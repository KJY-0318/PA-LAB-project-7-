-- Stage 2: only after the consent-aware frontend has been verified.
begin;

update public.post_consent_settings set enforce = true where singleton;

-- The SECURITY DEFINER wrappers retain access through their owner.
revoke execute on function public.submit_experience(jsonb) from public, anon, authenticated;
revoke execute on function public.save_my_post(uuid, jsonb, integer, integer) from public, anon, authenticated;
revoke execute on function public.commit_rich_post(uuid, integer, jsonb, jsonb) from public, anon, authenticated;

-- Abort the transaction if the consent wrapper owners cannot call the old functions.
do $$
begin
  if exists (
    select 1
    from (values
      ('public.submit_experience_with_consent(jsonb)'::regprocedure, 'public.submit_experience(jsonb)'::regprocedure),
      ('public.save_my_post_with_consent(uuid,jsonb,integer,integer)'::regprocedure, 'public.save_my_post(uuid,jsonb,integer,integer)'::regprocedure),
      ('public.commit_rich_post_with_consent(uuid,integer,jsonb,jsonb)'::regprocedure, 'public.commit_rich_post(uuid,integer,jsonb,jsonb)'::regprocedure)
    ) as pair(wrapper, legacy)
    join pg_catalog.pg_proc as proc on proc.oid = pair.wrapper
    where not pg_catalog.has_function_privilege(proc.proowner, pair.legacy::oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('authenticated', pair.legacy::oid, 'EXECUTE')
       or pg_catalog.has_function_privilege('anon', pair.legacy::oid, 'EXECUTE')
  ) then
    raise exception 'Consent rollout aborted: check legacy RPC grants and consent wrapper owners.';
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
