import { normalizePost } from "../domain/post";

export function rowToPost(row) {
  if (!row) return null;
  return normalizePost({
    id: row.id,
    title: row.title,
    experienceType: row.experience_type,
    careerField: row.career_field,
    relatedCourses: row.related_courses,
    experienceSubtype: row.experience_subtype,
    campusExperienceKind: row.campus_experience_kind,
    preparationPeriod: row.preparation_period,
    shortTip: row.short_tip,
    content: row.content,
    authorName: row.author_name,
    ownerEmail: row.owner_email,
    visibility: row.visibility,
    consent: row.consent,
    reviewStatus: row.review_status,
    reviewReason: row.review_reason,
    aiSummary: row.ai_summary,
    aiTags: row.ai_tags,
    aiStatus: row.ai_status,
    aiGeneratedAt: row.ai_generated_at,
    aiContentHash: row.ai_content_hash,
    aiConsent: row.ai_consent,
    aiConsentVersion: row.ai_consent_version || "",
    authorProfileConsent: row.author_profile_consent,
    authorProfileConsentAt: row.author_profile_consent_at,
    summarySource: row.summary_source,
    tags: row.tags,
    createdAt: String(row.created_at || "").slice(0, 10),
    updatedAt: String(row.updated_at || "").slice(0, 10),
    reviewedAt: String(row.reviewed_at || "").slice(0, 10),
    jobDetail: row.job_detail,
    preparationProcess: row.preparation_process,
    difficulties: row.difficulties,
    adviceToJuniors: row.advice_to_juniors,
    contentDoc: row.content_doc ?? null,
    preparationDoc: row.preparation_doc ?? null,
    difficultiesDoc: row.difficulties_doc ?? null,
    adviceDoc: row.advice_doc ?? null,
    submitterCode: row.submitter_code,
    editVersion: row.edit_version,
    viewCount: row.view_count,
    likeCount: row.like_count,
    commentCount: row.comment_count,
    isVirtual: row.is_virtual,
    dataSource: row.data_source,
  });
}

export function isUuid(id) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(id || ""));
}

export function mergeById(primary, extra) {
  const ids = new Set(primary.map((p) => p.id));
  const titles = new Set(primary.map((p) => p.title));
  const more = extra.filter((p) => p && !ids.has(p.id) && !titles.has(p.title));
  return [...primary, ...more];
}
