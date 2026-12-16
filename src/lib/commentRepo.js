import { getSupabase, isSupabaseConfigured, supabaseConfigError } from "./supabaseClient";

function parse(data) {
  const payload = typeof data === "string" ? JSON.parse(data) : data;
  if (!payload?.ok) throw new Error(payload?.error || "댓글 요청을 처리하지 못했습니다.");
  return payload;
}

async function rpc(name, args) {
  if (!isSupabaseConfigured()) throw new Error(supabaseConfigError());
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return parse(data);
}

export function mapComment(row) {
  if (!row) return null;
  return {
    id: row.id,
    postId: row.post_id,
    parentId: row.parent_id || null,
    deleted: Boolean(row.deleted),
    isPrivate: Boolean(row.is_private),
    redacted: Boolean(row.redacted),
    body: row.body || "",
    authorLabel: row.author_label || "",
    isPostAuthor: Boolean(row.is_post_author),
    createdAt: row.created_at || "",
    updatedAt: row.updated_at || "",
    canEdit: Boolean(row.can_edit),
    canReply: Boolean(row.can_reply),
  };
}

export async function listPostComments(postId) {
  const payload = await rpc("list_post_comments", { p_post_id: postId });
  return {
    comments: (payload.comments || []).map(mapComment).filter(Boolean),
    commentCount: Number(payload.comment_count) || 0,
  };
}

export async function createPostComment({ postId, parentId = null, body, isPrivate = false }) {
  const payload = await rpc("create_post_comment", {
    p_post_id: postId,
    p_parent_id: parentId,
    p_body: body,
    p_is_private: Boolean(isPrivate),
  });
  return {
    comment: mapComment(payload.comment),
    commentCount: Number(payload.comment_count) || 0,
  };
}

export async function updatePostComment(id, body) {
  const payload = await rpc("update_post_comment", { p_id: id, p_body: body });
  return { comment: mapComment(payload.comment) };
}

export async function deletePostComment(id) {
  const payload = await rpc("delete_post_comment", { p_id: id });
  return { commentCount: Number(payload.comment_count) || 0 };
}

export async function commentCounts(ids) {
  if (!ids?.length || !isSupabaseConfigured()) return {};
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc("comment_counts", { p_ids: ids });
  if (error) return {};
  const rows = typeof data === "string" ? JSON.parse(data) : data;
  const counts = {};
  for (const row of rows || []) counts[row.post_id] = Number(row.comment_count) || 0;
  return counts;
}

export async function listMyComments() {
  const payload = await rpc("list_my_comments", { p_limit: 50 });
  return payload.comments || [];
}

export async function listCommentsOnMyPosts() {
  const payload = await rpc("list_comments_on_my_posts", { p_limit: 50 });
  return payload.comments || [];
}

export async function listAdminComments() {
  const payload = await rpc("list_admin_comments", { p_limit: 80 });
  return payload.comments || [];
}

export async function adminDeleteComment(id) {
  return rpc("admin_delete_comment", { p_id: id });
}
