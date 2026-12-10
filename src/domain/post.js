import {
  CAMPUS_SUBTYPES,
  CAREER_FIELDS,
  CAREER_TO_PASS_SUBTYPE,
  PASS_SUBTYPES,
  REVIEW_STATUSES,
} from "../data/constants";
import { VIRTUAL_DISCLAIMER } from "../data/seed";

export function isPublicPost(post) {
  return post?.consent === "동의" && post?.reviewStatus === "승인";
}

export function subtypesFor(type) {
  return type === "학교생활경험" ? CAMPUS_SUBTYPES : PASS_SUBTYPES;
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
    submitterCode: raw.submitterCode || `GC-${String(raw.id ?? "").toUpperCase()}`,
    lookupTokenHash: raw.lookupTokenHash || "",
    viewCount: Number.isFinite(raw.viewCount) ? Math.max(0, raw.viewCount) : 0,
    isVirtual: raw.isVirtual === true || raw.dataSource === "seed" || raw.data_source === "seed",
    dataSource: raw.dataSource || raw.data_source || (raw.disclaimer ? "seed" : "user"),
  };
  if (!post.id) return null;
  post.experienceSubtype = deriveSubtype({ ...post, experienceSubtype: raw.experienceSubtype });
  if (post.dataSource === "seed") post.isVirtual = true;
  return post;
}

export function withDisclaimer(content) {
  if (content.includes("[가상데이터]")) return content;
  return `${content}\n\n${VIRTUAL_DISCLAIMER}`;
}

export function buildSummary(form) {
  const lines = [];
  if (form.experienceType) lines.push(`${form.experienceType} · ${form.experienceSubtype || form.careerField} 경험을 정리함.`);
  if (form.shortTip) lines.push(`핵심 팁: ${form.shortTip.slice(0, 40)}`);
  if (form.preparationProcess) lines.push("준비 과정을 단계적으로 기록함.");
  if (form.adviceToJuniors) lines.push("후배에게 전하는 조언을 포함함.");
  while (lines.length < 3) lines.push("제출 내용을 바탕으로 한 규칙 기반 요약입니다.");
  return lines.slice(0, 3);
}
