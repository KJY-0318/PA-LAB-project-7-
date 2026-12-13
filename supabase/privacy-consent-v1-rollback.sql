-- Revert stage 2 to compatibility mode. Keep the new client functional,
-- including its consent validation and history, during frontend rollback.
begin;

update public.post_consent_settings set enforce = false where singleton;

grant execute on function public.submit_experience(jsonb) to authenticated;
grant execute on function public.save_my_post(uuid, jsonb, integer, integer) to authenticated;
grant execute on function public.commit_rich_post(uuid, integer, jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
