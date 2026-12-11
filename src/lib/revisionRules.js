const EDITABLE = ["title", "content", "experienceType", "careerField", "consent", "visibility"];

export function canSubmitRole(role) {
  return role === "admin" || role === "student" || role === "guest";
}

export function authorCanEdit(status) {
  return ["검토대기", "수정 요청", "반려", "승인", "비공개"].includes(status);
}

export function savePlan({ owner, status, consent, previousConsent, aiConsent }) {
  if (!owner) return { ok: false, code: "forbidden" };
  if (!authorCanEdit(status)) return { ok: false, code: "forbidden" };
  if (status === "승인") {
    return {
      ok: true,
      mode: "revision",
      unpublish: previousConsent === "동의" && consent === "미동의",
      nextStatus: previousConsent === "동의" && consent === "미동의" ? "비공개" : "승인",
      clearAi: aiConsent === "미동의",
      touchesPublishedBody: false,
      authorCanApprove: false,
    };
  }
  return { ok: true, mode: "inplace", nextStatus: "검토대기", clearAi: true, touchesPublishedBody: false, authorCanApprove: false };
}

export function versionsConflict({ postVersion, expectedPostVersion, revisionVersion, expectedRevisionVersion }) {
  if (postVersion !== expectedPostVersion) return true;
  if ((revisionVersion ?? null) !== (expectedRevisionVersion ?? null)) return true;
  return false;
}

export function decideRevision({ admin, revisionStatus, decision, reason, consent, revisionVersion, expectedVersion }) {
  if (!admin) return { ok: false, code: "forbidden" };
  if (revisionStatus !== "검토대기" || revisionVersion !== expectedVersion) return { ok: false, code: "conflict" };
  if ((decision === "수정 요청" || decision === "반려") && !String(reason || "").trim()) return { ok: false, code: "reason" };
  if (decision === "승인" && consent !== "동의") return { ok: false, code: "consent" };
  if (!["승인", "수정 요청", "반려"].includes(decision)) return { ok: false, code: "invalid" };
  return {
    ok: true,
    replacePublished: decision === "승인",
    keepPublished: decision !== "승인",
  };
}

export function changedFields(published, draft) {
  return EDITABLE.filter((key) => String(published?.[key] ?? "") !== String(draft?.[key] ?? ""));
}

export function clientCannotSet(payload) {
  return ["reviewStatus", "review_status", "submittedBy", "submitted_by", "reviewReason", "review_reason"].every(
    (key) => payload[key] === undefined
  );
}
