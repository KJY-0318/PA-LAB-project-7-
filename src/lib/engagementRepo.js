import { KEYS } from "../data/constants";
import { nowIso, uid } from "./format";
import { readJson, writeJson } from "./storage";

const DAY_MS = 24 * 60 * 60 * 1000;
const listeners = new Set();

function empty() {
  return { views: [], likes: [], bookmarks: [] };
}

/** Browser-local anonymous id. Supabase: map to auth.uid() when school login exists. */
export function getViewerId() {
  let id = localStorage.getItem(KEYS.viewer);
  if (!id) {
    id = `anon:${crypto.randomUUID?.() || uid("v")}`;
    localStorage.setItem(KEYS.viewer, id);
  }
  return id;
}

export function loadEngagement() {
  const data = readJson(KEYS.engagement, empty());
  return {
    views: Array.isArray(data.views) ? data.views : [],
    likes: Array.isArray(data.likes) ? data.likes : [],
    bookmarks: Array.isArray(data.bookmarks) ? data.bookmarks : [],
  };
}

function save(next) {
  writeJson(KEYS.engagement, next);
  listeners.forEach((fn) => fn());
}

export function subscribeEngagement(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function likeCount(postId, data = loadEngagement()) {
  return data.likes.filter((x) => x.postId === postId).length;
}

export function bookmarkCount(postId, data = loadEngagement()) {
  return data.bookmarks.filter((x) => x.postId === postId).length;
}

export function viewCountFromLog(postId, data = loadEngagement()) {
  return data.views.filter((x) => x.postId === postId).length;
}

export function hasLiked(userId, postId, data = loadEngagement()) {
  return data.likes.some((x) => x.userId === userId && x.postId === postId);
}

export function hasBookmarked(userId, postId, data = loadEngagement()) {
  return data.bookmarks.some((x) => x.userId === userId && x.postId === postId);
}

export function userLikes(userId, data = loadEngagement()) {
  return data.likes.filter((x) => x.userId === userId);
}

export function userBookmarks(userId, data = loadEngagement()) {
  return data.bookmarks.filter((x) => x.userId === userId);
}

/**
 * Public student view only. Admin review / non-public posts are ignored.
 * Same viewer + post within 24h counts once.
 * Supabase: insert into post_views with unique (viewer_id, post_id, day) then increment view_count via RPC.
 */
export function recordPublicView({ postId, viewerId, isPublic, isAdminReview }) {
  if (!isPublic || isAdminReview || !postId || !viewerId) {
    return { counted: false, views: loadEngagement().views.filter((v) => v.postId === postId).length };
  }
  const data = loadEngagement();
  const now = Date.now();
  const dup = data.views.find(
    (v) => v.viewerId === viewerId && v.postId === postId && now - new Date(v.viewedAt).getTime() < DAY_MS
  );
  if (dup) return { counted: false, views: data.views.filter((v) => v.postId === postId).length };
  data.views.push({ id: uid("view"), viewerId, postId, viewedAt: nowIso() });
  save(data);
  return { counted: true, views: data.views.filter((v) => v.postId === postId).length };
}

export function toggleLike(userId, postId) {
  if (!userId || !postId) return { ok: false, liked: false, count: 0 };
  const data = loadEngagement();
  const idx = data.likes.findIndex((x) => x.userId === userId && x.postId === postId);
  if (idx >= 0) data.likes.splice(idx, 1);
  else data.likes.push({ id: uid("like"), userId, postId, createdAt: nowIso() });
  save(data);
  return { ok: true, liked: idx < 0, count: likeCount(postId, data) };
}

export function toggleBookmark(userId, postId) {
  if (!userId || !postId) return { ok: false, saved: false };
  const data = loadEngagement();
  const idx = data.bookmarks.findIndex((x) => x.userId === userId && x.postId === postId);
  if (idx >= 0) data.bookmarks.splice(idx, 1);
  else data.bookmarks.push({ id: uid("bm"), userId, postId, createdAt: nowIso() });
  save(data);
  return { ok: true, saved: idx < 0 };
}
