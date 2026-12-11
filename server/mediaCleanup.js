import { createClient } from "@supabase/supabase-js";

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function headerValue(req, name) {
  const raw = req.headers?.[name] ?? req.headers?.[name.toLowerCase()] ?? "";
  return String(Array.isArray(raw) ? raw[0] : raw);
}

function parseJsonText(raw) {
  const text = String(raw || "").trim();
  if (!text) return {};
  return JSON.parse(text);
}

async function readBody(req) {
  const existing = req.body;
  if (Buffer.isBuffer(existing)) return parseJsonText(existing.toString("utf8"));
  if (typeof existing === "string") return parseJsonText(existing);
  if (existing && typeof existing === "object" && !Array.isArray(existing)) return existing;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return parseJsonText(Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8"));
}

function payloadOf(data) {
  return typeof data === "string" ? JSON.parse(data) : data;
}

export const SIGNED_SECONDS = 30;
export const SERVICE_ROLE_ENV = "SUPABASE_SERVICE_ROLE_KEY";

export function normalizeServiceKey(value) {
  let key = String(value || "").trim();
  if ((key.startsWith("\"") && key.endsWith("\"")) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1).trim();
  }
  return key;
}

export function isNewSecretKey(key) {
  return String(key || "").startsWith("sb_secret_");
}

export function fetchWithoutSecretBearer(serviceKey, baseFetch = fetch) {
  return async (input, init = {}) => {
    const headers = new Headers(init.headers || {});
    if (isNewSecretKey(serviceKey)) {
      const auth = headers.get("authorization") || "";
      if (auth === `Bearer ${serviceKey}`) headers.delete("authorization");
      if (!headers.has("apikey")) headers.set("apikey", serviceKey);
    }
    return baseFetch(input, { ...init, headers });
  };
}

function serviceClient(url, serviceKey) {
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fetchWithoutSecretBearer(serviceKey) },
  });
}

export function removedPaths(data) {
  if (!Array.isArray(data)) return [];
  return data.map((item) => item?.name || item?.path).filter((name) => typeof name === "string" && name);
}

export function storageDetail(error) {
  const message = String(error?.message || error?.error || "").replace(/\s+/g, " ").trim().slice(0, 180);
  if (!message || /service_role|bearer|\beyJ/i.test(message)) return "Storage 인증에 실패했습니다.";
  return message;
}

export function storageObjectMissing(error) {
  const text = `${error?.message || ""} ${error?.statusCode || error?.status || ""}`.toLowerCase();
  return text.includes("not found") || text.includes("does not exist") || text.includes("404");
}

export function confirmedCleanupPaths(requested, removedData, stillPresent) {
  const deleted = new Set(removedPaths(removedData));
  const present = new Set(stillPresent || []);
  return (requested || []).filter((path) => deleted.has(path) || !present.has(path));
}

export async function handleMediaCleanup(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== "POST") {
    json(res, 405, { ok: false, error: "POST만 허용됩니다." });
    return;
  }
  try {
    const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
    const anon = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "";
    const serviceKey = normalizeServiceKey(process.env[SERVICE_ROLE_ENV] || "");
    const token = headerValue(req, "authorization").replace(/^Bearer\s+/i, "").trim();
    if (!url || !anon || !serviceKey) {
      json(res, 500, { ok: false, error: "서버 Storage 설정이 없습니다." });
      return;
    }
    if (!token) {
      json(res, 401, { ok: false, error: "로그인이 필요합니다." });
      return;
    }
    const body = await readBody(req);
    const requested = Array.isArray(body.paths) ? body.paths.map((path) => String(path || "")).filter(Boolean).slice(0, 100) : [];
    if (!requested.length) {
      json(res, 200, { ok: true, removed: 0 });
      return;
    }
    const userClient = createClient(url, anon, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const claimed = await userClient.rpc("claim_media_cleanup", { p_paths: requested });
    if (claimed.error) {
      json(res, 403, { ok: false, error: "삭제 대상을 확인하지 못했습니다." });
      return;
    }
    const claim = payloadOf(claimed.data);
    const paths = Array.isArray(claim?.paths) ? claim.paths.filter((path) => requested.includes(path)) : [];
    if (!claim?.ok || !paths.length) {
      json(res, claim?.ok ? 200 : 403, { ok: Boolean(claim?.ok), removed: 0, error: claim?.ok ? undefined : "삭제 권한이 없습니다." });
      return;
    }
    const admin = serviceClient(url, serviceKey);
    const removed = await admin.storage.from("post-media").remove(paths);
    if (removed.error && !storageObjectMissing(removed.error)) {
      await Promise.all(paths.map((path) => userClient.rpc("note_media_cleanup_error", { p_path: path, p_error: removed.error.message })));
      json(res, 502, { ok: false, error: `사진 파일을 삭제하지 못했습니다. ${storageDetail(removed.error)}`.trim() });
      return;
    }
    const deleted = new Set(removed.error ? [] : removedPaths(removed.data));
    const unchecked = paths.filter((path) => !deleted.has(path));
    const stillPresent = [];
    const unknown = [];
    const probeErrors = [];
    for (const path of unchecked) {
      const probe = await admin.storage.from("post-media").download(path);
      if (!probe.error && probe.data) stillPresent.push(path);
      else if (probe.error && !storageObjectMissing(probe.error)) {
        unknown.push(path);
        probeErrors.push(storageDetail(probe.error));
      }
    }
    const confirmed = confirmedCleanupPaths(paths, removed.error ? [] : removed.data, [...stillPresent, ...unknown]);
    const detail = probeErrors[0] || (removed.error ? storageDetail(removed.error) : stillPresent.length ? "파일이 아직 남아 있습니다." : "");
    if (!confirmed.length) {
      await Promise.all(paths.map((path) => userClient.rpc("note_media_cleanup_error", { p_path: path, p_error: detail || "파일이 아직 남아 있습니다." })));
      json(res, 502, { ok: false, error: `사진 파일을 삭제하지 못했습니다. ${detail}`.trim() });
      return;
    }
    const done = await admin.rpc("complete_media_cleanup", { p_paths: confirmed });
    if (done.error || payloadOf(done.data)?.ok === false) {
      json(res, 502, { ok: false, error: "파일은 삭제되었지만 정리 완료 표시에 실패했습니다. 다시 시도해 주세요." });
      return;
    }
    const pending = stillPresent.length + unknown.length;
    json(res, pending ? 502 : 200, {
      ok: pending === 0,
      removed: confirmed.length,
      error: pending ? `일부 사진 파일을 삭제하지 못했습니다. ${detail}`.trim() : undefined,
    });
  } catch {
    json(res, 500, { ok: false, error: "사진 정리를 처리하지 못했습니다." });
  }
}

export async function handleMediaUrls(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== "POST") {
    json(res, 405, { ok: false, error: "POST만 허용됩니다." });
    return;
  }
  try {
    const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
    const anon = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "";
    const serviceKey = normalizeServiceKey(process.env[SERVICE_ROLE_ENV] || "");
    const token = headerValue(req, "authorization").replace(/^Bearer\s+/i, "").trim();
    if (!url || !anon || !serviceKey) {
      json(res, 500, { ok: false, error: "서버 Storage 설정이 없습니다." });
      return;
    }
    const body = await readBody(req);
    const userClient = createClient(url, anon, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: token ? { headers: { Authorization: `Bearer ${token}` } } : {},
    });
    let rows = [];
    if (body.kind === "covers") {
      const ids = Array.isArray(body.ids) ? body.ids.slice(0, 100) : [];
      const listed = await userClient.rpc("list_cover_paths", { p_ids: ids });
      if (listed.error) {
        json(res, 403, { ok: false, error: "대표 사진을 확인하지 못했습니다." });
        return;
      }
      rows = payloadOf(listed.data);
    } else {
      const listed = await userClient.rpc("list_post_media", {
        p_post_id: body.postId,
        p_revision_id: body.revisionId || null,
      });
      if (listed.error) {
        json(res, 403, { ok: false, error: "사진을 확인하지 못했습니다." });
        return;
      }
      rows = payloadOf(listed.data);
    }
    if (!Array.isArray(rows) || !rows.length) {
      json(res, 200, { ok: true, items: [] });
      return;
    }
    const admin = serviceClient(url, serviceKey);
    const signed = await admin.storage.from("post-media").createSignedUrls(rows.map((row) => row.path).filter(Boolean), SIGNED_SECONDS);
    if (signed.error) {
      json(res, 502, { ok: false, error: "사진 주소를 만들지 못했습니다." });
      return;
    }
    const byPath = new Map((signed.data || []).map((item) => [item.path, item.signedUrl]));
    json(res, 200, {
      ok: true,
      expiresIn: SIGNED_SECONDS,
      items: rows.map((row) => ({ ...row, url: byPath.get(row.path) || "" })),
    });
  } catch {
    json(res, 500, { ok: false, error: "사진 주소를 만들지 못했습니다." });
  }
}
