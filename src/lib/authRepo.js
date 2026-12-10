import { SCHOOL_DOMAINS } from "../data/constants";
import { nowIso } from "./format";
import { getSupabase, isSupabaseConfigured, supabaseConfigError } from "./supabaseClient";

const listeners = new Set();
let cached = null;
let listening = false;

export class AuthError extends Error {
  constructor(message) {
    super(message);
    this.name = "AuthError";
  }
}

function schoolEmail(email) {
  const v = email.trim().toLowerCase();
  const at = v.lastIndexOf("@");
  if (at < 1) return false;
  return SCHOOL_DOMAINS.includes(v.slice(at + 1));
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

async function profileSession(user) {
  const supabase = getSupabase();
  const { data, error } = await supabase.from("profiles").select("role, display_name, email").eq("id", user.id).maybeSingle();
  if (error) throw new AuthError(`권한을 확인하지 못했습니다. ${error.message}`);
  const role = data?.role || "student";
  return {
    email: data?.email || user.email,
    displayName: data?.display_name || user.user_metadata?.display_name || user.email,
    role,
    provider: "supabase",
    signedInAt: nowIso(),
    userId: user.id,
  };
}

export function getSession() {
  return cached;
}

export function isAdminSession(session = cached) {
  return Boolean(session?.userId && session?.role === "admin" && session?.provider === "supabase");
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
  if (error || !user) {
    cached = null;
    emit();
    return false;
  }
  try {
    const session = await profileSession(user);
    if (session.role !== "admin") {
      cached = null;
      emit();
      return false;
    }
    cached = session;
    emit();
    return true;
  } catch {
    cached = null;
    emit();
    return false;
  }
}

export function subscribeAuth(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function initAuth() {
  clearLegacyAuthStorage();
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
          const next = await profileSession(session.user);
          cached = next.role === "admin" ? next : null;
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
      const session = await profileSession(data.session.user);
      cached = session.role === "admin" ? session : null;
    } catch {
      cached = null;
    }
  } else {
    cached = null;
  }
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
  const c = email.trim().toLowerCase();
  if (!schoolEmail(c)) throw new AuthError(`관리자는 학교 계정만 사용할 수 있습니다. (${SCHOOL_DOMAINS.join(", ")})`);
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({ email: c, password });
  if (error) throw new AuthError("아이디 또는 비밀번호가 올바르지 않습니다.");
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
