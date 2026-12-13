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
  return [post?.content, post?.preparationProcess, post?.difficulties, post?.adviceToJuniors];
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
  return titleHit || bodyHit;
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

export function sortPosts(posts, sort, likesOf, viewsOf, query, scope) {
  const copy = [...posts];
  copy.sort((a, b) => {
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

export function applyFilters(posts, filters) {
  return posts.filter((post) => {
    if (filters.tab && filters.tab !== "전체" && post.experienceType !== filters.tab) return false;
    if (filters.careerField && post.careerField !== filters.careerField) return false;
    if (filters.subtype && post.experienceSubtype !== filters.subtype) return false;
    if (filters.tag && !(post.tags || []).includes(filters.tag)) return false;
    return postMatchesQuery(post, filters.query, filters.scope);
  });
}

export function resolveSort(query, sortParam, knownSorts) {
  if (knownSorts.includes(sortParam)) return sortParam;
  return normalizeQuery(query) ? "relevance" : "latest";
}
