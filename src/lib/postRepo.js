import { KEYS } from "../data/constants";
import { SEED_POSTS } from "../data/seed";
import { normalizePost, withDisclaimer } from "../domain/post";
import { isUuid, mergeById, rowToPost } from "./postMapper";
import { today } from "./format";
import { requireAdminAccess } from "./authRepo";
import { getSupabase, isSupabaseConfigured, supabaseConfigError } from "./supabaseClient";
import { viewCountFromLog } from "./engagementRepo";
import { readJson, writeJson } from "./storage";

const listeners = new Set();

function seedPosts() {
  return SEED_POSTS.map((p) => normalizePost({ ...p, content: withDisclaimer(p.content), dataSource: "seed", isVirtual: true })).filter(Boolean);
}

function localStore() {
  const raw = readJson(KEYS.store, null);
  if (!raw) {
    const seeded = { version: 1, posts: seedPosts(), reports: [] };
    writeJson(KEYS.store, seeded);
    return seeded;
  }
  const posts = (raw.posts ?? []).map((p) => {
    const n = normalizePost(p);
    if (!n) return null;
    n.viewCount = Math.max(n.viewCount || 0, viewCountFromLog(n.id));
    return n;
  }).filter(Boolean);
  return { version: 1, posts, reports: raw.reports ?? [] };
}

export function subscribeStore(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  listeners.forEach((fn) => fn());
}

export async function loadStore({ admin = false } = {}) {
  const local = localStore();
  if (!isSupabaseConfigured()) {
    return { ...local, dbError: supabaseConfigError(), dbReady: false };
  }
  const supabase = getSupabase();
  try {
    if (admin) {
      const [{ data: posts, error: postErr }, { data: reports, error: reportErr }] = await Promise.all([
        supabase.from("posts").select("*").order("created_at", { ascending: false }),
        supabase.from("reports").select("*").order("created_at", { ascending: false }),
      ]);
      if (postErr) throw postErr;
      if (reportErr) throw reportErr;
      const mapped = (posts ?? []).map(rowToPost).filter(Boolean);
      return {
        version: 1,
        posts: mergeById(mapped, seedPosts()),
        reports: (reports ?? []).map((r) => ({
          id: r.id,
          postId: r.post_id,
          type: r.type,
          body: r.body,
          status: r.status,
          createdAt: r.created_at,
        })),
        dbError: "",
        dbReady: true,
      };
    }
    const { data, error } = await supabase.from("public_posts").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    const mapped = (data ?? []).map(rowToPost).filter(Boolean);
    return {
      version: 1,
      posts: mergeById(mapped, seedPosts().filter((p) => p.consent === "동의" && p.reviewStatus === "승인")),
      reports: [],
      dbError: "",
      dbReady: true,
    };
  } catch (err) {
    return {
      ...local,
      dbError: `데이터베이스에 연결하지 못했습니다. ${err?.message ?? err}`,
      dbReady: false,
    };
  }
}

export async function submitExperience(form) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  const { data, error } = await supabase.rpc("submit_experience", {
    p_payload: {
      title: form.title,
      content: form.content,
      short_tip: form.shortTip,
      experience_type: form.experienceType,
      career_field: form.careerField,
      experience_subtype: form.experienceSubtype,
      campus_experience_kind: form.experienceType === "학교생활경험" ? form.experienceSubtype : "",
      related_courses: form.relatedCourses ?? [],
      preparation_period: form.preparationPeriod,
      preparation_process: form.preparationProcess ?? "",
      difficulties: form.difficulties ?? "",
      advice_to_juniors: form.adviceToJuniors ?? "",
      job_detail: form.jobDetail ?? "",
      tags: form.tags ?? [],
      ai_summary: form.aiSummary ?? [],
      author_name: form.authorName,
      visibility: form.visibility,
      consent: form.consent,
    },
  });
  if (error) throw new Error(error.message);
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok && payload?.error) throw new Error(payload.error);
  return payload;
}

export async function lookupSubmission(code, token) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  const { data, error } = await supabase.rpc("lookup_submission", {
    p_code: code,
    p_token: token,
  });
  if (error) throw new Error(error.message);
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) throw new Error(payload?.error || "일치하는 제출 내역이 없습니다.");
  return {
    id: payload.id,
    title: payload.title,
    experienceType: payload.experience_type,
    careerField: payload.career_field,
    experienceSubtype: payload.experience_subtype,
    consent: payload.consent,
    reviewStatus: payload.review_status,
    reviewReason: payload.review_reason,
    submitterCode: payload.submitter_code,
    createdAt: payload.created_at,
    isVirtual: payload.is_virtual,
    dataSource: payload.data_source,
  };
}

export async function updateReview(post, { title, content, reviewStatus, reviewReason }) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  const admin = await requireAdminAccess();
  if (!admin) throw new Error("관리자만 게시물을 검토할 수 있습니다.");
  if (!isUuid(post.id)) throw new Error("가상 예시 글은 데이터베이스에서 검토할 수 없습니다.");
  const { error } = await supabase
    .from("posts")
    .update({
      title,
      content,
      review_status: reviewStatus,
      review_reason: reviewReason ?? "",
      reviewed_at: today(),
    })
    .eq("id", post.id);
  if (error) throw new Error(error.message);
  await supabase.from("review_history").insert({
    post_id: post.id,
    status: reviewStatus,
    reason: reviewReason ?? "",
  });
}

export async function addRemoteReport({ postId, type, body }) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  if (!isUuid(postId)) throw new Error("가상 예시 글에는 신고를 저장할 수 없습니다.");
  const { error } = await supabase.from("reports").insert({
    post_id: postId,
    type,
    body,
    status: "미처리",
  });
  if (error) throw new Error(error.message);
}

export function setPostViewCount(postId, viewCount) {
  const cur = localStore();
  writeJson(KEYS.store, {
    ...cur,
    posts: cur.posts.map((p) => (p.id === postId ? { ...p, viewCount: Math.max(0, viewCount) } : p)),
  });
  emit();
}
