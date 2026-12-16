import {
  ALL_SUBTYPES,
  CAMPUS_SUBTYPES,
  CAREER_FIELDS,
  CAREER_TO_PASS_SUBTYPE,
  PASS_SUBTYPES,
  REVIEW_STATUSES,
} from "../data/constants";
import { searchableAiTags } from "./search.js";
const TEST_TITLE_PREFIXES = ["연결 테스트 글", "웹 등록 연결 테스트", "미동의 승인차단 테스트"];

export function isPublicPost(post) {
  return post?.consent === "동의" && post?.reviewStatus === "승인";
}

export function isOperationalPost(post) {
  if (!post) return false;
  if (post.isVirtual || post.dataSource === "seed") return false;
  if (String(post.title || "").startsWith("[가상]")) return false;
  if (String(post.submitterCode || "").startsWith("GC-SEED")) return false;
  return !TEST_TITLE_PREFIXES.some((t) => String(post.title || "").startsWith(t));
}

export function subtypesFor(type) {
  if (type === "학교생활경험") return CAMPUS_SUBTYPES;
  if (type === "합격수기") return PASS_SUBTYPES;
  return ALL_SUBTYPES;
}

export function deriveSubtype(post) {
  if (post.experienceSubtype) {
    const list = subtypesFor(post.experienceType);
    if (list.includes(post.experienceSubtype)) return post.experienceSubtype;
  }
  if (post.experienceType === "학교생활경험") {
    const kind = post.campusExperienceKind;
    if (CAMPUS_SUBTYPES.includes(kind)) return kind;
    const tags = post.tags ?? [];
    if (tags.includes("공모전")) return "공모전";
    if (tags.includes("인턴십")) return "인턴십";
    if (tags.includes("현장실습")) return "현장실습";
    if (tags.includes("교환학생")) return "교환학생";
    if (tags.some((t) => t.includes("동아리") || t.includes("학회"))) return "동아리 및 학회";
    if (tags.some((t) => t.includes("비교과") || t.includes("멘토링"))) return "교내 프로그램";
    if (tags.includes("자격증")) return "교내 프로그램";
    return "기타";
  }
  const tags = post.tags ?? [];
  if (tags.includes("자격증") && post.careerField === "기타") return "자격증 취득";
  return CAREER_TO_PASS_SUBTYPE[post.careerField] ?? "기타";
}

export function normalizePost(raw) {
  if (!raw || typeof raw !== "object") return null;
  const experienceType = raw.experienceType === "학교생활경험" ? "학교생활경험" : "합격수기";
  const post = {
    id: String(raw.id ?? ""),
    title: raw.title || "제목 없음",
    experienceType,
    careerField: CAREER_FIELDS.includes(raw.careerField) ? raw.careerField : "기타",
    relatedCourses: Array.isArray(raw.relatedCourses) ? raw.relatedCourses.filter((x) => typeof x === "string") : [],
    experienceSubtype: "",
    campusExperienceKind: typeof raw.campusExperienceKind === "string" ? raw.campusExperienceKind : "",
    preparationPeriod: raw.preparationPeriod || "해당 없음",
    shortTip: raw.shortTip || "",
    content: raw.content || "",
    authorName: raw.authorName || "익명",
    ownerEmail: raw.ownerEmail || "",
    visibility: ["실명 공개", "진로 분야 중심 공개", "완전 익명"].includes(raw.visibility)
      ? raw.visibility
      : "완전 익명",
    consent: raw.consent === "동의" ? "동의" : "미동의",
    reviewStatus: REVIEW_STATUSES.includes(raw.reviewStatus) ? raw.reviewStatus : "검토대기",
    reviewReason: raw.reviewReason || "",
    aiSummary: Array.isArray(raw.aiSummary) ? raw.aiSummary.filter((x) => typeof x === "string") : [],
    aiTags: Array.isArray(raw.aiTags) ? raw.aiTags.filter((x) => typeof x === "string") : [],
    aiStatus: raw.aiStatus || "none",
    aiGeneratedAt: raw.aiGeneratedAt || "",
    aiContentHash: raw.aiContentHash || "",
    aiConsent: raw.aiConsent == null || raw.aiConsent === "" ? undefined : raw.aiConsent === "동의" ? "동의" : "미동의",
    authorProfileConsent: raw.authorProfileConsent === "동의" || raw.authorProfileConsent === "미동의" ? raw.authorProfileConsent : undefined,
    authorProfileConsentAt: raw.authorProfileConsentAt || undefined,
    summarySource: raw.summarySource || "seed-example",
    tags: Array.isArray(raw.tags) ? raw.tags.filter((x) => typeof x === "string") : [],
    createdAt: raw.createdAt || "2026-01-01",
    updatedAt: raw.updatedAt || raw.createdAt || "2026-01-01",
    reviewedAt: raw.reviewedAt || "",
    reviewHistory: Array.isArray(raw.reviewHistory) ? raw.reviewHistory : [],
    jobDetail: raw.jobDetail || "",
    preparationProcess: raw.preparationProcess || "",
    difficulties: raw.difficulties || "",
    adviceToJuniors: raw.adviceToJuniors || "",
    contentDoc: raw.contentDoc ?? null,
    preparationDoc: raw.preparationDoc ?? null,
    difficultiesDoc: raw.difficultiesDoc ?? null,
    adviceDoc: raw.adviceDoc ?? null,
    submitterCode: raw.submitterCode || `GC-${String(raw.id ?? "").toUpperCase()}`,
    lookupTokenHash: raw.lookupTokenHash || "",
    editVersion: Number.isInteger(Number(raw.editVersion)) ? Number(raw.editVersion) : 1,
    viewCount: Number.isFinite(raw.viewCount) ? Math.max(0, raw.viewCount) : 0,
    likeCount: Number.isFinite(raw.likeCount) ? Math.max(0, raw.likeCount) : 0,
    commentCount: Number.isFinite(Number(raw.commentCount)) ? Math.max(0, Number(raw.commentCount)) : 0,
    isVirtual: raw.isVirtual === true || raw.dataSource === "seed" || raw.data_source === "seed",
    dataSource: raw.dataSource || raw.data_source || (raw.disclaimer ? "seed" : "user"),
  };
  if (!post.id) return null;
  post.experienceSubtype = deriveSubtype({ ...post, experienceSubtype: raw.experienceSubtype });
  if (post.dataSource === "seed") post.isVirtual = true;
  return post;
}

export function buildSummary(form) {
  const lines = [];
  if (form.experienceType) lines.push(`${form.experienceType} · ${form.experienceSubtype || form.careerField} 경험을 정리함.`);
  if (form.preparationProcess) lines.push("준비 과정을 단계적으로 기록함.");
  if (form.adviceToJuniors) lines.push("후배에게 전하는 조언을 포함함.");
  while (lines.length < 3) lines.push("제출 내용을 바탕으로 한 규칙 기반 요약입니다.");
  return lines.slice(0, 3);
}

export function postExcerpt(post) {
  const summary = Array.isArray(post?.aiSummary) ? post.aiSummary.find((s) => String(s).trim()) : "";
  if (summary) {
    const text = String(summary).trim();
    if (text.startsWith("{")) {
      try {
        const item = JSON.parse(text);
        const headline = String(item?.headline || "").replace(/\s+/g, " ").trim();
        const detail = String(item?.detail || "").replace(/\s+/g, " ").trim();
        if (headline && detail) return detail.startsWith(headline) ? detail : `${headline} ${detail}`;
        if (detail || headline) return detail || headline;
      } catch {
        /* 기존 문장 요약을 그대로 사용 */
      }
    }
    return text;
  }
  const content = String(post?.content || "").replace(/\s+/g, " ").trim();
  return content.slice(0, 120);
}

function recommendationTags(post) {
  return [...searchableAiTags(post), ...(Array.isArray(post?.tags) ? post.tags : [])]
    .filter((tag) => typeof tag === "string" && tag.trim())
    .map((tag) => tag.toLowerCase());
}

export function relatedPosts(current, posts, limit = 3) {
  if (!current) return [];
  const mine = new Set(recommendationTags(current));
  return posts
    .filter((p) => p.id !== current.id && isPublicPost(p))
    .map((p) => {
      const shared = recommendationTags(p).filter((tag) => mine.has(tag)).length;
      const career = p.careerField && p.careerField === current.careerField ? 2 : 0;
      const type = p.experienceType && p.experienceType === current.experienceType ? 1 : 0;
      return { post: p, score: shared * 2 + career + type, shared };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (a.post.createdAt < b.post.createdAt ? 1 : -1))
    .slice(0, limit)
    .map((x) => x.post);
}
