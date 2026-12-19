-- 회원 탈퇴 신청만 저장합니다. 계정, 글, 댓글, 사진은 삭제하지 않습니다.
-- 적용 전 읽기 전용 확인을 먼저 하세요.

begin;

create table if not exists public.account_withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  check (user_id is not null or status = '완료'),
  status text not null default '접수' check (status in ('접수', '처리중', '보류', '완료')),
  created_at timestamptz not null default now(),
  unique (user_id)
);

alter table public.account_withdrawal_requests enable row level security;
revoke all on public.account_withdrawal_requests from public, anon, authenticated;

create or replace function public.request_account_withdrawal()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_row public.account_withdrawal_requests%rowtype;
begin
  if auth.uid() is null or public.is_school_member() is distinct from true then
    return jsonb_build_object('ok', false, 'error', '학교 계정으로 로그인한 본인만 신청할 수 있습니다.');
  end if;
  insert into public.account_withdrawal_requests (user_id, status)
  values (auth.uid(), '접수')
  on conflict (user_id) do nothing;
  select * into v_row from public.account_withdrawal_requests where user_id = auth.uid();
  return jsonb_build_object('ok', true, 'status', v_row.status, 'id', v_row.id);
end;
$$;

create or replace function public.my_account_withdrawal()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_row public.account_withdrawal_requests%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', '로그인이 필요합니다.');
  end if;
  select * into v_row from public.account_withdrawal_requests where user_id = auth.uid();
  if v_row.id is null then
    return jsonb_build_object('ok', true, 'request', null);
  end if;
  return jsonb_build_object('ok', true, 'request', jsonb_build_object('id', v_row.id, 'status', v_row.status, 'created_at', v_row.created_at));
end;
$$;

create or replace function public.list_account_withdrawals()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if public.is_admin() is distinct from true or public.is_school_member() is distinct from true then
    return jsonb_build_object('ok', false, 'error', '관리자만 탈퇴 신청을 볼 수 있습니다.');
  end if;
  return jsonb_build_object(
    'ok', true,
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'status', status, 'created_at', created_at) order by created_at desc)
      from public.account_withdrawal_requests
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.request_account_withdrawal() from public, anon;
revoke all on function public.my_account_withdrawal() from public, anon;
revoke all on function public.list_account_withdrawals() from public, anon;
grant execute on function public.request_account_withdrawal() to authenticated;
grant execute on function public.my_account_withdrawal() to authenticated;
grant execute on function public.list_account_withdrawals() to authenticated;

notify pgrst, 'reload schema';

commit;
