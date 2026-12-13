function isPublicPost(post) {
  return post?.consent === "동의" && post?.reviewStatus === "승인";
}

export function publicViewCount(post) {
  const value = Number(post?.viewCount);
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function totalPublicViews(posts) {
  return (posts || []).reduce((total, post) => total + (isPublicPost(post) ? publicViewCount(post) : 0), 0);
}

export function topPublicPostsByViews(posts, limit = 5) {
  return (posts || [])
    .filter(isPublicPost)
    .slice()
    .sort((a, b) => publicViewCount(b) - publicViewCount(a) || (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, Math.max(0, limit));
}
