import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loginReceipt, LOGIN_NOTICE } from "./loginConsent.js";

test("조회는 동의를 생성하지 않으며 같은 계정 재로그인은 최초 기록만 읽는다", async () => {
  const records = new Map();
  let writes = 0;
  const db = { async rpc(name, {p_user_id, p_version, p_accept}) {
    assert.equal(name, "login_privacy_consent");
    assert.equal(p_version, LOGIN_NOTICE);
    if (p_accept) {
      writes++;
      records.set(p_user_id, "2026-12-19T02:30:01.200+00:00");
    }
    return { data: records.get(p_user_id) ?? null, error: null };
  }};
  assert.equal(await loginReceipt(db, "a"), null);
  const first = await loginReceipt(db, "a", true);
  assert.equal(await loginReceipt(db, "a"), first);
  assert.equal(await loginReceipt(db, "b"), null);
  assert.equal(writes, 1);
});

test("조회 오류, 비정상 응답, 저장 결과 누락을 동의로 처리하지 않는다", async () => {
  for (const result of [{error: new Error()}, {data: false}, {data: "invalid"}]) {
    await assert.rejects(loginReceipt({rpc: async () => result}, "a"));
  }
  await assert.rejects(loginReceipt({rpc: async () => ({data:null})}, "a", true));
  await assert.rejects(loginReceipt({}, "a", "true"));
});

test("DB는 본인과 버전을 확인하고 중복 요청에서 최초 시각을 보존한다", () => {
  const sql = readFileSync(new URL("../../supabase/login-privacy-consent.sql", import.meta.url), "utf8");
  assert.ok(sql.includes("p_version is distinct from '" + LOGIN_NOTICE + "'"));
  assert.match(sql, /actor is distinct from p_user_id/);
  assert.match(sql, /primary key \(user_id, notice_version\)/);
  assert.match(sql, /accepted_at timestamptz not null default clock_timestamp\(\)/);
  assert.match(sql, /if p_accept is true then[\s\S]+on conflict do nothing/);
  assert.match(sql, /references auth.users\(id\) on delete cascade/);
});
