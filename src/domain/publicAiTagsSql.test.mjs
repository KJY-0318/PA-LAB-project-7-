import assert from "node:assert/strict";
import fs from "node:fs";

const apply = fs.readFileSync(new URL("../../supabase/public-ai-tags-mask.sql", import.meta.url), "utf8");
const rollback = fs.readFileSync(new URL("../../supabase/public-ai-tags-mask-rollback.sql", import.meta.url), "utf8");

assert.match(apply, /begin;/);
assert.match(apply, /commit;/);
assert.match(apply, /when p\.ai_consent = '동의' then p\.ai_tags/);
assert.doesNotMatch(apply, /p\.ai_consent,/);
assert.doesNotMatch(apply, /delete from/i);
assert.doesNotMatch(apply, /update public\.posts/i);

assert.match(rollback, /begin;/);
assert.match(rollback, /commit;/);
assert.match(rollback, /p\.ai_tags,/);
assert.doesNotMatch(rollback, /when p\.ai_consent/);
assert.doesNotMatch(rollback, /delete from/i);

console.log("public ai tags sql ok");
