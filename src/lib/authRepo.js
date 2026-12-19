import { loginReceipt } from "./loginConsent";
import { SCHOOL_DOMAINS } from "../data/constants";
import { nowIso } from "./format";
import { callbackLandingPath, inspectAuthCallback, sanitizeAuthError } from "./oauthCallback";
import { getSupabase, isSupabaseConfigured, supabaseConfigError } from "./supabaseClient";

const CALLBACK_ERROR_KEY = "pa-auth-callback-error";
const CALLBACK_PENDING_KEY = "pa-auth-callback-pending";
const RETURN_PATH_KEY = "pa-return-path";
const listeners = new Set();
let cached = null;
let listening = false;
let runtimeConfig = { testMode: true, schoolDomains: SCHOOL_DOMAINS };

export class AuthError extends Error {
  constructor(message) {
    super(message);
    this.name = "AuthError";
  }
}

function emit() {
  listeners.forEach((fn) => fn());
}

function clearLegacyAuthStorage() {
  try {
    localStorage.removeItem("gachon-pa-auth-users-v1");
    localStorage.removeItem("gachon-pa-auth-session-v1");
  } catch {
    /* ignore */
  }
}

function oauthRedirectTo() {
  return `${window.location.origin}/`;
}

function rememberAuthError(message) {
  const safe = sanitizeAuthError(message);
  try {
    sessionStorage.setItem(CALLBACK_ERROR_KEY, safe);
  } catch {
    /* ignore */
  }
  return safe;
}

export function consumeAuthCallbackError() {
  try {
    const message = sessionStorage.getItem(CALLBACK_ERROR_KEY) || "";
    sessionStorage.removeItem(CALLBACK_ERROR_KEY);
    return message;
  } catch {
    return "";
  }
}

function rememberAuthCallbackPending() {
  try {
    sessionStorage.setItem(CALLBACK_PENDING_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function consumeAuthCallbackPending() {
  try {
    const pending = sessionStorage.getItem(CALLBACK_PENDING_KEY) === "1";
    sessionStorage.removeItem(CALLBACK_PENDING_KEY);
    return pending;
  } catch {
    return false;
  }
}

function replaceAuthLanding(failed) {
  const path = callbackLandingPath(failed);
  window.history.replaceState({}, "", `${window.location.origin}${path}`);
}

export async function prepareAuthCallback() {
  if (typeof window === "undefined") return;
  const found = inspectAuthCallback(window.location.href);
  if (!found.flow && !found.error) return;
  if (found.error) rememberAuthError(found.error);

  if (isSupabaseConfigured() && found.flow) {
    const supabase = getSupabase({ flowType: found.flow });
    try {
      const { data, error } = await supabase.auth.getSession();
      if (found.error) {
        /* URL의 거부 사유를 유지한다. */
      } else if (error) {
        rememberAuthError(error.message);
      } else if (data?.session?.user) {
        rememberAuthCallbackPending();
      } else {
        rememberAuthError("로그인 응답을 확인하지 못했습니다. 다시 시도해 주세요.");
      }
    } catch (err) {
      rememberAuthError(err?.message || "로그인에 실패했습니다.");
    }
  }

  let failed = false;
  try {
    failed = Boolean(sessionStorage.getItem(CALLBACK_ERROR_KEY));
  } catch {
    failed = Boolean(found.error);
  }
  replaceAuthLanding(failed);
}

function isGachonGoogleUser(user) {
  if (!user || user.is_anonymous || !user.email_confirmed_at) return false;
  const email = String(user.email || "").trim().toLowerCase();
  if (!email.endsWith("@gachon.ac.kr")) return false;
  const identities = Array.isArray(user.identities) ? user.identities : [];
  const google = identities.filter((item) => String(item?.provider || "").toLowerCase() === "google");
  if (!google.length) return false;
  return google.some((item) => {
    const data = item.identity_data || {};
    const identityEmail = String(data.email || "").trim().toLowerCase();
    return identityEmail === email && identityEmail.endsWith("@gachon.ac.kr") && data.email_verified === true;
  });
}

function baseSession(user, profile) {
  const isAnonymous = Boolean(user.is_anonymous);
  const provider = String(user.app_metadata?.provider || "").toLowerCase();
  const jwtEmail = user.email || "";
  const role = isAnonymous ? "guest" : profile?.role === "admin" ? "admin" : "student";
  const isCampusMember = isGachonGoogleUser(user);
  return {
    email: jwtEmail || profile?.email || "",
    displayName: profile?.display_name || user.user_metadata?.full_name || user.user_metadata?.display_name || (isAnonymous ? "게스트" : jwtEmail),
    role,
    provider: isAnonymous ? "anonymous" : provider || "supabase",
    signedInAt: nowIso(),
    userId: user.id,
    isAnonymous,
    isGuest: isAnonymous,
    isSchoolMember: isCampusMember && role !== "admin",
    isCampusMember,
    profileWarning: "",
  };
}

async function profileSession(user) {
  const supabase = getSupabase();
  if (!supabase) return { ...baseSession(user, null), profileWarning: supabaseConfigError() };
  if (!isGachonGoogleUser(user)) return null;
  try {
    if (!(await loginReceipt(supabase, user.id))) {
      return { pendingConsent: user.id, accountEmail: user.email };
    }
  } catch {
    return { pendingConsent: user.id, consentCheckFailed: true };
  }
  let { data, error } = await supabase.from("profiles").select("role, display_name, email, campus_email, campus_verified_at").eq("id", user.id).maybeSingle();
  if (error) {
    const again = await supabase.from("profiles").select("role, display_name, email").eq("id", user.id).maybeSingle();
    data = again.data;
    error = again.error;
  }
  if (error) return { ...baseSession(user, null), profileWarning: "권한 정보를 확인하지 못했습니다. 새로고침해 주세요." };
  return baseSession(user, data);
}

export function getSession() {
  return cached;
}

export function getRuntimeConfig() {
  return runtimeConfig;
}

export function isAdminSession(session = cached) {
  return Boolean(session?.userId && session?.role === "admin" && !session?.isAnonymous);
}

export function isMemberSession(session = cached) {
  return Boolean(session?.userId && session?.isCampusMember);
}

async function acceptSignedInUser(user) {
  if (!user || user.is_anonymous) {
    const supabase = getSupabase();
    if (supabase && user?.is_anonymous) await supabase.auth.signOut();
    cached = null;
    emit();
    return null;
  }
  if (!isGachonGoogleUser(user)) {
    await signOut();
    rememberAuthError("가천대학교 공식 Google 계정(@gachon.ac.kr)만 이용할 수 있습니다. 외부 Gmail 계정으로는 로그인할 수 없습니다.");
    return null;
  }
  const epoch = authEpoch;
  const session = await profileSession(user);
  if (epoch !== authEpoch) return cached;
  cached = session;
  emit();
  return session;
}

export async function loadRuntimeConfig() {
  const supabase = getSupabase();
  if (!supabase) return runtimeConfig;
  try {
    const { data, error } = await supabase.rpc("get_runtime_config");
    if (error) throw error;
    const payload = typeof data === "string" ? JSON.parse(data) : data;
    runtimeConfig = {
      testMode: Boolean(payload?.test_mode),
      schoolDomains: Array.isArray(payload?.school_domains) && payload.school_domains.length ? payload.school_domains : SCHOOL_DOMAINS,
    };
  } catch {
    runtimeConfig = { testMode: runtimeConfig.testMode, schoolDomains: SCHOOL_DOMAINS };
  }
  return runtimeConfig;
}

export async function requireAdminAccess() {
  const supabase = getSupabase();
  if (!supabase) {
    cached = null;
    emit();
    return false;
  }
  const { data, error } = await supabase.auth.getSession();
  const user = data?.session?.user;
  if (error || !user || user.is_anonymous) {
    if (cached && isAdminSession(cached)) {
      cached = null;
      emit();
    }
    return false;
  }
  try {
    const epoch = authEpoch;
    const session = await profileSession(user);
    if (epoch !== authEpoch) return false;
    cached = session;
    emit();
    return session?.role === "admin" && session.isCampusMember && !session.profileWarning;
  } catch {
    return false;
  }
}

export function subscribeAuth(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function readOAuthErrorFromUrl() {
  try {
    return inspectAuthCallback(window.location.href).error || "";
  } catch {
    return "";
  }
}

export async function initAuth() {
  clearLegacyAuthStorage();
  await loadRuntimeConfig();
  if (!isSupabaseConfigured()) {
    cached = null;
    emit();
    return null;
  }
  const supabase = getSupabase();
  if (!listening) {
    listening = true;
    supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user || null;
      const epoch = authEpoch;
      setTimeout(() => {
        if (epoch !== authEpoch) return;
        if (!user) {
          cached = null;
          emit();
          return;
        }
        acceptSignedInUser(user);
      }, 0);
    });
  }
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.user) {
    cached = null;
  } else {
    await acceptSignedInUser(data.session.user);
  }
  const leftover = inspectAuthCallback(window.location.href);
  if (leftover.flow || leftover.error) {
    const failed = Boolean(leftover.error || error || !data?.session?.user);
    if (failed && leftover.error) rememberAuthError(leftover.error);
    else if (failed && error) rememberAuthError(error.message);
    else if (failed) rememberAuthError("로그인 응답을 확인하지 못했습니다. 다시 시도해 주세요.");
    replaceAuthLanding(failed);
  }
  emit();
  return cached;
}

let authEpoch = 0;

export async function signOut() {
  authEpoch += 1;
  cached = null;
  emit();
  const supabase = getSupabase();
  if (supabase) await supabase.auth.signOut();
  cached = null;
  clearLegacyAuthStorage();
  emit();
}

export function rememberReturnPath(path) {
  try {
    if (String(path || "").startsWith("/posts/")) sessionStorage.setItem(RETURN_PATH_KEY, path);
    else sessionStorage.removeItem(RETURN_PATH_KEY);
  } catch {
    /* ignore */
  }
}

export function consumeReturnPath() {
  try {
    const path = sessionStorage.getItem(RETURN_PATH_KEY) || "";
    sessionStorage.removeItem(RETURN_PATH_KEY);
    return path.startsWith("/posts/") ? path : "";
  } catch {
    return "";
  }
}

export async function confirmLoginConsent(userId, accepted) {
  if (!userId || cached?.pendingConsent !== userId || cached.consentCheckFailed || accepted !== true) {
    throw new AuthError("계정과 동의 여부를 다시 확인해 주세요.");
  }
  const epoch = ++authEpoch;
  await loginReceipt(getSupabase(), userId, true);
  if (epoch !== authEpoch) return;
  const next = await reloadCurrentSession();
  if (!next?.isCampusMember) throw new AuthError("동의 기록을 확인하지 못했습니다. 다시 시도해 주세요.");
}

export async function loginWithGoogle() {
  if (!isSupabaseConfigured()) throw new AuthError(supabaseConfigError());
  const supabase = getSupabase();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: oauthRedirectTo(),
      queryParams: {
        prompt: "select_account",
        hd: "gachon.ac.kr",
      },
    },
  });
  if (error) throw new AuthError(sanitizeAuthError(error.message || "Google 로그인을 시작하지 못했습니다."));
}

export async function reloadCurrentSession() {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const user = data?.session?.user;
  if (!user) {
    cached = null;
    emit();
    return null;
  }
  return acceptSignedInUser(user);
}

export async function setTestMode(enabled) {
  const supabase = getSupabase();
  if (!supabase) throw new AuthError(supabaseConfigError());
  const { data, error } = await supabase.rpc("set_test_mode", { p_enabled: enabled });
  if (error) throw new AuthError(sanitizeAuthError(error.message));
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) throw new AuthError(payload?.error || "테스트 모드를 변경하지 못했습니다.");
  await loadRuntimeConfig();
  return payload.test_mode;
}
