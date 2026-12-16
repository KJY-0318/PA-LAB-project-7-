import { KEYS } from "../data/constants";
import { isOperationalPost, normalizePost } from "../domain/post";
import { isUuid, rowToPost } from "./postMapper";
import { today } from "./format";
import { isMemberSession, requireAdminAccess } from "./authRepo";
import { commentCounts } from "./commentRepo";
import { mediaCounts } from "./postMedia";
import { getSupabase, isSupabaseConfigured, supabaseConfigError } from "./supabaseClient";
import { readJson, writeJson } from "./storage";
import { AI_CONSENT_VERSION, AUTHOR_PROFILE_CONSENT_VERSION, PRIVACY_CONSENT_VERSION, PUBLIC_CONSENT_VERSION, authorPublicFields, validNewConsentForm } from "../domain/consent";

const listeners = new Set();
let memberReadAbort = new AbortController();

export function cancelMemberReads() {
  memberReadAbort.abort();
  memberReadAbort = new AbortController();
}

function richSaveError(error) {
  const text = String(error?.message || error || "");
  if (/PGRST202|does not exist|schema cache|function.*commit_rich_post/i.test(text)) {
    return "지금은 서식과 사진을 함께 저장할 수 없습니다. 작성 내용은 이 화면에 남아 있으니 잠시 후 다시 시도해 주세요.";
  }
  return "서식과 사진을 저장하지 못했습니다. 작성 내용은 이 화면에 남아 있으니 다시 시도할 수 있습니다.";
}

function clearLegacyPostStorage() {
  try {
    localStorage.removeItem("gachon-pa-experience-v1");
  } catch {
    /* ignore */
  }
}

function localStore() {
  clearLegacyPostStorage();
  const raw = readJson(KEYS.store, null);
  if (!raw) {
    const empty = { version: 2, posts: [], reports: [] };
    writeJson(KEYS.store, empty);
    return empty;
  }
  const posts = (raw.posts ?? [])
    .map((p) => {
      const n = normalizePost(p);
      if (!n || !isOperationalPost(n)) return null;
      return n;
    })
    .filter(Boolean);
    return { version: 2, posts, reports: raw.reports ?? [], revisions: [] };
}

export function subscribeStore(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  listeners.forEach((fn) => fn());
}

function mapReport(r) {
  return {
    id: r.id,
    postId: r.post_id,
    commentId: r.comment_id || null,
    type: r.type || "오류 신고",
    body: r.body || "",
    status: r.status || "미처리",
    createdAt: r.created_at,
  };
}

export async function loadStore({ admin = false } = {}) {
  const local = { version: 2, posts: [], reports: [], revisions: [], dbError: "", reportsError: "", dbReady: false };
  if (!isSupabaseConfigured()) {
    return { ...local, dbError: supabaseConfigError() };
  }
  if (!isMemberSession()) return loadPostPreviews();
  const supabase = getSupabase();
  const signal = memberReadAbort.signal;
  try {
    if (admin) {
      const allowed = await requireAdminAccess();
      if (!allowed) {
        return loadStore({ admin: false });
      }
      const [{ data: posts, error: postErr }, reportRes] = await Promise.all([
        supabase.from("posts").select("*, edit_version").order("created_at", { ascending: false }).abortSignal(signal),
        supabase.from("reports").select("*").order("created_at", { ascending: false }).abortSignal(signal),
      ]);
      if (postErr) throw postErr;
      const mapped = (posts ?? []).map(rowToPost).filter(isOperationalPost);
      const [counts, comments] = await Promise.all([
        mediaCounts(mapped.map((post) => post.id)),
        commentCounts(mapped.map((post) => post.id)),
      ]);
      mapped.forEach((post) => {
        post.photoCount = counts[post.id] || 0;
        post.commentCount = comments[post.id] ?? post.commentCount ?? 0;
      });
      const revisions = await listOpenRevisions();
      return {
        version: 2,
        posts: mapped,
        reports: reportRes.error ? [] : (reportRes.data ?? []).map(mapReport),
        revisions,
        dbError: "",
        reportsError: reportRes.error ? `신고·수정 요청을 불러오지 못했습니다. ${reportRes.error.message}` : "",
        dbReady: true,
      };
    }
    if (!isMemberSession() || signal.aborted) return loadPostPreviews();
    const { data, error } = await supabase.from("public_posts").select("*").order("created_at", { ascending: false }).abortSignal(signal);
    if (error) throw error;
    const mapped = (data ?? []).map(rowToPost).filter(isOperationalPost);
    const [counts, comments] = await Promise.all([
      mediaCounts(mapped.map((post) => post.id)),
      commentCounts(mapped.map((post) => post.id)),
    ]);
    mapped.forEach((post) => {
      post.photoCount = counts[post.id] || 0;
      post.commentCount = comments[post.id] ?? post.commentCount ?? 0;
    });
    return {
      version: 2,
      posts: mapped,
      reports: [],
      revisions: [],
      dbError: "",
      reportsError: "",
      dbReady: true,
    };
  } catch (err) {
    const text = String(err?.message || err || "");
    if (signal.aborted || err?.name === "AbortError" || /abort/i.test(text)) {
      return { ...local, dbError: "", dbReady: true };
    }
    if (!isMemberSession() || /permission denied|public_posts/i.test(text)) return loadPostPreviews();
    return {
      ...local,
      dbError: `데이터베이스에 연결하지 못했습니다. ${text}`,
      reportsError: admin ? `신고·수정 요청을 불러오지 못했습니다. ${text}` : "",
      dbReady: false,
    };
  }
}

export async function loadPostPreviews() {
  const local = { version: 2, posts: [], reports: [], revisions: [], dbError: "", reportsError: "", dbReady: false };
  if (!isSupabaseConfigured()) return { ...local, dbError: supabaseConfigError() };
  const supabase = getSupabase();
  const { data, error } = await supabase.from("post_previews").select("*").order("created_at", { ascending: false });
  if (error) {
    const missing = /post_previews|schema cache|does not exist/i.test(error.message || "");
    return {
      ...local,
      dbError: missing
        ? "게시글 미리보기를 아직 열지 못했습니다. 제목만 보여주는 조회를 데이터베이스에 적용해야 합니다."
        : `데이터베이스에 연결하지 못했습니다. ${error.message}`,
      dbReady: false,
    };
  }
  const posts = (data ?? [])
    .map((row) =>
      rowToPost({
        id: row.id,
        title: row.title,
        experience_type: row.experience_type,
        career_field: row.career_field,
        experience_subtype: row.experience_subtype,
        created_at: row.created_at,
        short_tip: row.preview_line,
        tags: row.preview_display_tags ?? row.tags ?? row.preview_tags ?? [],
        ai_tags: row.preview_display_tags
          ? []
          : row.ai_consent === "동의"
            ? (row.preview_ai_tags ?? row.ai_tags ?? [])
            : [],
        ai_consent: row.ai_consent === "동의" || row.ai_consent === "미동의" ? row.ai_consent : undefined,
        consent: "동의",
        review_status: "승인",
      }),
    )
    .filter(isOperationalPost);
  return { ...local, posts, dbError: "", dbReady: true };
}

export async function submitExperience(form) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  if (!validNewConsentForm(form)) {
    throw new Error("개인정보 수집·이용 동의와 경험정보 공개 동의가 필요합니다.");
  }
  const { data, error } = await supabase.rpc("submit_experience_with_consent", {
    p_payload: {
      title: form.title,
      content: form.content,
      short_tip: form.shortTip ?? "",
      experience_type: form.experienceType,
      career_field: form.careerField,
      experience_subtype: form.experienceSubtype,
      campus_experience_kind: form.experienceType === "학교생활경험" ? form.experienceSubtype : "",
      related_courses: form.relatedCourses ?? [],
      preparation_period: form.preparationPeriod,
      preparation_process: form.preparationProcess ?? "",
      difficulties: form.difficulties ?? "",
      advice_to_juniors: form.adviceToJuniors ?? "",
      content_doc: form.contentDoc ?? null,
      preparation_doc: form.preparationDoc ?? null,
      difficulties_doc: form.difficultiesDoc ?? null,
      advice_doc: form.adviceDoc ?? null,
      job_detail: form.jobDetail ?? "",
      tags: form.tags ?? [],
      ai_summary: form.aiSummary ?? [],
      ai_consent: form.aiConsent ?? "미동의",
      author_profile_consent: form.authorConsent,
      author_profile_consent_version: AUTHOR_PROFILE_CONSENT_VERSION,
      author_name: authorPublicFields(form).authorName,
      visibility: authorPublicFields(form).visibility,
      consent: form.consent,
      privacy_consent: form.privacyConsent === true,
      privacy_consent_version: PRIVACY_CONSENT_VERSION,
      public_consent_version: PUBLIC_CONSENT_VERSION,
      ai_consent_version: AI_CONSENT_VERSION,
    },
  });
  if (error) throw new Error(error.message);
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok && payload?.error) throw new Error(payload.error);
  return payload;
}

export async function listMySubmissions() {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  const { data, error } = await supabase.rpc("list_my_submissions");
  if (error) throw new Error(error.message);
  const rows = typeof data === "string" ? JSON.parse(data) : data;
  if (!Array.isArray(rows)) return [];
  const [counts, comments] = await Promise.all([
    mediaCounts(rows.map((row) => row.id)),
    commentCounts(rows.map((row) => row.id)),
  ]);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    createdAt: r.created_at,
    reviewStatus: r.review_status,
    reviewReason: r.review_reason,
    consent: r.consent,
    experienceType: r.experience_type,
    updatedAt: r.updated_at,
    editVersion: r.edit_version,
    revisionStatus: r.revision_status || "",
    revisionReason: r.revision_reason || "",
    photoCount: counts[r.id] || 0,
    commentCount: comments[r.id] || 0,
  }));
}

export async function getMyPost(id) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  const { data, error } = await supabase.rpc("get_my_post", { p_id: id });
  if (error) throw new Error(error.message);
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) throw new Error("이 게시글을 볼 수 없습니다.");
  return payload;
}

export async function saveMyPost(id, form, version, revisionVersion = null) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  const { data, error } = await supabase.rpc("save_my_post_with_consent", {
    p_id: id,
    p_version: version,
    p_revision_version: revisionVersion ?? null,
    p_payload: {
      title: form.title,
      content: form.content,
      experience_type: form.experienceType,
      career_field: form.careerField,
      experience_subtype: form.experienceSubtype,
      campus_experience_kind: form.experienceType === "학교생활경험" ? form.experienceSubtype : "",
      preparation_period: form.preparationPeriod,
      preparation_process: form.preparationProcess ?? "",
      difficulties: form.difficulties ?? "",
      advice_to_juniors: form.adviceToJuniors ?? "",
      content_doc: form.contentDoc ?? null,
      preparation_doc: form.preparationDoc ?? null,
      difficulties_doc: form.difficultiesDoc ?? null,
      advice_doc: form.adviceDoc ?? null,
      job_detail: form.jobDetail ?? "",
      tags: form.tags ?? [],
      related_courses: form.relatedCourses ?? [],
      visibility: authorPublicFields(form).visibility,
      consent: form.consent,
      ai_consent: form.aiConsent,
      author_profile_consent: form.authorConsent,
      author_profile_consent_version: AUTHOR_PROFILE_CONSENT_VERSION,
      author_name: authorPublicFields(form).authorName,
      privacy_consent: form.privacyConsent === true,
      privacy_consent_version: PRIVACY_CONSENT_VERSION,
      public_consent_version: PUBLIC_CONSENT_VERSION,
      ai_consent_version: AI_CONSENT_VERSION,
    },
  });
  if (error) throw new Error(error.message);
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) {
    throw new Error(payload?.code === "conflict" ? "다른 수정이 먼저 저장되었습니다. 다시 열어 주세요." : "저장할 수 없습니다.");
  }
  return payload;
}

export async function commitRichPost(id, version, form, media, revisionVersion = null) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  const { data, error } = await supabase.rpc("commit_rich_post_with_consent", {
    p_id: id,
    p_version: version,
    p_payload: {
      title: form.title,
      content: form.content,
      experience_type: form.experienceType,
      career_field: form.careerField,
      experience_subtype: form.experienceSubtype,
      campus_experience_kind: form.experienceType === "학교생활경험" ? form.experienceSubtype : "",
      preparation_period: form.preparationPeriod,
      preparation_process: form.preparationProcess ?? "",
      difficulties: form.difficulties ?? "",
      advice_to_juniors: form.adviceToJuniors ?? "",
      content_doc: form.contentDoc ?? null,
      preparation_doc: form.preparationDoc ?? null,
      difficulties_doc: form.difficultiesDoc ?? null,
      advice_doc: form.adviceDoc ?? null,
      job_detail: form.jobDetail ?? "",
      tags: form.tags ?? [],
      related_courses: form.relatedCourses ?? [],
      visibility: authorPublicFields(form).visibility,
      consent: form.consent,
      ai_consent: form.aiConsent,
      author_profile_consent: form.authorConsent,
      author_profile_consent_version: AUTHOR_PROFILE_CONSENT_VERSION,
      author_name: authorPublicFields(form).authorName,
      revision_version: revisionVersion,
      privacy_consent: form.privacyConsent === true,
      privacy_consent_version: PRIVACY_CONSENT_VERSION,
      public_consent_version: PUBLIC_CONSENT_VERSION,
      ai_consent_version: AI_CONSENT_VERSION,
    },
    p_media: (media || []).map((item) => ({ id: item.id, caption: item.caption || "" })),
  });
  if (error) throw new Error(richSaveError(error));
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) {
    throw new Error(payload?.code === "conflict" ? "다른 수정이 먼저 저장되었습니다. 다시 열어 주세요." : "문서나 사진 연결을 확인하지 못했습니다. 기존 공개 내용은 유지됩니다.");
  }
  return payload;
}

export async function savePostDocuments(id, version, form) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  const { data, error } = await supabase.rpc("save_post_documents", {
    p_id: id,
    p_version: version,
    p_content_doc: form.contentDoc ?? null,
    p_preparation_doc: form.preparationDoc ?? null,
    p_difficulties_doc: form.difficultiesDoc ?? null,
    p_advice_doc: form.adviceDoc ?? null,
  });
  if (error) throw new Error(richSaveError(error));
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) throw new Error(payload?.code === "conflict" ? "다른 수정이 먼저 저장되었습니다. 다시 열어 주세요." : "서식 문서를 저장하지 못했습니다. 작성 내용은 이 화면에 남아 있습니다.");
  return payload;
}

export async function listOpenRevisions() {
  const supabase = getSupabase();
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("list_open_revisions");
  if (error) return [];
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  return payload?.ok ? payload.revisions || [] : [];
}

export async function decidePostRevision(id, status, reason, version) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  const { data, error } = await supabase.rpc("decide_post_revision", {
    p_revision_id: id,
    p_status: status,
    p_reason: reason || "",
    p_version: version,
  });
  if (error) throw new Error(error.message);
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) {
    if (payload?.code === "conflict") {
      const conflict = new Error("다른 수정이 먼저 저장되었습니다. 다시 열어 주세요.");
      conflict.code = "conflict";
      throw conflict;
    }
    throw new Error(payload?.code === "reason" ? "사유를 입력해 주세요." : "검토를 저장하지 못했습니다.");
  }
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

function sameText(left, right) {
  return String(left ?? "") === String(right ?? "");
}

function conflictError() {
  const error = new Error("다른 수정이 먼저 저장되었습니다. 다시 열어 주세요.");
  error.code = "conflict";
  return error;
}

export async function updateReview(post, patch) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  const admin = await requireAdminAccess();
  if (!admin) throw new Error("관리자만 게시물을 검토할 수 있습니다.");
  if (!isUuid(post.id)) throw new Error("이 게시물은 데이터베이스에서 검토할 수 없습니다.");
  const screenVersion = Number(post.editVersion);
  if (!Number.isInteger(screenVersion)) throw new Error("버전 정보를 불러오지 못했습니다. 다시 열어 주세요.");
  const current = await supabase.from("posts").select("edit_version, review_status").eq("id", post.id).maybeSingle();
  if (current.error) throw new Error(current.error.message);
  if (!current.data) throw new Error("게시글을 찾지 못했습니다.");
  const latest = Number(current.data.edit_version);
  if (!Number.isInteger(latest)) throw new Error("버전 정보를 불러오지 못했습니다. 다시 열어 주세요.");
  if (latest !== screenVersion) throw conflictError();
  const changes = {
    review_status: patch.reviewStatus,
    review_reason: patch.reviewReason ?? "",
    reviewed_at: today(),
  };
  if (!sameText(patch.title, post.title)) changes.title = patch.title;
  if (patch.experienceType && !sameText(patch.experienceType, post.experienceType)) changes.experience_type = patch.experienceType;
  if (patch.careerField && !sameText(patch.careerField, post.careerField)) changes.career_field = patch.careerField;
  if (patch.experienceSubtype && !sameText(patch.experienceSubtype, post.experienceSubtype)) {
    changes.experience_subtype = patch.experienceSubtype;
    changes.campus_experience_kind = patch.experienceType === "학교생활경험" ? patch.experienceSubtype : "";
  }
  if (!sameText(patch.content, post.content)) changes.content = patch.content;
  if (!sameText(patch.preparationProcess, post.preparationProcess)) changes.preparation_process = patch.preparationProcess ?? "";
  if (!sameText(patch.difficulties, post.difficulties)) changes.difficulties = patch.difficulties ?? "";
  if (!sameText(patch.adviceToJuniors, post.adviceToJuniors)) changes.advice_to_juniors = patch.adviceToJuniors ?? "";
  if (patch.contentDoc) changes.content_doc = patch.contentDoc;
  if (patch.preparationDoc) changes.preparation_doc = patch.preparationDoc;
  if (patch.difficultiesDoc) changes.difficulties_doc = patch.difficultiesDoc;
  if (patch.adviceDoc) changes.advice_doc = patch.adviceDoc;
  const updated = await supabase
    .from("posts")
    .update(changes)
    .eq("id", post.id)
    .eq("edit_version", latest)
    .select("id, review_status, edit_version");
  if (updated.error) throw new Error(updated.error.message);
  if (!updated.data?.length) {
    const again = await supabase.from("posts").select("edit_version, review_status, review_reason").eq("id", post.id).maybeSingle();
    if (again.error) throw new Error(again.error.message);
    if (Number(again.data?.edit_version) !== latest) throw conflictError();
    if (!(again.data?.review_status === patch.reviewStatus && sameText(again.data?.review_reason, patch.reviewReason ?? ""))) {
      throw new Error("검토 상태를 저장하지 못했습니다. 다시 열어 주세요.");
    }
  }
  await supabase.from("review_history").insert({
    post_id: post.id,
    status: patch.reviewStatus,
    reason: patch.reviewReason ?? "",
  });
}

export async function addRemoteReport({ postId, commentId = null, type, body }) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  if (!isUuid(postId)) throw new Error("이 게시물에는 신고를 저장할 수 없습니다.");
  if (commentId && !isUuid(commentId)) throw new Error("이 댓글에는 신고를 저장할 수 없습니다.");
  const row = {
    post_id: postId,
    type,
    body,
    status: "미처리",
  };
  if (commentId) row.comment_id = commentId;
  const { error } = await supabase.from("reports").insert(row);
  if (error) throw new Error(error.message);
}

export async function updateReportStatus(reportId, status) {
  const supabase = getSupabase();
  if (!supabase) throw new Error(supabaseConfigError());
  const admin = await requireAdminAccess();
  if (!admin) throw new Error("관리자만 신고를 처리할 수 있습니다.");
  if (!isUuid(reportId)) throw new Error("이 요청은 데이터베이스에서 처리할 수 없습니다.");
  const { data, error } = await supabase.from("reports").update({ status }).eq("id", reportId).select("id, status").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("신고를 업데이트하지 못했습니다. 권한을 확인해 주세요.");
  return data;
}

