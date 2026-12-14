-- Restore only submit_experience_with_consent(jsonb) to the privacy-consent-v1 definition.
-- Does not change the consent enforcement flag, legacy RPC grants, triggers, rows, or other functions.
-- CREATE OR REPLACE keeps the function owner and existing EXECUTE grants.

begin;

create or replace function public.submit_experience_with_consent(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare v_result jsonb;
begin
  perform public.assert_consent_payload(p_payload);
  insert into public.post_consent_write_context (backend_pid, transaction_id, actor_id, payload)
  values (pg_backend_pid(), txid_current(), auth.uid(), jsonb_build_object(
    'privacy_consent_version', p_payload->>'privacy_consent_version',
    'public_consent_version', p_payload->>'public_consent_version',
    'consent', p_payload->>'consent',
    'ai_consent_version', p_payload->>'ai_consent_version',
    'ai_consent', p_payload->>'ai_consent'
  ));
  v_result := public.submit_experience(p_payload);
  delete from public.post_consent_write_context
    where backend_pid = pg_backend_pid() and transaction_id = txid_current();
  return v_result;
end;
$$;

notify pgrst, 'reload schema';
commit;
