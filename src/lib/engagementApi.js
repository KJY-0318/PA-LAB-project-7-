import { isUuid } from "./postMapper";
import { getSupabase, isSupabaseConfigured } from "./supabaseClient";

function parseRpc(data) {
  return typeof data === "string" ? JSON.parse(data) : data;
}

export async function recordPublicViewRemote(postId, viewerKey, requestId) {
  if (!isSupabaseConfigured() || !isUuid(postId)) {
    throw new Error("조회수를 저장할 수 없습니다.");
  }
  if (!isUuid(requestId)) throw new Error("조회 요청 정보가 올바르지 않습니다.");
  const { data, error } = await getSupabase().rpc("record_public_view", {
    p_post_id: postId,
    p_viewer_key: viewerKey,
    p_request_id: requestId,
  });
  if (error) throw new Error(error.message);
  const payload = parseRpc(data);
  if (!payload?.ok) throw new Error(payload?.error || "조회수 저장에 실패했습니다.");
  return payload;
}

export async function listPublicLikesRemote(userKey) {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await getSupabase().rpc("list_public_likes", { p_user_key: userKey });
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data : [];
}

export async function togglePublicLikeRemote(postId, userKey) {
  if (!isSupabaseConfigured() || !isUuid(postId)) {
    throw new Error("좋아요를 저장할 수 없습니다.");
  }
  const { data, error } = await getSupabase().rpc("toggle_public_like", {
    p_post_id: postId,
    p_user_key: userKey,
  });
  if (error) throw new Error(error.message);
  const payload = parseRpc(data);
  if (!payload?.ok) throw new Error(payload?.error || "좋아요 저장에 실패했습니다.");
  return payload;
}
