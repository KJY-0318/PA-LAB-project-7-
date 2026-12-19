import { getSupabase, isSupabaseConfigured, supabaseConfigError } from "./supabaseClient";

export async function requestWithdrawal() {
  if (!isSupabaseConfigured()) throw new Error(supabaseConfigError());
  const supabase = getSupabase();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData?.user) throw new Error("로그인한 본인만 탈퇴를 신청할 수 있습니다.");
  const { data, error } = await supabase.rpc("request_account_withdrawal");
  if (error) throw new Error(error.message);
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) throw new Error(payload?.error || "탈퇴 신청을 저장하지 못했습니다.");
  return payload;
}

export async function myWithdrawal() {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("my_account_withdrawal");
  if (error) throw new Error("탈퇴 신청 상태를 확인하지 못했습니다.");
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) throw new Error("탈퇴 신청 상태를 확인하지 못했습니다.");
  return payload.request || null;
}

export async function listWithdrawals() {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("list_account_withdrawals");
  if (error) throw new Error(error.message);
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) throw new Error(payload?.error || "탈퇴 신청을 불러오지 못했습니다.");
  return payload.requests || [];
}
