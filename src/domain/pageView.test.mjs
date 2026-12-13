import assert from "node:assert/strict";
import test from "node:test";
import { beginPageViewAttempt, createViewRequestId } from "./pageView.js";

const publicPost = (id, overrides = {}) => ({ id, consent: "동의", reviewStatus: "승인", ...overrides });
const postA = "11111111-1111-4111-8111-111111111111";
const postB = "22222222-2222-4222-8222-222222222222";

test("새로운 공개 게시물 진입마다 다른 멱등 키를 만든다", () => {
  const keys = [
    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  ];
  const makeId = () => keys.shift();
  const first = beginPageViewAttempt(publicPost(postA), null, makeId);
  assert.equal(first.postId, postA);
  assert.equal(first.requestId, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  assert.equal(beginPageViewAttempt(publicPost(postA), first.postId, makeId), null);

  const other = beginPageViewAttempt(publicPost(postB), first.postId, makeId);
  const revisit = beginPageViewAttempt(publicPost(postA), other.postId, makeId);
  assert.equal(revisit.requestId, "cccccccc-cccc-4ccc-8ccc-cccccccccccc");
});

test("새로고침에서 쓸 요청 ID는 UUID 형식이다", () => {
  assert.match(createViewRequestId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
});

test("로그인 여부와 무관하게 재방문·새로고침은 새 열람 키를 만든다", () => {
  const ids = ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"];
  const firstEntry = beginPageViewAttempt(publicPost(postA), null, () => ids.shift());
  const refreshedDocument = beginPageViewAttempt(publicPost(postA), null, () => ids.shift());
  assert.notEqual(firstEntry.requestId, refreshedDocument.requestId);

  // Session state is intentionally not an input to the page-entry policy.
  const loggedInEntry = beginPageViewAttempt(publicPost(postA), null, () => "cccccccc-cccc-4ccc-8ccc-cccccccccccc");
  assert.equal(loggedInEntry.postId, firstEntry.postId);
});

test("비공개·미승인·잘못된 게시물은 진입 집계 대상으로 만들지 않는다", () => {
  assert.equal(beginPageViewAttempt(publicPost(postA, { consent: "미동의" }), null), null);
  assert.equal(beginPageViewAttempt(publicPost(postA, { reviewStatus: "검토대기" }), null), null);
  assert.equal(beginPageViewAttempt(publicPost("not-a-uuid"), null), null);
});
