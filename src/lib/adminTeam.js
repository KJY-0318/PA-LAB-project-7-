import { reloadCurrentSession } from "./authRepo";
import { sanitizeAuthError } from "./oauthCallback";
import { getSupabase, isSupabaseConfigured, supabaseConfigError } from "./supabaseClient";

const INVITE_KEY = "pa-admin-invite";
const INVITE_ERROR_KEY = "pa-admin-invite-error";

const MESSAGES = {
  forbidden: "관리자만 이 작업을 할 수 있습니다.",
  domain: "가천대학교 이메일만 초대할 수 있습니다.",
  already_admin: "이미 관리자인 계정입니다.",
  duplicate: "같은 이메일로 진행 중인 초대가 있습니다.",
  missing: "초대 링크가 올바르지 않습니다.",
  expired: "만료된 초대입니다.",
  used: "이미 사용된 초대입니다.",
  cancelled: "취소된 초대입니다.",
  email_mismatch: "로그인한 학교 계정이 초대받은 이메일과 다릅니다.",
  not_school: "가천대학교 Google 계정으로 로그인해야 합니다.",
  self: "본인의 관리자 권한은 회수할 수 없습니다.",
  last_admin: "마지막 관리자의 권한은 회수할 수 없습니다.",
  not_admin: "관리자 계정이 아닙니다.",
};

export function inviteMessage(code) {
  return MESSAGES[code] || "요청을 처리하지 못했습니다.";
}

export function peekInviteToken() {
  try {
    return sessionStorage.getItem(INVITE_KEY) || "";
  } catch {
    return "";
  }
}

export function captureInviteTokenFromLocation() {
  if (typeof window === "undefined") return "";
  const hash = window.location.hash || "";
  const query = hash.includes("?") ? hash.slice(hash.indexOf("?") + 1) : "";
  const token = new URLSearchParams(query).get("t") || "";
  if (!token) return peekInviteToken();
  try {
    sessionStorage.setItem(INVITE_KEY, token);
  } catch {
    /* 저장 실패 시 이번 페이지만 사용 */
  }
  window.history.replaceState({}, "", `${window.location.origin}${window.location.pathname}${window.location.search}#/invite`);
  return token;
}

export function consumeInviteError() {
  try {
    const code = sessionStorage.getItem(INVITE_ERROR_KEY) || "";
    sessionStorage.removeItem(INVITE_ERROR_KEY);
    return code;
  } catch {
    return "";
  }
}

function rememberInviteError(code) {
  try {
    if (code) sessionStorage.setItem(INVITE_ERROR_KEY, code);
  } catch {
    /* ignore */
  }
}

function clearInviteToken() {
  try {
    sessionStorage.removeItem(INVITE_KEY);
  } catch {
    /* ignore */
  }
}

function withoutSecret(message, secret) {
  let text = String(message || "");
  if (secret) text = text.split(secret).join("");
  return sanitizeAuthError(text);
}

async function rpc(name, args, secret) {
  if (!isSupabaseConfigured()) throw new Error(supabaseConfigError());
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(withoutSecret(error.message, secret));
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) {
    const err = new Error(inviteMessage(payload?.code));
    err.code = payload?.code || "";
    throw err;
  }
  return payload;
}

export async function loadAdminTeam() {
  return rpc("list_admin_team", {});
}

export async function createAdminInvite(email) {
  const payload = await rpc("create_admin_invite", { p_email: email });
  const token = payload.token || "";
  delete payload.token;
  const link = `${window.location.origin}/#/invite?t=${encodeURIComponent(token)}`;
  return { email: payload.email, expiresAt: payload.expires_at, link };
}

export async function cancelAdminInvite(id) {
  await rpc("cancel_admin_invite", { p_id: id });
}

export async function revokeAdmin(userId) {
  await rpc("revoke_admin", { p_user_id: userId });
}

let acceptInFlight = null;

export function acceptStoredInvite(token) {
  if (acceptInFlight) return acceptInFlight;
  acceptInFlight = acceptInviteOnce(token).finally(() => {
    acceptInFlight = null;
  });
  return acceptInFlight;
}

async function acceptInviteOnce(token) {
  const secret = token || peekInviteToken();
  if (!secret) throw Object.assign(new Error(inviteMessage("missing")), { code: "missing" });
  try {
    await rpc("accept_admin_invite", { p_token: secret }, secret);
  } catch (err) {
    if (["expired", "used", "cancelled", "missing"].includes(err.code)) clearInviteToken();
    rememberInviteError(err.code || "");
    throw err;
  }
  clearInviteToken();
  return reloadCurrentSession();
}
