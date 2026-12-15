import { VISIBILITY_OPTIONS } from "../data/constants";

export function displayAuthor(post) {
  if (post.visibility === "실명 공개") return post.authorName;
  if (post.visibility === "진로 분야 중심 공개") return `${post.careerField} 분야 선배`;
  return "익명";
}

/** Public pages. Missing consent is not treated as agreement. */
export function publicDisplayAuthor(post) {
  if (post?.authorProfileConsent !== "동의") return "익명";
  return displayAuthor(post);
}

export function visibilityLabel(value) {
  return VISIBILITY_OPTIONS.find((o) => o.value === value)?.label ?? value ?? "미입력";
}

export function formatDate(value) {
  if (!value) return "-";
  const d = String(value).slice(0, 10);
  const [y, m, day] = d.split("-");
  if (!y || !m || !day) return value;
  return `${y}.${m}.${day}`;
}

export function formatDateTime(value) {
  if (!value) return "-";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return formatDate(value);
  const pad = (n) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}.${pad(dt.getMonth() + 1)}.${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function nowIso() {
  return new Date().toISOString();
}

export function uid(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}
