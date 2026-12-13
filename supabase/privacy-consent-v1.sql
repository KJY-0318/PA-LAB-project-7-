-- Privacy/public/AI consent ledger. Draft policy wording is not deployment-ready.
-- This migration is additive: it does not rewrite legacy consent states or post data.
-- Apply only after the operator, retention rules, contact, and processor locations are finalized.
-- Stage 1: install consent-aware RPCs while legacy clients can still write.
-- Apply privacy-consent-v1-enforce.sql only after the client rollout is verified.

begin;

alter table public.posts
  add column if not exists privacy_consent boolean not null default false,
  add column if not exists privacy_consent_version text,
  add column if not exists privacy_consent_at timestamptz;

comment on column public.posts.privacy_consent is 'Required data-processing consent state; legacy rows remain false until the author actively accepts.';
comment on column public.posts.privacy_consent_version is 'Consent wording version accepted by the author; no legacy backfill.';
comment on column public.posts.privacy_consent_at is 'Server timestamp for the author consent event; no legacy backfill.';

create table if not exists public.post_consent_events (
  id bigint generated always as identity primary key,
  post_id uuid not null references public.posts(id) on delete cascade,
  consent_type text not null check (consent_type in ('privacy', 'public', 'ai')),
  accepted boolean not null,
  consent_version text not null,
  recorded_at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null
);

create index if not exists post_consent_events_post_time_idx
  on public.post_consent_events (post_id, recorded_at desc, id desc);

alter table public.post_consent_events enable row level security;
revoke all on public.post_consent_events from public, anon, authenticated;

-- Both tables are internal to the SECURITY DEFINER functions.
create table if not exists public.post_consent_settings (
  singleton boolean primary key default true check (singleton),
  enforce boolean not null default false
);
alter table public.post_consent_settings enable row level security;
revoke all on public.post_consent_settings from public, anon, authenticated;
insert into public.post_consent_settings (singleton, enforce)
values (true, false) on conflict (singleton) do nothing;

-- Pending choices exist only while a validated save runs. The transaction
-- rolls back their insert on failure, and wrappers remove them on return.
create table if not exists public.post_consent_write_context (
  backend_pid integer not null,
  transaction_id bigint not null,
  actor_id uuid not null,
  payload jsonb not null,
  primary key (backend_pid, transaction_id)
);
alter table public.post_consent_write_context enable row level security;
revoke all on public.post_consent_write_context from public, anon, authenticated;

create or replace function public.capture_post_consent_events()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_user_write boolean := auth.uid() is not null and not public.is_admin();
  v_body_changed boolean := false;
  v_context jsonb;
  v_author_save boolean := false;
begin
  -- Only this trigger may stamp privacy consent, even during compatibility mode.
  if tg_op = 'INSERT' then
    if new.privacy_consent is distinct from false
      or new.privacy_consent_version is not null
      or new.privacy_consent_at is not null then
      raise exception '개인정보 동의 기록은 직접 설정할 수 없습니다.' using errcode = '42501';
    end if;
  elsif row(new.privacy_consent, new.privacy_consent_version, new.privacy_consent_at)
    is distinct from row(old.privacy_consent, old.privacy_consent_version, old.privacy_consent_at) then
    raise exception '개인정보 동의 기록은 직접 수정할 수 없습니다.' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' then
    v_body_changed := row(
      new.title, new.experience_type, new.career_field, new.experience_subtype,
      new.campus_experience_kind, new.related_courses, new.preparation_period,
      new.short_tip, new.content, new.preparation_process, new.difficulties,
      new.advice_to_juniors, new.job_detail, new.tags, new.author_name,
      new.visibility, new.consent, new.ai_consent, new.content_doc,
      new.preparation_doc, new.difficulties_doc, new.advice_doc
    ) is distinct from row(
      old.title, old.experience_type, old.career_field, old.experience_subtype,
      old.campus_experience_kind, old.related_courses, old.preparation_period,
      old.short_tip, old.content, old.preparation_process, old.difficulties,
      old.advice_to_juniors, old.job_detail, old.tags, old.author_name,
      old.visibility, old.consent, old.ai_consent, old.content_doc,
      old.preparation_doc, old.difficulties_doc, old.advice_doc
    );
  end if;

  v_author_save := tg_op = 'INSERT';
  if tg_op = 'UPDATE' then
    v_author_save := v_body_changed or new.edit_version is distinct from old.edit_version;
  end if;

  if new.submitted_by = auth.uid() and v_author_save then
    select payload into v_context from public.post_consent_write_context
      where backend_pid = pg_backend_pid()
        and transaction_id = txid_current_if_assigned()
        and actor_id = auth.uid();
  end if;

  if v_context is not null then
    -- Phase8 can keep the old AI opt-in value when public consent is withdrawn.
    -- Save the explicit AI choice without changing the post's review or visibility.
    new.ai_consent := (v_context->>'ai_consent');
    new.privacy_consent := true;
    new.privacy_consent_version := v_context->>'privacy_consent_version';
    new.privacy_consent_at := clock_timestamp();
  elsif v_user_write
    and (select enforce from public.post_consent_settings where singleton)
    and (tg_op = 'INSERT' or v_body_changed)
    and coalesce(current_setting('pa.writing_ai', true), '') <> '1' then
    raise exception '개인정보 수집·이용 동의가 필요합니다.' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.capture_post_consent_events() from public, anon, authenticated;
drop trigger if exists posts_capture_consent_events on public.posts;
drop trigger if exists posts_z_capture_consent_events on public.posts;
-- PostgreSQL runs BEFORE triggers of the same kind in name order.
-- Read submitted_by after posts_guard_write has assigned or protected it.
create trigger posts_z_capture_consent_events
  before insert or update on public.posts
  for each row execute procedure public.capture_post_consent_events();

create or replace function public.record_post_consent_events()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_context jsonb;
begin
  -- Only the author path stamps a new explicit decision.
  if auth.uid() is null or new.submitted_by is distinct from auth.uid()
    or new.privacy_consent_at is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.privacy_consent_at is not distinct from old.privacy_consent_at then
      return new;
    end if;
  end if;

  select payload into v_context from public.post_consent_write_context
    where backend_pid = pg_backend_pid()
      and transaction_id = txid_current_if_assigned()
      and actor_id = auth.uid();
  if v_context is null then
    raise exception '검증된 동의 요청이 없습니다.' using errcode = '42501';
  end if;

  if new.consent is distinct from (v_context->>'consent')
    or new.ai_consent is distinct from (v_context->>'ai_consent') then
    raise exception '저장된 동의 상태가 선택한 동의 항목과 일치하지 않습니다.' using errcode = '23514';
  end if;

  insert into public.post_consent_events(post_id, consent_type, accepted, consent_version, actor_id)
  values
    (new.id, 'privacy', true, new.privacy_consent_version, auth.uid()),
    (new.id, 'public', new.consent = '동의',
      (v_context->>'public_consent_version'), auth.uid()),
    (new.id, 'ai', new.ai_consent = '동의',
      (v_context->>'ai_consent_version'), auth.uid());

  return new;
end;
$$;
revoke all on function public.record_post_consent_events() from public, anon, authenticated;
drop trigger if exists posts_record_consent_events on public.posts;
create trigger posts_record_consent_events
  after insert or update on public.posts
  for each row execute procedure public.record_post_consent_events();

create or replace function public.assert_consent_payload(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if auth.uid() is null or public.can_submit_experience() is distinct from true then
    raise exception '로그인 후 글을 등록해 주세요.' using errcode = '42501';
  end if;
  if p_payload->'privacy_consent' is distinct from 'true'::jsonb
    or (p_payload->>'privacy_consent_version') is distinct from 'privacy-v1-draft'
    or (p_payload->>'public_consent_version') is distinct from 'public-v1-draft'
    or (p_payload->>'ai_consent_version') is distinct from 'ai-v1-draft'
    or coalesce(p_payload->>'consent', '') not in ('동의', '미동의')
    or coalesce(p_payload->>'ai_consent', '') not in ('동의', '미동의') then
    raise exception '동의 항목을 확인해 주세요.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.assert_consent_payload(jsonb) from public, anon, authenticated;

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
revoke all on function public.submit_experience_with_consent(jsonb) from public, anon;
grant execute on function public.submit_experience_with_consent(jsonb) to authenticated;

create or replace function public.save_my_post_with_consent(
  p_id uuid, p_payload jsonb, p_version integer, p_revision_version integer
)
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
  v_result := public.save_my_post(p_id, p_payload, p_version, p_revision_version);
  delete from public.post_consent_write_context
    where backend_pid = pg_backend_pid() and transaction_id = txid_current();
  return v_result;
end;
$$;
revoke all on function public.save_my_post_with_consent(uuid, jsonb, integer, integer) from public, anon;
grant execute on function public.save_my_post_with_consent(uuid, jsonb, integer, integer) to authenticated;

create or replace function public.commit_rich_post_with_consent(
  p_id uuid, p_version integer, p_payload jsonb, p_media jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare v_result jsonb;
begin
  perform public.assert_consent_payload(p_payload);
  if not exists (
    select 1 from public.posts where id = p_id and submitted_by = auth.uid()
  ) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  insert into public.post_consent_write_context (backend_pid, transaction_id, actor_id, payload)
  values (pg_backend_pid(), txid_current(), auth.uid(), jsonb_build_object(
    'privacy_consent_version', p_payload->>'privacy_consent_version',
    'public_consent_version', p_payload->>'public_consent_version',
    'consent', p_payload->>'consent',
    'ai_consent_version', p_payload->>'ai_consent_version',
    'ai_consent', p_payload->>'ai_consent'
  ));
  v_result := public.commit_rich_post(p_id, p_version, p_payload, p_media);
  delete from public.post_consent_write_context
    where backend_pid = pg_backend_pid() and transaction_id = txid_current();
  return v_result;
end;
$$;
revoke all on function public.commit_rich_post_with_consent(uuid, integer, jsonb, jsonb) from public, anon;
grant execute on function public.commit_rich_post_with_consent(uuid, integer, jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;

-- Verify after an operator-reviewed application:
-- select column_name from information_schema.columns where table_schema='public' and table_name='posts' and column_name like 'privacy_consent%';
-- select proname, pg_get_function_identity_arguments(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname like '%with_consent';
-- select consent_type, accepted, consent_version, recorded_at from public.post_consent_events where post_id = '<test-post-uuid>' order by id;
-- Rollback: restore compatibility using privacy-consent-v1-rollback.sql.
