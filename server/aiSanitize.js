const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?:\+82[-.\s]?)?0?1[0-9][-.\s]?\d{3,4}[-.\s]?\d{4}/g;
const STUDENT_ID_RE = /(?<!\d)(?:20\d{8}|\d{9,10})(?!\d)/g;

export function stripPersonalInfo(text) {
  return String(text || "")
    .replace(EMAIL_RE, "[이메일]")
    .replace(PHONE_RE, "[연락처]")
    .replace(STUDENT_ID_RE, "[식별번호]")
    .slice(0, 6000);
}

export function contentHashParts(post) {
  return [
    post.title || "",
    post.content || "",
    post.shortTip || post.short_tip || "",
    post.preparationProcess || post.preparation_process || "",
    post.difficulties || "",
    post.adviceToJuniors || post.advice_to_juniors || "",
    post.experienceType || post.experience_type || "",
  ].join("\n---\n");
}
