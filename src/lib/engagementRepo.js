import { KEYS } from "../data/constants";
import { nowIso, uid } from "./format";
import { readJson, writeJson } from "./storage";

const listeners = new Set();

function empty() {
  return { likes: [], bookmarks: [] };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Browser-local anonymous id. New keys are UUID v4; existing keys are kept so likes stay attached. */
export function getViewerId() {
  let id = localStorage.getItem(KEYS.viewer);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(KEYS.viewer, id);
  }
  if (!UUID_RE.test(id) && !/^[A-Za-z0-9:_-]{8,80}$/.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(KEYS.viewer, id);
  }
  return id.slice(0, 80);
}

export function loadEngagement() {
  const data = readJson(KEYS.engagement, empty());
  return {
    likes: Array.isArray(data.likes) ? data.likes : [],
    bookmarks: Array.isArray(data.bookmarks) ? data.bookmarks : [],
  };
}

function save(next) {
  writeJson(KEYS.engagement, { likes: next.likes ?? [], bookmarks: next.bookmarks ?? [] });
  listeners.forEach((fn) => fn());
}

export function subscribeEngagement(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function hasLiked(userId, postId, data = loadEngagement()) {
  return data.likes.some((x) => x.userId === userId && x.postId === postId);
}

export function hasBookmarked(userId, postId, data = loadEngagement()) {
  return data.bookmarks.some((x) => x.userId === userId && x.postId === postId);
}

export function userBookmarks(userId, data = loadEngagement()) {
  return data.bookmarks.filter((x) => x.userId === userId);
}

export function setLocalLiked(userId, postId, liked) {
  const data = loadEngagement();
  const idx = data.likes.findIndex((x) => x.userId === userId && x.postId === postId);
  if (liked && idx < 0) data.likes.push({ userId, postId, createdAt: nowIso() });
  if (!liked && idx >= 0) data.likes.splice(idx, 1);
  save(data);
}

export function replaceLocalLikes(userId, postIds) {
  const data = loadEngagement();
  const others = data.likes.filter((x) => x.userId !== userId);
  const mine = (postIds ?? []).map((postId) => ({ userId, postId, createdAt: nowIso() }));
  save({ ...data, likes: [...others, ...mine] });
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
