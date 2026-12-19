import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AI_CONSENT_VERSION, PRIVACY_CONSENT_VERSION, PUBLIC_CONSENT_VERSION, validConsentForm, validNewConsentForm } from "./consent.js";

assert.equal(validConsentForm({ privacyConsent: false, consent: "동의", aiConsent: "미동의" }), false);
assert.equal(validConsentForm({ privacyConsent: true, consent: null, aiConsent: "미동의" }), false);
assert.equal(validConsentForm({ privacyConsent: true, consent: "미동의", aiConsent: "미동의" }), true);
assert.equal(validConsentForm({ privacyConsent: true, consent: "동의", aiConsent: "동의" }), true);
assert.equal(validNewConsentForm({ privacyConsent: true, consent: "미동의", aiConsent: "미동의" }), false);
assert.equal(validNewConsentForm({ privacyConsent: false, consent: "동의", aiConsent: null }), false);
assert.equal(validNewConsentForm({ privacyConsent: true, consent: "동의", aiConsent: null }), true);
assert.equal(validNewConsentForm({ privacyConsent: true, consent: "동의", aiConsent: "동의" }), true);
assert.match(PRIVACY_CONSENT_VERSION, /draft/);
assert.match(PUBLIC_CONSENT_VERSION, /draft/);
assert.equal(AI_CONSENT_VERSION, "ai-v4");

const write = readFileSync(new URL("../pages/Write.jsx", import.meta.url), "utf8");
const repo = readFileSync(new URL("../lib/postRepo.js", import.meta.url), "utf8");
const migration = readFileSync(new URL("../../supabase/privacy-consent-v1.sql", import.meta.url), "utf8");
const rollback = readFileSync(new URL("../../supabase/privacy-consent-v1-rollback.sql", import.meta.url), "utf8");

assert.match(write, /consent: null/);
assert.match(write, /privacyConsent: null/);
assert.match(write, /aiConsent: null/);
assert.match(write, /source\.ai_consent === "동의" \? "동의" : "미동의"/);
assert.match(write, /필수 개인정보 수집·이용 동의를 확인해 주세요\./);
assert.match(write, /setError\("공개 여부를 직접 선택해 주세요\."\);\s*return;/);
assert.match(write, /개인정보 수집·이용 동의/);
assert.match(write, /경험정보 게시·공개 및 이용 동의/);
assert.match(write, /required=\{!editId\}/);
assert.match(write, /validNewConsentForm/);
assert.match(repo, /validNewConsentForm/);
const requiredPublic = readFileSync(new URL("../../supabase/public-consent-required-new.sql", import.meta.url), "utf8");
assert.match(requiredPublic, /경험정보 공개 동의가 필요합니다/);
assert.match(requiredPublic, /submit_experience_with_consent/);
assert.doesNotMatch(requiredPublic, /save_my_post_with_consent|commit_rich_post_with_consent/);
assert.match(write, /AI 활용 및 처리 동의/);
assert.match(write, /작성자 정보 공개 동의/);
assert.match(write, /authorPublicFields/);
const consentStart = write.indexOf('<div className="space-y-1.5">');
const consentArea = write.slice(consentStart, write.indexOf("{error &&", consentStart));
assert.equal((consentArea.match(/type="radio"/g) || []).length, 4);
assert.equal((consentArea.match(/\["동의", "미동의"\]/g) || []).length, 3);
assert.match(write, /자세히 보기/);
assert.match(consentArea, /OpenAI API/);
assert.match(consentArea, /개인정보를 적지 마세요/);
assert.match(write, /ai_consent_version === AI_CONSENT_VERSION/);
assert.match(write, /setForm\(\{ \.\.\.row\.form, aiConsent: null, aiTransferConsent: false \}\)/);
assert.match(write, /name="aiTransferConsent"/);
assert.equal(repo.split("...aiConsentPayload(form)").length - 1, 3);
assert.doesNotMatch(write, /현재 전송 중지/);
assert.match(repo, /submit_experience_with_consent/);
assert.match(repo, /save_my_post_with_consent/);
assert.match(repo, /commit_rich_post_with_consent/);

assert.match(migration, /privacy_consent boolean not null default false/);
assert.match(migration, /post_consent_events/);
assert.match(migration, /raise exception '개인정보 수집·이용 동의가 필요합니다\.'/);
assert.match(migration, /assert_consent_payload/);
assert.doesNotMatch(migration, /set_config|pa\.enforce_post_consent/);
for (const table of ['post_consent_settings', 'post_consent_write_context']) {
  assert.ok(migration.includes(`alter table public.${table} enable row level security`));
  assert.ok(migration.includes(`revoke all on public.${table} from public, anon, authenticated`));
}
assert.equal(migration.split('insert into public.post_consent_write_context').length - 1, 3);
assert.equal(migration.split('delete from public.post_consent_write_context').length - 1, 3);
assert.match(migration, /transaction_id = txid_current_if_assigned\(\)\s+and actor_id = auth.uid\(\)/);
assert.match(migration, /current_setting\('pa\.writing_ai', true\)/);
assert.match(migration, /create trigger posts_record_consent_events\s+after insert or update on public\.posts/i);
assert.match(migration, /create trigger posts_z_capture_consent_events\s+before insert or update on public\.posts/i);
assert.ok("posts_z_capture_consent_events" > "posts_guard_write");
assert.doesNotMatch(migration, /update public\.posts\s+set\s+privacy_consent\s*=\s*true/i);
assert.doesNotMatch(migration, /delete from public\.(posts|post_media|post_consent_events)/i);
assert.doesNotMatch(rollback, /drop table|delete from|drop column/i);

const enforce = readFileSync(new URL("../../supabase/privacy-consent-v1-enforce.sql", import.meta.url), "utf8");
for (const type of ["privacy", "public", "ai"]) {
  assert.ok(migration.includes(`(p_payload->>'${type}_consent_version') is distinct from '${type}-v1-draft'`));
}
assert.match(migration, /v_body_changed or new.edit_version is distinct from old.edit_version/);
assert.match(migration, /if new.submitted_by = auth.uid\(\) and v_author_save/);
assert.match(migration, /new.privacy_consent_at is not distinct from old.privacy_consent_at/);
assert.doesNotMatch(migration, /legacy-unrecorded|admin-change/);
assert.match(migration, /new\.ai_consent := \(v_context->>'ai_consent'\)/);
assert.match(migration, /new\.consent is distinct from \(v_context->>'consent'\)/);
assert.match(migration, /new\.ai_consent is distinct from \(v_context->>'ai_consent'\)/);
assert.match(migration, /'public', new\.consent = '동의'/);
assert.match(migration, /'ai', new\.ai_consent = '동의'/);
assert.match(migration, /new\.privacy_consent is distinct from false\s+or new\.privacy_consent_version is not null\s+or new\.privacy_consent_at is not null/);
assert.match(migration, /row\(new\.privacy_consent, new\.privacy_consent_version, new\.privacy_consent_at\)\s+is distinct from row\(old\.privacy_consent, old\.privacy_consent_version, old\.privacy_consent_at\)/);
assert.ok(migration.includes("values (true, false) on conflict (singleton) do nothing"));
assert.ok(enforce.includes("update public.post_consent_settings set enforce = true where singleton;"));
assert.ok(rollback.includes("update public.post_consent_settings set enforce = false where singleton;"));
for (const signature of [
  "submit_experience(jsonb)",
  "save_my_post(uuid, jsonb, integer, integer)",
  "commit_rich_post(uuid, integer, jsonb, jsonb)",
]) {
  assert.ok(!migration.includes(`revoke execute on function public.${signature}`));
  assert.ok(enforce.includes(`revoke execute on function public.${signature} from public, anon, authenticated`));
  assert.ok(rollback.includes(`grant execute on function public.${signature} to authenticated`));
}
assert.doesNotMatch(rollback, /drop trigger|drop function/);

console.log("privacy consent rules ok");
