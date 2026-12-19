import { createClient } from "@supabase/supabase-js";
import { BATCH_LIMIT, generateSummaryAndTags, hashContent, openaiTransferAllowed } from "./aiOpenAI.js";
import { AI_CONSENT_VERSION } from "../src/domain/consent.js";
import { uniqueTags } from "./aiValidate.js";

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function safeMessage(err) {
  let msg = String(err?.message || err || "서버 오류");
  msg = msg.replace(/sk-[A-Za-z0-9_-]+/g, "[redacted]");
  msg = msg.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]");
  return msg.slice(0, 300);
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
  if (existing && typeof existing === "object" && !Array.isArray(existing)) {
    if (existing.type === "Buffer" && Array.isArray(existing.data)) {
      return parseJsonText(Buffer.from(existing.data).toString("utf8"));
    }
    return existing;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return parseJsonText(Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8"));
}

function supabaseFromReq(req) {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "";
  const rawAuth = headerValue(req, "authorization");
  const token = rawAuth.replace(/^Bearer\s+/i, "").trim();
  if (!url || !key) throw Object.assign(new Error("Supabase 환경변수가 없습니다."), { status: 500 });
  if (!token) throw Object.assign(new Error("관리자 로그인이 필요합니다."), { status: 401 });
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

async function requireAdmin(supabase) {
  const { data, error } = await supabase.rpc("is_admin");
  if (error) throw Object.assign(new Error(`관리자 확인 실패: ${error.message}`), { status: 403 });
  if (!data) throw Object.assign(new Error("관리자만 사용할 수 있습니다."), { status: 403 });
}

async function requireAdminOrAuthor(supabase, postId) {
  const { data, error } = await supabase.rpc("is_admin");
  if (error) throw Object.assign(new Error(`관리자 확인 실패: ${error.message}`), { status: 403 });
  if (data) return;
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData?.user) throw Object.assign(new Error("로그인이 필요합니다."), { status: 401 });
  const { data: post, error: postError } = await supabase.from("posts").select("submitted_by").eq("id", postId).maybeSingle();
  if (postError || !post || post.submitted_by !== userData.user.id) {
    throw Object.assign(new Error("작성자 또는 관리자만 사용할 수 있습니다."), { status: 403 });
  }
}

function eligible(post) {
  return post?.consent === "동의" && post?.review_status === "승인" && post?.ai_consent === "동의";
}

async function applyAi(supabase, post, patch) {
  const { data, error } = await supabase.rpc("apply_post_ai", {
    p_id: post.id,
    p_edit_version: post.edit_version,
    p_status: patch.ai_status,
    p_summary: patch.ai_summary ?? null,
    p_tags: patch.ai_tags ?? null,
    p_hash: patch.ai_content_hash || "",
  });
  if (error) throw error;
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (payload?.ok !== true) {
    return {
      stale: payload?.code === "stale",
      skipped: Boolean(payload?.skipped),
      error: payload?.code === "stale"
        ? "게시글이 수정되어 AI 결과를 저장하지 않았습니다."
        : payload?.code === "forbidden"
          ? "요약을 저장할 권한이 없습니다."
          : "요약을 데이터베이스에 저장하지 못했습니다. 기존 요약은 유지됩니다.",
    };
  }
  return { stale: false, skipped: false };
}

function isStructuredSummary(summary) {
  return Array.isArray(summary) && summary.length === 3 && summary.every((item) => {
    try {
      const parsed = JSON.parse(item);
      return parsed?.icon && parsed?.headline && parsed?.detail;
    } catch {
      return false;
    }
  });
}

async function writePost(supabase, post, patch) {
  const applied = await applyAi(supabase, post, patch);
  if (applied.stale || applied.skipped || applied.error) return applied;
  return { stale: false, skipped: false };
}

async function currentAiConsent(supabase, postId) {
  const { data, error } = await supabase.rpc("current_ai_consent_version", { p_id: postId });
  return !error && data === AI_CONSENT_VERSION;
}

async function generateOne(supabase, postId, { force = false } = {}) {
  const { data: post, error } = await supabase.from("posts").select("*").eq("id", postId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!post) throw Object.assign(new Error("게시글을 찾을 수 없습니다."), { status: 404 });
  if (!openaiTransferAllowed()) {
    return { ok: true, skipped: true, reason: "외부 AI 전송이 꺼져 있어 요약을 만들지 않았습니다.", id: postId };
  }
  if (!(await currentAiConsent(supabase, postId))) {
    return { ok: true, skipped: true, reason: "현재 버전의 AI 동의가 없어 요약을 만들지 않았습니다.", id: postId };
  }
  if (!eligible(post)) {
    return {
      ok: false,
      skipped: true,
      reason: `공개동의·승인·AI처리 동의가 모두 필요합니다. (공개=${post.consent || "없음"}, 상태=${post.review_status || "없음"}, AI동의=${post.ai_consent || "없음"})`,
      id: postId,
    };
  }
  const hash = hashContent(post);
  const hasReadySummary = post.ai_status === "ready" && Array.isArray(post.ai_summary) && post.ai_summary.length === 3;
  if (!force && hasReadySummary && post.ai_content_hash === hash) {
    return { ok: true, skipped: true, reason: "내용이 같아 재생성하지 않았습니다.", id: postId };
  }
  if (post.ai_consent !== "동의") {
    return { ok: false, skipped: true, reason: "AI 활용에 동의하지 않은 게시글입니다.", id: postId };
  }

  if (!hasReadySummary) {
    const pending = await writePost(supabase, post, { ai_status: "pending" });
    if (pending.stale || pending.skipped || pending.error) return { ok: false, skipped: true, reason: pending.error || "게시글이 수정되어 AI 결과를 저장하지 않았습니다.", id: postId };
  }
  try {
    const { data: before, error: checkError } = await supabase.from("posts").select("edit_version, consent, review_status, ai_consent").eq("id", postId).maybeSingle();
    if (checkError || !eligible(before) || before.edit_version !== post.edit_version || !(await currentAiConsent(supabase, postId))) {
      return { ok: true, skipped: true, reason: "동의 또는 글이 변경되어 전송하지 않았습니다.", id: postId };
    }
    const result = await generateSummaryAndTags(post);
    const { data: latest } = await supabase.from("posts").select("edit_version, consent, review_status, ai_consent").eq("id", postId).maybeSingle();
    if (!eligible(latest) || latest.edit_version !== post.edit_version || !(await currentAiConsent(supabase, postId))) {
      return { ok: true, skipped: true, reason: "동의 또는 글이 바뀌어 AI 결과를 저장하지 않았습니다.", id: postId };
    }
    const saved = await writePost(supabase, post, {
      ai_summary: result.summary,
      ai_tags: hasReadySummary ? (post.ai_tags || []) : result.tags,
      ai_generated_at: new Date().toISOString(),
      ai_status: "ready",
      ai_content_hash: hash,
      summary_source: "openai",
    });
    if (saved.stale || saved.skipped || saved.error) {
      return { ok: false, skipped: false, id: postId, error: saved.error || "요약을 데이터베이스에 저장하지 못했습니다. 기존 요약은 유지됩니다." };
    }
    const { data: fresh, error: freshError } = await supabase.from("posts").select("ai_summary, ai_tags").eq("id", postId).maybeSingle();
    if (freshError) throw new Error(freshError.message);
    if (!isStructuredSummary(fresh?.ai_summary)) {
      return { ok: false, skipped: false, id: postId, error: "새 요약이 데이터베이스에 저장되지 않았습니다. 기존 요약은 유지됩니다." };
    }
    return { ok: true, skipped: false, id: postId, summary: fresh.ai_summary, tags: hasReadySummary ? (post.ai_tags || []) : result.tags };
  } catch (err) {
    if (!hasReadySummary) {
      try {
        await writePost(supabase, post, { ai_status: "failed" });
      } catch {
        /* 상태 저장 실패는 원인 메시지보다 우선하지 않음 */
      }
    }
    return { ok: false, skipped: false, id: postId, error: safeMessage(err) };
  }
}

export async function handleAiRequest(req, res) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method === "GET") {
    json(res, 200, {
      ok: true,
      openaiConfigured: Boolean(process.env.OPENAI_API_KEY),
      transferEnabled: openaiTransferAllowed(),
      supabaseConfigured: Boolean(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL),
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
    });
    return;
  }
  if (req.method !== "POST") {
    json(res, 405, { ok: false, error: "POST만 허용됩니다." });
    return;
  }
  try {
    const body = await readBody(req);
    const supabase = supabaseFromReq(req);
    const action = body.action || "generate";
    if (action === "generate") await requireAdminOrAuthor(supabase, body.postId);
    else await requireAdmin(supabase);

    if (action === "save") {
      const tags = uniqueTags(body.tags);
      const summary = Array.isArray(body.summary) ? body.summary.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 3) : [];
      if (summary.length !== 3) {
        json(res, 400, { ok: false, error: "요약은 3문장이어야 합니다." });
        return;
      }
      if (tags.length > 5) {
        json(res, 400, { ok: false, error: "태그는 5개 이하여야 합니다." });
        return;
      }
      const { data: post, error } = await supabase.from("posts").select("id, edit_version, ai_consent, consent, review_status").eq("id", body.postId).maybeSingle();
      if (error || !post) {
        json(res, 404, { ok: false, error: "게시글을 찾을 수 없습니다." });
        return;
      }
      if (!eligible(post) || !(await currentAiConsent(supabase, post.id))) {
        json(res, 403, { ok: false, error: "현재 AI 처리 동의를 확인할 수 없습니다." });
        return;
      }
      const saved = await writePost(supabase, post, {
        ai_summary: summary,
        ai_tags: tags,
        ai_status: "ready",
        summary_source: "admin",
      });
      if (saved.stale) {
        json(res, 409, { ok: false, error: "게시글이 수정되어 요약을 저장하지 않았습니다." });
        return;
      }
      json(res, 200, { ok: true, summary, tags });
      return;
    }

    if (action === "batch") {
      if (body.confirm !== true) {
        json(res, 400, { ok: false, error: "일괄 생성은 confirm: true가 필요합니다." });
        return;
      }
      const ids = Array.isArray(body.postIds) ? body.postIds.slice(0, BATCH_LIMIT) : [];
      if (!ids.length) {
        json(res, 400, { ok: false, error: "대상 게시글이 없습니다." });
        return;
      }
      const results = [];
      for (const id of ids) {
        results.push(await generateOne(supabase, id, { force: Boolean(body.force) }));
      }
      json(res, 200, { ok: true, results, limit: BATCH_LIMIT });
      return;
    }

    if (!body.postId) {
      json(res, 400, { ok: false, error: "postId가 필요합니다." });
      return;
    }
    const result = await generateOne(supabase, body.postId, { force: Boolean(body.force) });
    json(res, result.ok || result.skipped ? 200 : 422, result);
  } catch (err) {
    const status = err.status || (String(err?.message || "").includes("JSON") ? 400 : 500);
    json(res, status, { ok: false, error: safeMessage(err) });
  }
}
