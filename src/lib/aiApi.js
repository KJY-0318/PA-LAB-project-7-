import { getSupabase } from "./supabaseClient";

async function authHeader() {
  const supabase = getSupabase();
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error("관리자 로그인이 필요합니다.");
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

export async function requestAi(body) {
  const headers = await authHeader();
  const res = await fetch("/api/ai", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    throw new Error("AI 응답을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
  if (!res.ok && !payload.skipped) {
    throw new Error(payload.error || payload.reason || "AI 요청에 실패했습니다. 잠시 후 다시 시도해 주세요.");
  }
  if (payload.ok === false && !payload.skipped) {
    throw new Error(payload.error || payload.reason || "AI 요청에 실패했습니다. 잠시 후 다시 시도해 주세요.");
  }
  return payload;
}

export function generatePostAi(postId, { force = false } = {}) {
  return requestAi({ action: "generate", postId, force });
}

export function savePostAi(postId, { summary, tags }) {
  return requestAi({ action: "save", postId, summary, tags });
}

export function batchGenerateAi(postIds, { force = false } = {}) {
  return requestAi({ action: "batch", postIds, force, confirm: true });
}
