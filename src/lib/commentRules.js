export const COMMENT_MAX = 1000;

export function normalizeCommentBody(value) {
  return String(value ?? "").trim();
}

export function commentBodyError(value) {
  const body = normalizeCommentBody(value);
  if (!body) return "댓글 내용을 입력해 주세요.";
  if (body.length > COMMENT_MAX) return `댓글은 ${COMMENT_MAX}자까지 작성할 수 있습니다.`;
  return "";
}
