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
  return "데이터베이스가 연결되지 않았습니다. VITE_SUPABASE_URL과 VITE_SUPABASE_PUBLISHABLE_KEY를 확인해 주세요.";
}
