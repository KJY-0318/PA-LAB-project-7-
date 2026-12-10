import { KEYS } from "../data/constants";
import { SEED_POSTS } from "../data/seed";
import { normalizePost, withDisclaimer } from "../domain/post";
import { readJson, writeJson } from "./storage";
import { viewCountFromLog } from "./engagementRepo";

const listeners = new Set();

function seedStore() {
  return {
    version: 1,
    posts: SEED_POSTS.map((p) => normalizePost({ ...p, content: withDisclaimer(p.content) })).filter(Boolean),
    reports: [],
  };
}

export function loadStore() {
  const raw = readJson(KEYS.store, null);
  if (!raw) {
    const seeded = seedStore();
    writeJson(KEYS.store, seeded);
    return seeded;
  }
  const posts = (raw.posts ?? []).map((p) => {
    const n = normalizePost(p);
    if (!n) return null;
    n.viewCount = Math.max(n.viewCount || 0, viewCountFromLog(n.id));
    return n;
  }).filter(Boolean);
  return { version: 1, posts, reports: raw.reports ?? [] };
}

function emit(store) {
  writeJson(KEYS.store, store);
  listeners.forEach((fn) => fn());
}

export function subscribeStore(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function updateStore(mutator) {
  const next = mutator(loadStore());
  emit(next);
  return next;
}

export function upsertPost(post) {
  return updateStore((store) => {
    const idx = store.posts.findIndex((p) => p.id === post.id);
    const posts = [...store.posts];
    if (idx >= 0) posts[idx] = post;
    else posts.unshift(post);
    return { ...store, posts };
  });
}

export function setPostViewCount(postId, viewCount) {
  return updateStore((store) => ({
    ...store,
    posts: store.posts.map((p) => (p.id === postId ? { ...p, viewCount: Math.max(0, viewCount) } : p)),
  }));
}

export function addReport(report) {
  return updateStore((store) => ({ ...store, reports: [...store.reports, report] }));
}
