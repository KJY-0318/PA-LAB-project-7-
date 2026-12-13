const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isPublicPost(post) {
  return post?.consent === "동의" && post?.reviewStatus === "승인";
}

export function createViewRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  if (!globalThis.crypto?.getRandomValues) throw new Error("조회 요청 식별자를 만들 수 없습니다.");

  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function beginPageViewAttempt(post, previousPostId, makeRequestId = createViewRequestId) {
  if (!isPublicPost(post) || !UUID_RE.test(String(post.id || "")) || post.id === previousPostId) return null;
  return { postId: post.id, requestId: makeRequestId() };
}
