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

export function getSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (!client) {
    const { url, key } = getSupabaseConfig();
    client = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}

export function supabaseConfigError() {
  if (isSupabaseConfigured()) return "";
  return "데이터베이스가 연결되지 않았습니다. VITE_SUPABASE_URL과 VITE_SUPABASE_PUBLISHABLE_KEY를 확인해 주세요.";
}
