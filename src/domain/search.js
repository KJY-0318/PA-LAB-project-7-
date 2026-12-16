export const SEARCH_SCOPES = [
  { id: "all", label: "제목 + 본문" },
  { id: "title", label: "제목만" },
  { id: "body", label: "본문만" },
];

export function normalizeQuery(query) {
  return String(query ?? "").trim().toLowerCase();
}

export function searchScope(value) {
  return value === "title" || value === "body" ? value : "all";
}

function titleText(post) {
  return String(post?.title ?? "");
}

function bodyParts(post) {
  return [post?.content, post?.shortTip, post?.preparationProcess, post?.difficulties, post?.adviceToJuniors];
}

function includesQuery(value, query) {
  return String(value ?? "").toLowerCase().includes(query);
}

export function postMatchesQuery(post, query, scope) {
  const q = normalizeQuery(query);
  if (!q) return true;
  const titleHit = includesQuery(titleText(post), q);
  const bodyHit = bodyParts(post).some((part) => includesQuery(part, q));
  const selected = searchScope(scope);
  if (selected === "title") return titleHit;
  if (selected === "body") return bodyHit;
  const metaHit = [post?.careerField, post?.experienceType, post?.experienceSubtype].some((part) => includesQuery(part, q));
  const tagHit = registeredTags(post).some((tag) => includesQuery(tag, q));
  return titleHit || bodyHit || metaHit || tagHit;
}

export function relevanceRank(post, query, scope) {
  const q = normalizeQuery(query);
  if (!q || searchScope(scope) === "body") return 0;
  const title = titleText(post).trim().toLowerCase();
  if (title === q) return 0;
  if (title.includes(q)) return 1;
  return 2;
}

function byNewest(a, b) {
  if (a.createdAt === b.createdAt) return a.id < b.id ? 1 : -1;
  return a.createdAt < b.createdAt ? 1 : -1;
}

export function selectedTags(value) {
  const list = Array.isArray(value) ? value : value ? [value] : [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const tag = String(raw ?? "").trim();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
  }
  return out;
}

export function tagMatchCount(post, tags) {
  const selected = selectedTags(tags);
  const have = new Set(registeredTags(post));
  return selected.filter((tag) => have.has(tag)).length;
}

export function sortPosts(posts, sort, likesOf, viewsOf, query, scope, tags) {
  const selected = selectedTags(tags);
  const copy = [...posts];
  copy.sort((a, b) => {
    if (sort === "relevance" && selected.length) {
      const matched = tagMatchCount(b, selected) - tagMatchCount(a, selected);
      if (matched !== 0) return matched;
    }
    if (sort === "relevance") {
      const rank = relevanceRank(a, query, scope) - relevanceRank(b, query, scope);
      if (rank !== 0) return rank;
      return byNewest(a, b);
    }
    if (sort === "oldest") {
      if (a.createdAt === b.createdAt) return a.id < b.id ? -1 : 1;
      return a.createdAt < b.createdAt ? -1 : 1;
    }
    if (sort === "views") {
      const d = viewsOf(b) - viewsOf(a);
      if (d !== 0) return d;
      return byNewest(a, b);
    }
    if (sort === "likes") {
      const d = likesOf(b.id) - likesOf(a.id);
      if (d !== 0) return d;
      return byNewest(a, b);
    }
    return byNewest(a, b);
  });
  return copy;
}

export function searchableAiTags(post) {
  if (post?.consent !== "동의" || post?.reviewStatus !== "승인") return [];
  if (post?.aiConsent != null && post?.aiConsent !== "동의") return [];
  const seen = new Set();
  const out = [];
  for (const raw of post?.aiTags || []) {
    const tag = String(raw ?? "").trim();
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length === 5) break;
  }
  return out;
}

export function registeredTags(post) {
  const seen = new Set();
  const out = [];
  for (const raw of post?.tags || []) {
    const tag = String(raw ?? "").trim();
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}

export function displayTags(post) {
  const out = registeredTags(post);
  const seen = new Set(out.map((tag) => tag.toLowerCase()));
  if (post?.aiConsent === "미동의") return out.slice(0, 4);
  for (const raw of post?.aiTags || []) {
    const tag = String(raw ?? "").trim();
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out.slice(0, 4);
}

export function popularTags(posts) {
  const counts = new Map();
  for (const post of posts || []) {
    for (const tag of registeredTags(post)) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"))
    .map(([tag]) => tag);
}

export function applyFilters(posts, filters) {
  return posts.filter((post) => {
    if (filters.tab && filters.tab !== "전체" && post.experienceType !== filters.tab) return false;
    if (filters.careerField && post.careerField !== filters.careerField) return false;
    if (filters.subtype && post.experienceSubtype !== filters.subtype) return false;
    const tags = selectedTags(filters.tags ?? filters.tag);
    const have = registeredTags(post);
    if (tags.length && !tags.every((tag) => have.includes(tag))) return false;
    return postMatchesQuery(post, filters.query, filters.scope);
  });
}

export function resolveSort(query, sortParam, knownSorts, tags) {
  if (knownSorts.includes(sortParam)) return sortParam;
  return normalizeQuery(query) || selectedTags(tags).length ? "relevance" : "latest";
}
