-- Author-profile consent is separate from publication consent and visibility.
-- Existing rows stay null. Null is not treated as agreement.
-- Do not run until reviewed. This file does not update or delete post rows.
-- Rollback: author-profile-consent-rollback.sql

begin;

alter table public.posts
  add column if not exists author_profile_consent text,
  add column if not exists author_profile_consent_version text,
  add column if not exists author_profile_consent_at timestamptz;

comment on column public.posts.author_profile_consent is '작성자 정보 공개 동의. null means no recorded choice and must not be shown as 동의.';
comment on column public.posts.author_profile_consent_version is 'Accepted author-profile consent wording version.';
comment on column public.posts.author_profile_consent_at is 'Server time when the author saved this choice.';

alter table public.posts
  drop constraint if exists posts_author_profile_consent_check;
alter table public.posts
  add constraint posts_author_profile_consent_check
  check (author_profile_consent is null or author_profile_consent in ('동의', '미동의'));

do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.post_consent_events'::regclass
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%consent_type%'
  loop
    execute format('alter table public.post_consent_events drop constraint %I', constraint_name);
  end loop;
end $$;

alter table public.post_consent_events
  add constraint post_consent_events_consent_type_check
  check (consent_type in ('privacy', 'public', 'ai', 'author_profile'));

create or replace view public.public_posts as
select
  p.id, p.is_virtual, p.data_source, p.title, p.experience_type, p.career_field,
  p.experience_subtype, p.campus_experience_kind, p.related_courses, p.preparation_period,
  p.short_tip, p.content, p.preparation_process, p.difficulties, p.advice_to_juniors,
  p.job_detail, p.tags, p.ai_summary,
  case
    when p.author_profile_consent = '동의'
      then public.public_author_label(p.visibility, p.author_name, p.career_field)
    else '익명'
  end as author_name,
  p.visibility, p.consent, p.review_status, p.view_count, p.created_at, p.updated_at,
  p.like_count,
  case
    when p.ai_consent = '동의' then p.ai_tags
    else '{}'::text[]
  end as ai_tags,
  p.ai_status,
  public.public_comment_count(p.id) as comment_count,
  p.content_doc,
  p.preparation_doc,
  p.difficulties_doc,
  p.advice_doc
from public.posts p
where p.consent = '동의' and p.review_status = '승인';

grant select on public.public_posts to anon, authenticated;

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
    or (p_payload->>'author_profile_consent_version') is distinct from 'author-profile-v1'
    or coalesce(p_payload->>'consent', '') not in ('동의', '미동의')
    or coalesce(p_payload->>'ai_consent', '') not in ('동의', '미동의')
    or coalesce(p_payload->>'author_profile_consent', '') not in ('동의', '미동의') then
    raise exception '동의 항목을 확인해 주세요.' using errcode = '42501';
  end if;
end;
$$;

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
    new.ai_consent := (v_context->>'ai_consent');
    new.privacy_consent := true;
    new.privacy_consent_version := v_context->>'privacy_consent_version';
    new.privacy_consent_at := clock_timestamp();
    new.author_profile_consent := v_context->>'author_profile_consent';
    new.author_profile_consent_version := v_context->>'author_profile_consent_version';
    new.author_profile_consent_at := clock_timestamp();
  elsif v_user_write
    and (select enforce from public.post_consent_settings where singleton)
    and (tg_op = 'INSERT' or v_body_changed)
    and coalesce(current_setting('pa.writing_ai', true), '') <> '1' then
    raise exception '개인정보 수집·이용 동의가 필요합니다.' using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function public.record_post_consent_events()
returns trigger
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_context jsonb;
begin
  if auth.uid() is null or new.submitted_by is distinct from auth.uid()
    or new.privacy_consent_at is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.privacy_consent_at is not distinct from old.privacy_consent_at
      and new.author_profile_consent_at is not distinct from old.author_profile_consent_at then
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
    or new.ai_consent is distinct from (v_context->>'ai_consent')
    or new.author_profile_consent is distinct from (v_context->>'author_profile_consent') then
    raise exception '저장된 동의 상태가 선택한 동의 항목과 일치하지 않습니다.' using errcode = '23514';
  end if;

  insert into public.post_consent_events(post_id, consent_type, accepted, consent_version, actor_id)
  values
    (new.id, 'privacy', true, new.privacy_consent_version, auth.uid()),
    (new.id, 'public', new.consent = '동의', (v_context->>'public_consent_version'), auth.uid()),
    (new.id, 'ai', new.ai_consent = '동의', (v_context->>'ai_consent_version'), auth.uid()),
    (new.id, 'author_profile', new.author_profile_consent = '동의', new.author_profile_consent_version, auth.uid());

  return new;
end;
$$;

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
    'ai_consent', p_payload->>'ai_consent',
    'author_profile_consent', p_payload->>'author_profile_consent',
    'author_profile_consent_version', p_payload->>'author_profile_consent_version'
  ));
  v_result := public.submit_experience(p_payload);
  delete from public.post_consent_write_context
    where backend_pid = pg_backend_pid() and transaction_id = txid_current();
  return v_result;
end;
$$;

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
    'ai_consent', p_payload->>'ai_consent',
    'author_profile_consent', p_payload->>'author_profile_consent',
    'author_profile_consent_version', p_payload->>'author_profile_consent_version'
  ));
  v_result := public.save_my_post(p_id, p_payload, p_version, p_revision_version);
  delete from public.post_consent_write_context
    where backend_pid = pg_backend_pid() and transaction_id = txid_current();
  return v_result;
end;
$$;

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
    'ai_consent', p_payload->>'ai_consent',
    'author_profile_consent', p_payload->>'author_profile_consent',
    'author_profile_consent_version', p_payload->>'author_profile_consent_version'
  ));
  v_result := public.commit_rich_post(p_id, p_version, p_payload, p_media);
  delete from public.post_consent_write_context
    where backend_pid = pg_backend_pid() and transaction_id = txid_current();
  return v_result;
end;
$$;

notify pgrst, 'reload schema';

commit;
