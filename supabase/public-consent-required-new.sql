-- New experience posts must include public sharing consent.
-- Editing an existing post still allows 미동의 so authors can withdraw publication.
-- Apply manually after review. Do not run against production until approved.
-- Does not change stored consent rows.
-- Rollback: public-consent-required-new-rollback.sql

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
  if coalesce(p_payload->>'consent', '') is distinct from '동의' then
    raise exception '경험정보 공개 동의가 필요합니다.' using errcode = '42501';
  end if;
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

revoke all on function public.submit_experience_with_consent(jsonb) from public, anon;
grant execute on function public.submit_experience_with_consent(jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
