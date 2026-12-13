import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FEEDBACK_FORM } from "./feedback.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const home = read("../pages/Home.jsx");
const detail = read("../pages/PostDetail.jsx");
const link = read("../components/FeedbackLink.jsx");

assert.equal(FEEDBACK_FORM.url, "https://forms.gle/FYyfue5E3a5tQnRv6");
assert.match(link, /target="_blank"\s+rel="noopener noreferrer"/);
assert.match(link, /href=\{FEEDBACK_FORM.url\}/);
assert.match(link, /!FEEDBACK_FORM.enabled \|\| !FEEDBACK_FORM.url/);
assert.match(link, /불편 사항 및 개선 의견을 구글폼으로 전달할 수 있습니다\./);
assert.match(link, /min-h-11/);
assert.doesNotMatch(link, /\bfixed\b/);
const resultsStart = home.indexOf('id="experience-results"');
assert.ok(resultsStart >= 0);
assert.doesNotMatch(home.slice(0, resultsStart), /<FeedbackLink\b/);
assert.equal((home.match(/<FeedbackLink\b/g) || []).length, 1);
assert.match(home, /경험정보 통합 게시판[\s\S]*?<FeedbackLink/);
assert.match(detail, /\{post.title\}<\/h1>\s*<FeedbackLink/);
assert.match(detail, /<FeedbackLink \/>\s*<\/article>/);
