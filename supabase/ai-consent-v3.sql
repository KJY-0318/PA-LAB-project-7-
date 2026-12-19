begin;
set local lock_timeout = '3s';
do $$
declare
  old_def text := pg_get_functiondef('public.assert_consent_payload(jsonb)'::regprocedure);
  new_def text;
begin
  -- Allow the prior client to save during rollout. Only ai-v3 authorizes transfer.
  new_def := replace(old_def, $src$(p_payload->>'ai_consent_version') is distinct from 'ai-v2'$src$,
    $dst$coalesce(p_payload->>'ai_consent_version','') not in ('ai-v2','ai-v3')$dst$);
  if new_def = old_def or old_def not like '%author-profile-v1%' then
    raise exception 'Unexpected validator';
  end if;
  execute new_def;
  if has_function_privilege('anon','public.current_ai_consent_version(uuid)','execute') or
     not has_function_privilege('authenticated','public.current_ai_consent_version(uuid)','execute') then
    raise exception 'Unexpected consent RPC privileges';
  end if;
end $$;
commit;
