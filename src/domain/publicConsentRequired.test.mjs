import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const apply = readFileSync(new URL("../../supabase/public-consent-required-new.sql", import.meta.url), "utf8");
const rollback = readFileSync(new URL("../../supabase/public-consent-required-new-rollback.sql", import.meta.url), "utf8");
const v1 = readFileSync(new URL("../../supabase/privacy-consent-v1.sql", import.meta.url), "utf8");

function body(sql, name) {
  const start = sql.indexOf(`create or replace function public.${name}`);
  const end = sql.indexOf("$$;", start);
  assert.ok(start >= 0 && end > start, name);
  return sql.slice(start, end + 3);
}

const applied = body(apply, "submit_experience_with_consent(p_payload jsonb)");
const restored = body(rollback, "submit_experience_with_consent(p_payload jsonb)");
const previous = body(v1, "submit_experience_with_consent(p_payload jsonb)");

assert.equal(restored, previous);
assert.match(apply, /^begin;/m);
assert.match(apply, /^commit;/m);
assert.match(rollback, /^begin;/m);
assert.match(rollback, /^commit;/m);

const rejectAt = applied.indexOf("경험정보 공개 동의가 필요합니다.");
const submitAt = applied.indexOf("v_result := public.submit_experience(p_payload);");
const contextAt = applied.indexOf("insert into public.post_consent_write_context");
assert.ok(rejectAt > 0 && rejectAt < contextAt && rejectAt < submitAt);
assert.match(applied, /coalesce\(p_payload->>'consent', ''\) is distinct from '동의'/);
assert.match(applied, /perform public\.assert_consent_payload\(p_payload\)/);
assert.doesNotMatch(restored, /경험정보 공개 동의가 필요합니다/);

for (const sql of [apply, rollback]) {
  assert.equal(sql.split("create or replace function").length - 1, 1);
  assert.doesNotMatch(sql, /post_consent_settings|enforce\s*=/);
  assert.doesNotMatch(sql, /grant execute on function public\.(submit_experience|save_my_post|commit_rich_post)\(/);
  assert.doesNotMatch(sql, /revoke execute on function public\.(submit_experience|save_my_post|commit_rich_post)\(/);
  assert.doesNotMatch(sql, /save_my_post_with_consent|commit_rich_post_with_consent/);
  assert.doesNotMatch(sql, /update public\.posts|delete from public\.(posts|post_media|post_consent_events)/i);
  assert.doesNotMatch(sql, /drop trigger|drop function|create trigger/i);
}

assert.doesNotMatch(rollback, /grant execute|revoke /i);

console.log("public consent required sql ok");
