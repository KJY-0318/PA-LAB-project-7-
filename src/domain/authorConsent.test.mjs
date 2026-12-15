import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { authorPublicFields } from "./consent.js";

const format = readFileSync(new URL("../lib/format.js", import.meta.url), "utf8");
const card = readFileSync(new URL("../components/PostCard.jsx", import.meta.url), "utf8");
const detail = readFileSync(new URL("../pages/PostDetail.jsx", import.meta.url), "utf8");
const admin = readFileSync(new URL("../pages/AdminPost.jsx", import.meta.url), "utf8");
assert.match(format, /authorProfileConsent !== "동의"\) return "익명"/);
assert.match(card, /publicDisplayAuthor/);
assert.match(detail, /publicDisplayAuthor/);
assert.match(admin, /post\.authorName/);
assert.doesNotMatch(admin, /publicDisplayAuthor/);

const saved = authorPublicFields({
  visibility: "실명 공개",
  authorName: "홍길동",
  authorConsent: "미동의",
});
assert.equal(saved.visibility, "실명 공개");
assert.equal(saved.authorName, "홍길동");

const sql = readFileSync(new URL("../../supabase/author-profile-consent.sql", import.meta.url), "utf8");
assert.match(sql, /author_profile_consent text/);
assert.match(sql, /author_profile_consent_at timestamptz/);
assert.match(sql, /when p\.author_profile_consent = '동의'/);
assert.match(sql, /else '익명'/);
assert.match(sql, /p\.career_field/);
assert.match(sql, /p\.related_courses/);
assert.doesNotMatch(sql, /update\s+public\.posts/i);
assert.doesNotMatch(sql, /delete\s+from\s+public\.posts/i);
assert.match(sql, /new\.author_profile_consent_at := clock_timestamp\(\)/);

console.log("author consent policy ok");
