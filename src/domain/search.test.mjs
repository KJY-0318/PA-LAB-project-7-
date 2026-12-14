import assert from "node:assert/strict";
import { applyFilters, normalizeQuery, popularTags, postMatchesQuery, relevanceRank, resolveSort, sortPosts, tagMatchCount } from "./search.js";

const likesOf = (id) => ({ a: 1, b: 5, c: 5 }[id] || 0);
const viewsOf = (post) => ({ a: 3, b: 9, c: 9 }[post.id] || 0);

function post(partial) {
  return {
    id: "x",
    title: "",
    content: "",
    preparationProcess: "",
    difficulties: "",
    adviceToJuniors: "",
    aiSummary: [],
    tags: [],
    careerField: "",
    experienceSubtype: "",
    authorName: "",
    createdAt: "2024-01-01",
    ...partial,
  };
}

assert.equal(normalizeQuery("  React  "), "react");
assert.equal(postMatchesQuery(post({ title: "React 인턴" }), "  react ", "all"), true);
assert.equal(postMatchesQuery(post({ title: "다른 글", content: "React를 사용" }), "react", "title"), false);
assert.equal(postMatchesQuery(post({ title: "React 인턴", content: "없음" }), "react", "body"), false);

for (const [field, value] of [
  ["content", "경험 내용에 면접"],
  ["preparationProcess", "준비 과정에 면접"],
  ["difficulties", "어려웠던 점에 면접"],
  ["adviceToJuniors", "후배에게 면접"],
]) {
  assert.equal(postMatchesQuery(post({ [field]: value }), "면접", "body"), true, field);
}

const excluded = post({
  title: "제목",
  content: "본문",
  aiSummary: ["요약어"],
  tags: ["태그어"],
  careerField: "분야어",
  experienceSubtype: "세부어",
  authorName: "작성자어",
  relatedCourses: ["과목어"],
});
for (const word of ["요약어", "태그어", "분야어", "세부어", "작성자어", "과목어"]) {
  assert.equal(postMatchesQuery(excluded, word, "all"), false, word);
}

const exact = post({ id: "old", title: "면접", content: "없음", createdAt: "2024-01-01" });
const titleHit = post({ id: "mid", title: "면접 후기", content: "없음", createdAt: "2024-06-01" });
const bodyOnly = post({ id: "new", title: "후기", content: "면접 준비", createdAt: "2024-12-01" });
const missing = post({ id: "no", title: "합격", content: "자기소개", createdAt: "2025-01-01" });
assert.equal(postMatchesQuery(missing, "면접", "all"), false);
const matched = [bodyOnly, missing, titleHit, exact].filter((item) => postMatchesQuery(item, "면접", "all"));
const ranked = sortPosts(matched, "relevance", () => 0, () => 0, "면접", "all").map((item) => item.id);
assert.deepEqual(ranked, ["old", "mid", "new"]);

const olderExactTitle = post({ id: "exact-old", title: "면접", content: "면접 본문", createdAt: "2020-01-01" });
const newerBody = post({ id: "body-new", title: "다른 제목", content: "면접 본문", createdAt: "2024-01-01" });
assert.deepEqual(
  sortPosts([olderExactTitle, newerBody], "relevance", () => 0, () => 0, "면접", "body").map((item) => item.id),
  ["body-new", "exact-old"]
);
assert.equal(relevanceRank(olderExactTitle, "면접", "body"), relevanceRank(newerBody, "면접", "body"));

const sameRankOlder = post({ id: "older", title: "면접 준비", createdAt: "2023-01-01" });
const sameRankNewer = post({ id: "newer", title: "면접 후기", createdAt: "2024-01-01" });
assert.deepEqual(
  sortPosts([sameRankOlder, sameRankNewer], "relevance", () => 0, () => 0, "면접", "all").map((item) => item.id),
  ["newer", "older"]
);

assert.equal(resolveSort("", null, ["relevance", "latest"]), "latest");
assert.equal(resolveSort("면접", null, ["relevance", "latest"]), "relevance");
assert.equal(resolveSort("면접", "views", ["relevance", "latest", "views"]), "views");
assert.equal(resolveSort("", "likes", ["relevance", "latest", "likes"]), "likes");
assert.equal(resolveSort("", null, ["relevance", "latest"], ["공무원"]), "relevance");
assert.equal(resolveSort("면접", null, ["relevance", "latest"], ["공무원"]), "relevance");

const newest = sortPosts(
  [post({ id: "a", createdAt: "2024-01-01" }), post({ id: "b", createdAt: "2024-02-01" })],
  "latest",
  likesOf,
  viewsOf,
  "",
  "all"
).map((item) => item.id);
assert.deepEqual(newest, ["b", "a"]);

function publicAi(partial) {
  return post({
    consent: "동의",
    reviewStatus: "승인",
    aiConsent: "동의",
    ...partial,
  });
}

const filtered = applyFilters(
  [
    publicAi({ id: "keep", title: "면접", experienceType: "교내활동", careerField: "공무원", experienceSubtype: "공무원 시험", tags: ["작성자"], aiTags: ["전공"] }),
    publicAi({ id: "other-type", title: "면접", experienceType: "대외활동", careerField: "공무원", experienceSubtype: "공무원 시험", aiTags: ["전공"] }),
    publicAi({ id: "no-word", title: "설명회", experienceType: "교내활동", careerField: "공무원", experienceSubtype: "공무원 시험", aiTags: ["전공"] }),
    publicAi({ id: "author-only", title: "면접", experienceType: "교내활동", experienceSubtype: "공무원 시험", tags: ["전공"], aiTags: [] }),
    post({ id: "private", title: "면접", experienceType: "교내활동", experienceSubtype: "공무원 시험", consent: "미동의", reviewStatus: "승인", aiConsent: "동의", aiTags: ["전공"] }),
  ],
  { query: "면접", scope: "all", tab: "교내활동", careerField: "공무원", subtype: "공무원 시험", tag: "전공" }
);
assert.deepEqual(filtered.map((item) => item.id), ["keep"]);

assert.deepEqual(
  popularTags([
    publicAi({ aiTags: ["면접", "NCS", "면접"] }),
    publicAi({ aiTags: ["면접", "  "] }),
    publicAi({ aiTags: ["NCS"], tags: ["작성자만"] }),
    publicAi({ aiConsent: "미동의", aiTags: ["숨김"] }),
    publicAi({ aiTags: [] }),
  ]),
  ["면접", "NCS"]
);
assert.deepEqual(
  popularTags([
    publicAi({ aiTags: ["교환학생"] }),
    publicAi({ aiTags: ["인턴"] }),
    publicAi({ aiTags: ["교환학생"] }),
  ]),
  ["교환학생", "인턴"]
);
assert.deepEqual(popularTags([]), []);
assert.deepEqual(
  popularTags([
    post({ consent: "동의", reviewStatus: "승인", aiTags: ["공개태그"] }),
    post({ consent: "동의", reviewStatus: "검토대기", aiConsent: "동의", aiTags: ["대기"] }),
    post({ consent: "미동의", reviewStatus: "승인", aiConsent: "동의", aiTags: ["비공개"] }),
    post({ consent: "동의", reviewStatus: "승인", aiConsent: "미동의", aiTags: ["철회"] }),
  ]),
  ["공개태그"]
);

const tagPosts = [
  publicAi({ id: "all", createdAt: "2020-01-01", aiTags: ["공무원", "NCS", "필기시험"] }),
  publicAi({ id: "two", createdAt: "2024-01-01", aiTags: ["공무원", "NCS"] }),
  publicAi({ id: "one", createdAt: "2024-06-01", aiTags: ["필기시험"] }),
  publicAi({ id: "none", createdAt: "2024-07-01", aiTags: ["면접"] }),
];
const tagFilters = { query: "", scope: "all", tab: "전체", tags: ["공무원", "NCS", "필기시험"] };
assert.deepEqual(applyFilters(tagPosts, tagFilters).map((item) => item.id).sort(), ["all", "one", "two"]);
assert.deepEqual(
  sortPosts(applyFilters(tagPosts, tagFilters), "relevance", () => 0, () => 0, "", "all", tagFilters.tags).map((item) => item.id),
  ["all", "two", "one"]
);
assert.deepEqual(
  sortPosts(applyFilters(tagPosts, tagFilters), "latest", () => 0, () => 0, "", "all", tagFilters.tags).map((item) => item.id),
  ["one", "two", "all"]
);
assert.equal(tagMatchCount(tagPosts[0], tagFilters.tags), 3);
assert.deepEqual(applyFilters(tagPosts, { ...tagFilters, tags: ["공무원"], tab: "합격수기" }).map((item) => item.id), []);

console.log("search tests passed");
