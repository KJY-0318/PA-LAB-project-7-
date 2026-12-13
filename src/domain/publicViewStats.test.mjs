import assert from "node:assert/strict";
import test from "node:test";
import { topPublicPostsByViews, totalPublicViews } from "./publicViewStats.js";

const post = (id, views, overrides = {}) => ({
  id,
  viewCount: views,
  createdAt: "2026-12-01",
  consent: "동의",
  reviewStatus: "승인",
  ...overrides,
});

test("관리자 대시보드 총계는 공개 게시물의 기존 누적값을 모두 보존해 합산한다", () => {
  assert.equal(totalPublicViews([
    post("a", 7),
    post("b", 12),
    post("c", 100, { consent: "미동의" }),
    post("d", 200, { reviewStatus: "검토대기" }),
  ]), 19);
});

test("인기순 목록은 공개 게시물만 누적 조회수 내림차순으로 정렬한다", () => {
  const rows = topPublicPostsByViews([
    post("a", 7),
    post("b", 12),
    post("c", 50, { consent: "미동의" }),
    post("d", 30, { reviewStatus: "검토대기" }),
  ], 2);
  assert.deepEqual(rows.map((item) => item.id), ["b", "a"]);
});
