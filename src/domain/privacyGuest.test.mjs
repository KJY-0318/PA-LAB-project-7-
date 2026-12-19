import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { missingPrivacyFields } from "../config/privacyOperator.js";

const repo = readFileSync(new URL("../lib/postRepo.js", import.meta.url), "utf8");
const store = readFileSync(new URL("../store.jsx", import.meta.url), "utf8");
const home = readFileSync(new URL("../pages/Home.jsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../App.jsx", import.meta.url), "utf8");
const media = readFileSync(new URL("../../server/mediaCleanup.js", import.meta.url), "utf8");
const revoke = readFileSync(new URL("../../supabase/revoke-post-previews.sql", import.meta.url), "utf8");

assert.doesNotMatch(repo, /post_previews/);
assert.doesNotMatch(store, /loadPostPreviews|showPreviews/);
assert.match(home, /가천대학교 Google 계정으로 로그인하면 경험정보를 볼 수 있어요/);
assert.match(app, /path="\/privacy"/);
assert.match(media, /is_school_member/);
assert.match(revoke, /revoke select on public\.post_previews from public, anon, authenticated/);
assert.doesNotMatch(revoke, /public_posts|post_media/);
assert.deepEqual(missingPrivacyFields({ contact: " ", controller: "테스트" }), ["contact"]);
assert.deepEqual(missingPrivacyFields({ contact: "문의", controller: "테스트" }), []);

console.log("privacy guest rules ok");
