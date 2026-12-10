/**
 * Educational mock admin auth (LocalStorage).
 * Production: replace this module with Supabase Auth + RLS.
 * Future options (not wired now): Gachon email, Google Workspace, portal SSO.
 * Passwords are stored only as SHA-256 hashes, never plaintext.
 */
import { ADMIN_INVITE_CODE, KEYS, SCHOOL_DOMAINS } from "../data/constants";
import { nowIso } from "./format";
import { sha256Hex } from "./crypto";
import { readJson, writeJson } from "./storage";

const listeners = new Set();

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

async function hashPassword(email, password) {
  return sha256Hex(`${email.trim().toLowerCase()}::${password}`);
}

function users() {
  const list = readJson(KEYS.users, []);
  return Array.isArray(list) ? list : [];
}

function sessionOf(user) {
  return {
    email: user.email,
    displayName: user.displayName,
    role: "admin",
    provider: user.provider,
    signedInAt: nowIso(),
  };
}

function emit() {
  listeners.forEach((fn) => fn());
}

export function getSession() {
  const s = readJson(KEYS.session, null);
  if (!s?.email || s.role !== "admin") return null;
  return s;
}

export function subscribeAuth(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function signOut() {
  localStorage.removeItem(KEYS.session);
  emit();
}

export async function registerAdmin({ email, password, displayName, adminCode }) {
  const c = email.trim().toLowerCase();
  if (!schoolEmail(c)) throw new AuthError(`학교 계정만 사용할 수 있습니다. (${SCHOOL_DOMAINS.join(", ")})`);
  if (password.length < 8) throw new AuthError("비밀번호는 8자 이상이어야 합니다.");
  const name = displayName.trim();
  if (!name) throw new AuthError("표시 이름을 입력해 주세요.");
  if (adminCode.trim() !== ADMIN_INVITE_CODE) throw new AuthError("관리자 초대 코드가 올바르지 않습니다.");
  const list = users();
  if (list.some((u) => u.email === c)) throw new AuthError("이미 등록된 관리자 계정입니다. 로그인해 주세요.");
  const user = {
    email: c,
    displayName: name,
    role: "admin",
    provider: "school-email",
    passwordHash: await hashPassword(c, password),
    createdAt: nowIso(),
  };
  writeJson(KEYS.users, [...list, user]);
  const session = sessionOf(user);
  writeJson(KEYS.session, session);
  emit();
  return session;
}

export async function loginAdmin(email, password) {
  const c = email.trim().toLowerCase();
  if (!schoolEmail(c)) throw new AuthError(`관리자는 학교 계정만 사용할 수 있습니다. (${SCHOOL_DOMAINS.join(", ")})`);
  const user = users().find((u) => u.email === c);
  if (!user || user.provider !== "school-email") {
    throw new AuthError("등록되지 않은 관리자 계정이거나 아이디가 올바르지 않습니다.");
  }
  if (user.role !== "admin") {
    throw new AuthError("관리자 계정만 로그인할 수 있습니다.");
  }
  if ((await hashPassword(c, password)) !== user.passwordHash) {
    throw new AuthError("아이디 또는 비밀번호가 올바르지 않습니다.");
  }
  const session = sessionOf(user);
  writeJson(KEYS.session, session);
  emit();
  return session;
}
