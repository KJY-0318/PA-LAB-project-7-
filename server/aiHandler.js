import { createClient } from "@supabase/supabase-js";
import { BATCH_LIMIT, generateSummaryAndTags, hashContent } from "./aiOpenAI.js";
import { uniqueTags } from "./aiValidate.js";

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function readBody(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  if (typeof req.body === "string") {
    try {
      return Promise.resolve(JSON.parse(req.body || "{}"));
    } catch {
      return Promise.resolve({});
    }
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function supabaseFromReq(req) {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
  const auth = req.headers.authorization || req.headers.Authorization || "";
  if (!url || !key) throw new Error("Supabase 환경변수가 없습니다.");
  return createClient(url, key, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function requireAdmin(supabase) {
  const { data, error } = await supabase.rpc("is_admin");
  if (error) throw new Error(error.message);
  if (!data) {
    const err = new Error("관리자만 사용할 수 있습니다.");
    err.status = 403;
    throw err;
  }
}

function eligible(post) {
  return post?.consent === "동의" && post?.review_status === "승인" && post?.ai_consent === "동의";
}

async function generateOne(supabase, postId, { force = false } = {}) {
  const { data: post, error } = await supabase.from("posts").select("*").eq("id", postId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!post) {
    const err = new Error("게시글을 찾을 수 없습니다.");
    err.status = 404;
    throw err;
  }
  if (!eligible(post)) {
    return { ok: false, skipped: true, reason: "공개동의·승인·AI처리 동의가 모두 필요합니다.", id: postId };
  }
  const hash = hashContent(post);
  if (!force && post.ai_content_hash === hash && post.ai_status === "ready" && Array.isArray(post.ai_summary) && post.ai_summary.length === 3) {
    return { ok: true, skipped: true, reason: "내용이 같아 재생성하지 않았습니다.", id: postId };
  }

  await supabase.from("posts").update({ ai_status: "pending" }).eq("id", postId);
  try {
    const result = await generateSummaryAndTags(post);
    const { error: upErr } = await supabase
      .from("posts")
      .update({
        ai_summary: result.summary,
        ai_tags: result.tags,
        tags: result.tags,
        ai_generated_at: new Date().toISOString(),
        ai_status: "ready",
        ai_content_hash: hash,
        summary_source: "openai",
      })
      .eq("id", postId);
    if (upErr) throw upErr;
    return { ok: true, skipped: false, id: postId, summary: result.summary, tags: result.tags };
  } catch (err) {
    await supabase
      .from("posts")
      .update({ ai_status: "failed" })
      .eq("id", postId);
    return { ok: false, skipped: false, id: postId, error: err.message || String(err) };
  }
}

export async function handleAiRequest(req, res) {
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
    const body = await readBody(req);
    const supabase = supabaseFromReq(req);
    await requireAdmin(supabase);
    const action = body.action || "generate";

    if (action === "save") {
      const tags = uniqueTags(body.tags);
      const summary = Array.isArray(body.summary) ? body.summary.map((s) => String(s || "").trim()).filter(Boolean).slice(0, 3) : [];
      if (summary.length !== 3) {
        json(res, 400, { ok: false, error: "요약은 3문장이어야 합니다." });
        return;
      }
      if (tags.length < 3 || tags.length > 7) {
        json(res, 400, { ok: false, error: "태그는 3~7개여야 합니다." });
        return;
      }
      const { error } = await supabase
        .from("posts")
        .update({
          ai_summary: summary,
          tags,
          ai_tags: tags,
          ai_status: "ready",
          summary_source: "admin",
        })
        .eq("id", body.postId);
      if (error) throw error;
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
    json(res, err.status || 500, { ok: false, error: err.message || "서버 오류" });
  }
}
