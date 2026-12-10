import { ADMIN_INVITE_CODE, SCHOOL_DOMAINS } from "../data/constants";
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
  emit();
}

export async function registerAdmin({ email, password, displayName, adminCode }) {
  if (!isSupabaseConfigured()) throw new AuthError(supabaseConfigError());
  const c = email.trim().toLowerCase();
  if (!schoolEmail(c)) throw new AuthError(`학교 계정만 사용할 수 있습니다. (${SCHOOL_DOMAINS.join(", ")})`);
  if (password.length < 8) throw new AuthError("비밀번호는 8자 이상이어야 합니다.");
  const name = displayName.trim();
  if (!name) throw new AuthError("표시 이름을 입력해 주세요.");
  if (adminCode.trim() !== ADMIN_INVITE_CODE) throw new AuthError("관리자 초대 코드가 올바르지 않습니다.");
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.signUp({
    email: c,
    password,
    options: { data: { display_name: name } },
  });
  if (error) throw new AuthError(error.message);
  if (data.session) await supabase.auth.signOut();
  cached = null;
  emit();
  return {
    pending: true,
    message: data.session
      ? "계정이 생성되었습니다. 관리자 권한은 데이터베이스에서 지정된 뒤 로그인할 수 있습니다."
      : "계정이 생성되었습니다. 이메일 확인 후, 데이터베이스에서 관리자 권한을 지정한 뒤 로그인해 주세요.",
  };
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
