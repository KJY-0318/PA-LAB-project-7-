begin;
set local lock_timeout='3s';
alter table public.post_consent_events add column ai_transfer_consent boolean;
do $$
declare
 d text;
 f regprocedure;
 needle text := $a$'ai_consent_version', p_payload->>'ai_consent_version',$a$;
begin
 d := pg_get_functiondef('public.assert_consent_payload(jsonb)'::regprocedure);
 if strpos(d, $a$not in ('ai-v2','ai-v3')$a$)=0 then raise exception 'Unknown validator'; end if;
 execute replace(d,$a$not in ('ai-v2','ai-v3')$a$,$a$not in ('ai-v2','ai-v3','ai-v4')
    or (p_payload->>'ai_consent_version' = 'ai-v4' and
        (p_payload->'ai_transfer_consent') is distinct from to_jsonb(p_payload->>'ai_consent' = '동의'))$a$);
 foreach f in array array[
   'public.submit_experience_with_consent(jsonb)'::regprocedure,
   'public.save_my_post_with_consent(uuid,jsonb,integer,integer)'::regprocedure,
   'public.commit_rich_post_with_consent(uuid,integer,jsonb,jsonb)'::regprocedure
 ] loop
   d := pg_get_functiondef(f);
   if strpos(d,needle)=0 or strpos(d,'assert_consent_payload')=0 then raise exception 'Unknown writer %',f; end if;
   execute replace(d,needle,needle || $a$ 'ai_transfer_consent', p_payload->'ai_transfer_consent',$a$);
 end loop;
end $$;

create function public.capture_ai_transfer_choice() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare choice jsonb;
begin
 if new.consent_type='ai' and new.consent_version='ai-v4' then
   select payload->'ai_transfer_consent' into choice from public.post_consent_write_context
    where backend_pid=pg_backend_pid() and transaction_id=txid_current_if_assigned() and actor_id=auth.uid();
   if choice is distinct from to_jsonb(new.accepted) or new.actor_id is distinct from auth.uid() or auth.uid() is null
     then raise exception 'Invalid transfer consent'; end if;
   new.ai_transfer_consent := choice::boolean;
 end if;
 return new;
end $$;
revoke all on function public.capture_ai_transfer_choice() from public,anon,authenticated;
create trigger record_ai_transfer_choice before insert on public.post_consent_events
for each row execute function public.capture_ai_transfer_choice();

create or replace function public.current_ai_consent_version(p_id uuid)
returns text language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select case when e.consent_version='ai-v4' and e.ai_transfer_consent=e.accepted
   and e.accepted=(p.ai_consent='동의') and e.actor_id=p.submitted_by then e.consent_version end
 from public.posts p join lateral (
  select accepted,consent_version,actor_id,ai_transfer_consent from public.post_consent_events
  where post_id=p.id and consent_type='ai' order by recorded_at desc,id desc limit 1
 ) e on true where p.id=p_id and public.is_school_member()
 and (p.submitted_by=auth.uid() or public.is_admin());
$$;
revoke all on function public.current_ai_consent_version(uuid) from public,anon;
grant execute on function public.current_ai_consent_version(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
