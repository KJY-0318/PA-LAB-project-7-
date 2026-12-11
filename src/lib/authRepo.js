import { SCHOOL_DOMAINS } from "../data/constants";
import { nowIso } from "./format";
import { getSupabase, isSupabaseConfigured, supabaseConfigError } from "./supabaseClient";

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

function schoolEmail(email, domains = runtimeConfig.schoolDomains) {
  const v = String(email || "").trim().toLowerCase();
  const at = v.lastIndexOf("@");
  if (at < 1) return false;
  return (domains || SCHOOL_DOMAINS).includes(v.slice(at + 1));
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

async function profileSession(user) {
  const supabase = getSupabase();
  const { data, error } = await supabase.from("profiles").select("role, display_name, email").eq("id", user.id).maybeSingle();
  if (error) throw new AuthError(`권한을 확인하지 못했습니다. ${error.message}`);
  const isAnonymous = Boolean(user.is_anonymous);
  const provider = String(user.app_metadata?.provider || "").toLowerCase();
  const jwtEmail = user.email || "";
  let role = data?.role || "student";
  if (isAnonymous) role = "guest";
  else if (data?.role === "admin") role = "admin";
  else if (provider === "google" && schoolEmail(jwtEmail)) role = "student";
  else role = "student";
  return {
    email: jwtEmail || data?.email || "",
    displayName: data?.display_name || user.user_metadata?.full_name || user.user_metadata?.display_name || (isAnonymous ? "게스트" : jwtEmail),
    role,
    provider: isAnonymous ? "anonymous" : provider || "supabase",
    signedInAt: nowIso(),
    userId: user.id,
    isAnonymous,
    isGuest: isAnonymous,
    isSchoolMember: !isAnonymous && provider === "google" && schoolEmail(jwtEmail),
  };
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
  return Boolean(session?.userId && (session.role === "student" || session.role === "guest" || session.role === "admin"));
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
    const session = await profileSession(user);
    if (session.role !== "admin" || session.isAnonymous) {
      cached = session;
      emit();
      return false;
    }
    cached = session;
    emit();
    return true;
  } catch {
    return false;
  }
}

export function subscribeAuth(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function cleanOAuthParams() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("code") || url.searchParams.has("error") || url.searchParams.has("error_description")) {
      window.history.replaceState({}, "", `${url.origin}/${url.hash || "#/"}`);
    }
  } catch {
    /* ignore */
  }
}

export function readOAuthErrorFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#\/?/, "").split("?")[1] || "");
    return params.get("error_description") || params.get("error") || hash.get("error_description") || hash.get("error") || "";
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
    supabase.auth.onAuthStateChange(async (_event, session) => {
      try {
        if (!session?.user) {
          cached = null;
        } else {
          cached = await profileSession(session.user);
        }
      } catch {
        cached = null;
      }
      emit();
    });
  }
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    cached = null;
    emit();
    return null;
  }
  if (data.session?.user) {
    try {
      cached = await profileSession(data.session.user);
    } catch {
      cached = null;
    }
  } else {
    cached = null;
  }
  cleanOAuthParams();
  emit();
  return cached;
}

export async function signOut() {
  const supabase = getSupabase();
  if (supabase) await supabase.auth.signOut();
  cached = null;
  clearLegacyAuthStorage();
  emit();
}

export async function loginAdmin(email, password) {
  if (!isSupabaseConfigured()) throw new AuthError(supabaseConfigError());
  await loadRuntimeConfig();
  const c = email.trim().toLowerCase();
  if (!schoolEmail(c)) {
    throw new AuthError(`관리자는 학교 계정만 사용할 수 있습니다. (${runtimeConfig.schoolDomains.join(", ")})`);
  }
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({ email: c, password });
  if (error) throw new AuthError("아이디 또는 비밀번호가 올바르지 않습니다.");
  if (data.user?.is_anonymous) {
    await supabase.auth.signOut();
    throw new AuthError("게스트 계정으로는 관리자에 로그인할 수 없습니다.");
  }
  const session = await profileSession(data.user);
  if (session.role !== "admin") {
    await supabase.auth.signOut();
    cached = null;
    emit();
    throw new AuthError("관리자 권한이 없습니다. 데이터베이스에서 역할을 확인해 주세요.");
  }
  cached = session;
  emit();
  return session;
}

export async function loginWithGoogle() {
  if (!isSupabaseConfigured()) throw new AuthError(supabaseConfigError());
  const supabase = getSupabase();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: oauthRedirectTo(),
      queryParams: {
        hd: "gachon.ac.kr",
        prompt: "select_account",
      },
    },
  });
  if (error) throw new AuthError(error.message || "Google 로그인을 시작하지 못했습니다.");
}

export async function loginAsGuest() {
  if (!isSupabaseConfigured()) throw new AuthError(supabaseConfigError());
  await loadRuntimeConfig();
  if (!runtimeConfig.testMode) {
    throw new AuthError("게스트 체험은 테스트 모드에서만 사용할 수 있습니다.");
  }
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) {
    const msg = error.message || "";
    if (/anonymous|disabled|not enabled/i.test(msg)) {
      throw new AuthError("게스트 로그인이 아직 활성화되지 않았습니다. Supabase Authentication에서 Anonymous Sign-in을 켜 주세요.");
    }
    throw new AuthError(error.message || "게스트 세션을 만들지 못했습니다.");
  }
  if (!data.user) throw new AuthError("게스트 세션을 만들지 못했습니다.");
  const session = await profileSession(data.user);
  cached = session;
  emit();
  return session;
}

export async function setTestMode(enabled) {
  const supabase = getSupabase();
  if (!supabase) throw new AuthError(supabaseConfigError());
  const { data, error } = await supabase.rpc("set_test_mode", { p_enabled: enabled });
  if (error) throw new AuthError(error.message);
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) throw new AuthError(payload?.error || "테스트 모드를 변경하지 못했습니다.");
  await loadRuntimeConfig();
  return payload.test_mode;
}
