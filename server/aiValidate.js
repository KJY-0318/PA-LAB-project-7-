const TAG_MAX = 20;
const TAG_LIMIT = 5;
const GENERIC_TAGS = new Set(["시험", "준비", "공부", "후기", "경험", "합격", "학교생활", "기타", "준비기간", "준비 기간", "공부방법", "공부 방법"]);
const TAG_ALIASES = {
  공무원시험: "공무원",
  국가직: "공무원",
  지방직: "공무원",
  ncs: "NCS",
  Ncs: "NCS",
  자격증취득: "자격증",
  "현장 실습": "현장실습",
  인턴: "인턴십",
  교환: "교환학생",
};

export function normalizeTag(tag) {
  let t = String(tag || "")
    .replace(/^#+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return "";
  t = TAG_ALIASES[t] || t;
  if (GENERIC_TAGS.has(t)) return "";
  return t.slice(0, TAG_MAX);
}

export function uniqueTags(tags) {
  const seen = new Set();
  const out = [];
  for (const raw of tags || []) {
    const t = normalizeTag(raw);
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out.slice(0, TAG_LIMIT);
}

export function validateAiPayload(raw) {
  let data = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error("AI 응답이 JSON이 아닙니다.");
    }
  }
  if (!data || typeof data !== "object") throw new Error("AI 응답 형식이 올바르지 않습니다.");
  const summary = Array.isArray(data.summary) ? data.summary.map((s) => String(s || "").trim()).filter(Boolean) : [];
  if (summary.length !== 3) throw new Error("요약은 정확히 3문장이어야 합니다.");
  const tags = uniqueTags(data.tags);
  return { summary: summary.map((s) => s.slice(0, 180)), tags };
}
