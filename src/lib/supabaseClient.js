import { createClient } from "@supabase/supabase-js";

export function getSupabaseConfig() {
  const url = (import.meta.env.VITE_SUPABASE_URL || "").trim();
  const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim();
  return { url, key };
}

export function isSupabaseConfigured() {
  const { url, key } = getSupabaseConfig();
  return Boolean(url && key);
}

let client;

export function getSupabase(options = {}) {
  if (!isSupabaseConfigured()) return null;
  if (!client) {
    const { url, key } = getSupabaseConfig();
    const flowType = options.flowType === "pkce" ? "pkce" : "implicit";
    client = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType,
      },
    });
  }
  return client;
}

export function supabaseConfigError() {
  if (isSupabaseConfigured()) return "";
  return "지금은 글을 저장할 수 없습니다. 연결을 확인한 뒤 다시 시도해 주세요.";
}
