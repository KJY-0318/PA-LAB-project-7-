import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migration = readFileSync(new URL("../../supabase/engagement-view-count-v2.sql", import.meta.url), "utf8");
const rollback = readFileSync(new URL("../../supabase/engagement-view-count-v2-rollback.sql", import.meta.url), "utf8");
const rpcStart = migration.indexOf("create or replace function public.record_public_view");
const rpcEnd = migration.indexOf("-- 구버전 프런트엔드는 계속 이 2인자 서명을 호출합니다.", rpcStart);
const rpc = migration.slice(rpcStart, rpcEnd);
const legacyStart = migration.indexOf("create or replace function public.record_public_view(p_post_id uuid, p_viewer_key text)", rpcEnd);
const legacyEnd = migration.indexOf("revoke all on function public.record_public_view(uuid, text) from public;", legacyStart);
const legacyRpc = migration.slice(legacyStart, legacyEnd);
const setup = migration.slice(0, rpcStart);

test("마이그레이션은 기존 조회 기록과 누적값을 보존하고 일별 중복 인덱스만 교체한다", () => {
  assert.match(migration, /add column if not exists request_id uuid/);
  assert.match(migration, /drop index if exists public\.post_views_post_viewer_day_uidx/);
  assert.match(migration, /create unique index if not exists post_views_post_request_uidx/);
  assert.doesNotMatch(migration, /delete\s+from\s+public\.post_views/i);
  assert.doesNotMatch(migration, /truncate\s+table\s+public\.post_views/i);
  assert.doesNotMatch(setup, /update\s+public\.posts\s+set\s+view_count\s*=/i);
  assert.doesNotMatch(migration, /drop\s+table\s+public\.(post_likes|post_comments)/i);
});

test("RPC는 공개 동의·승인, 기존 rate limit, 행 잠금, 요청 멱등성 및 원자 증가를 유지한다", () => {
  assert.ok(rpcStart >= 0 && rpcEnd > rpcStart);
  assert.match(rpc, /p_request_id uuid/);
  assert.match(rpc, /engagement_rate_ok\('view',\s*v_key,\s*40\)/);
  assert.match(rpc, /is_public_experience\(p_post_id\)/);
  assert.match(rpc, /from public\.posts where id = p_post_id for update/i);
  assert.match(rpc, /on conflict \(post_id, request_id\) where request_id is not null do nothing/i);
  assert.match(rpc, /set view_count = view_count \+ 1/i);
  assert.doesNotMatch(rpc, /greatest\s*\(/i);
});

test("마이그레이션은 기존 2인자 RPC를 유지하고 구 앱의 한국시간 일일 제한과 원자 증가를 보존한다", () => {
  assert.ok(legacyStart >= 0 && legacyEnd > legacyStart);
  assert.doesNotMatch(migration, /drop function if exists public\.record_public_view\(uuid,\s*text\)/i);
  assert.match(legacyRpc, /v_day date := \(timezone\('Asia\/Seoul', now\(\)\)\)::date/);
  assert.match(legacyRpc, /engagement_rate_ok\('view',\s*v_key,\s*40\)/);
  assert.match(legacyRpc, /from public\.posts where id = p_post_id for update/i);
  assert.match(legacyRpc, /\(viewed_at at time zone 'Asia\/Seoul'\)::date = v_day/i);
  assert.match(legacyRpc, /insert into public\.post_views \(post_id, viewer_key\)/i);
  assert.match(legacyRpc, /set view_count = view_count \+ 1/i);
});

test("복구 SQL은 기존 누적값과 새 행을 남기고 두 RPC 서명을 호환 제공한다", () => {
  assert.match(rollback, /create or replace function public\.record_public_view\(p_post_id uuid, p_viewer_key text, p_request_id uuid\)/);
  assert.match(rollback, /create or replace function public\.record_public_view\(p_post_id uuid, p_viewer_key text\)/);
  assert.match(rollback, /\(viewed_at at time zone 'Asia\/Seoul'\)::date = \(timezone\('Asia\/Seoul', now\(\)\)\)::date/);
  assert.match(rollback, /from public\.posts where id = p_post_id for update/i);
  assert.doesNotMatch(rollback, /delete\s+from\s+public\.post_views/i);
  assert.doesNotMatch(rollback, /drop\s+column\s+request_id/i);
  assert.doesNotMatch(rollback, /create unique index[^;]*post_views_post_viewer_day_uidx/i);
});

test("PostDetailPage에서만 공개 상세 진입을 기록하고 React 내부 갱신은 의존성에 넣지 않는다", () => {
  const detail = readFileSync(new URL("../pages/PostDetail.jsx", import.meta.url), "utf8");
  const admin = readFileSync(new URL("../pages/AdminPost.jsx", import.meta.url), "utf8");
  const write = readFileSync(new URL("../pages/Write.jsx", import.meta.url), "utf8");
  const store = readFileSync(new URL("../store.jsx", import.meta.url), "utf8");
  assert.match(detail, /lastViewAttempt\.current\?\.postId !== id/);
  assert.match(detail, /beginPageViewAttempt\(post, null\)/);
  assert.match(detail, /app\.recordView\(post, \{ requestId: attempt\.requestId \}\)/);
  assert.match(detail, /\[id, post\?\.id, post\?\.consent, post\?\.reviewStatus\]/);
  assert.doesNotMatch(admin, /recordView\(/);
  assert.doesNotMatch(write, /recordView\(/);
  assert.match(store, /recordPublicViewRemote\(post\.id, viewerId, requestId\)/);
});

// This in-memory model exercises expected transaction semantics; it is not a PostgreSQL integration test.
class ViewCounterModel {
  constructor(initialCounts = {}) {
    this.counts = new Map(Object.entries(initialCounts));
    this.events = new Map();
    this.attempts = new Map();
    this.queues = new Map();
  }

  async record(postId, actorKey, requestId, isPublic = true) {
    const count = (this.attempts.get(actorKey) || 0) + 1;
    this.attempts.set(actorKey, count);
    if (count > 40 || !isPublic) return { counted: false };

    const previous = this.queues.get(postId) || Promise.resolve();
    let release;
    const turn = new Promise((resolve) => { release = resolve; });
    this.queues.set(postId, previous.then(() => turn));
    await previous;
    try {
      const key = `${postId}:${requestId}`;
      if (this.events.has(key)) return { counted: false, viewCount: this.counts.get(postId) || 0 };
      this.events.set(key, { actorKey, postId });
      const next = (this.counts.get(postId) || 0) + 1;
      this.counts.set(postId, next);
      return { counted: true, viewCount: next };
    } finally {
      release();
    }
  }

  recordLegacy(postId, actorKey, seoulDay, isPublic = true) {
    return this.record(postId, actorKey, `legacy:${seoulDay}:${actorKey}`, isPublic);
  }
}

test("중복 네트워크 재시도는 한 번만 세고 다른 진입·게시물은 새로 센다", async () => {
  const db = new ViewCounterModel({ a: 100, b: 9 });
  assert.equal((await db.record("a", "browser-1", "request-1")).viewCount, 101);
  assert.equal((await db.record("a", "browser-1", "request-1")).counted, false);
  assert.equal((await db.record("a", "browser-1", "request-2")).viewCount, 102);
  assert.equal((await db.record("b", "browser-1", "request-1")).viewCount, 10);
});

test("구 앱은 같은 한국시간 날짜에 1회, 신 앱은 새 요청 ID마다 정확히 1회 증가한다", async () => {
  const db = new ViewCounterModel({ a: 20 });
  assert.equal((await db.recordLegacy("a", "browser-1", "2026-12-14")).viewCount, 21);
  assert.equal((await db.recordLegacy("a", "browser-1", "2026-12-14")).counted, false);
  assert.equal((await db.recordLegacy("a", "browser-1", "2026-12-15")).viewCount, 22);
  assert.equal((await db.record("a", "browser-1", "new-page-1")).viewCount, 23);
  assert.equal((await db.record("a", "browser-1", "new-page-2")).viewCount, 24);
  assert.equal(db.counts.get("a"), 24);
});

test("기존 누적값에서 출발하고 rate limit 및 동시 집계를 보존한다", async () => {
  const db = new ViewCounterModel({ a: 500 });
  const outcomes = await Promise.all(Array.from({ length: 80 }, (_, i) => db.record("a", `actor-${i}`, `request-${i}`)));
  assert.equal(outcomes.filter((result) => result.counted).length, 80);
  assert.equal(db.counts.get("a"), 580);

  const retryDb = new ViewCounterModel({ a: 4 });
  const same = await Promise.all(Array.from({ length: 30 }, () => retryDb.record("a", "same-actor", "same-request")));
  assert.equal(same.filter((result) => result.counted).length, 1);
  assert.equal(retryDb.counts.get("a"), 5);

  const limited = new ViewCounterModel();
  const hits = await Promise.all(Array.from({ length: 45 }, (_, i) => limited.record("a", "rate-limited", `limited-${i}`)));
  assert.equal(hits.filter((result) => result.counted).length, 40);
  assert.equal(limited.counts.get("a"), 40);
});
