import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripPersonalInfo } from "./aiSanitize.js";
import { uniqueTags, validateAiPayload } from "./aiValidate.js";
import { subtypeHelp } from "../src/data/constants.js";

assert.equal(stripPersonalInfo("문의 test@gachon.ac.kr 010-1234-5678").includes("[이메일]"), true);
assert.equal(stripPersonalInfo("010-1234-5678").includes("[연락처]"), true);

const parsed = validateAiPayload({
  summary: ["합격 분야는 공무원이다.", "준비 과정을 기록했다.", "시간 관리를 조언한다."],
  tags: ["공무원", "공무원시험", "NCS", "자격증", "ncs"],
});
assert.equal(parsed.summary.length, 3);
assert.ok(parsed.tags.includes("공무원"));
assert.ok(parsed.tags.includes("NCS"));
assert.equal(parsed.tags.filter((tag) => tag.toLowerCase() === "ncs").length, 1);
assert.ok(parsed.tags.length <= 5);

const short = validateAiPayload({
  summary: ["한 줄 요약입니다.", "둘째 문장입니다.", "셋째 문장입니다."],
  tags: ["면접"],
});
assert.deepEqual(short.tags, ["면접"]);

const sparse = validateAiPayload({
  summary: ["한 줄 요약입니다.", "둘째 문장입니다.", "셋째 문장입니다."],
  tags: ["시험", "후기", "경험"],
});
assert.deepEqual(sparse.tags, []);

const capped = uniqueTags(["NCS", "면접", "필기", "인턴십", "교환학생", "공모전", "PSAT"]);
assert.equal(capped.length, 5);

let threw = false;
try {
  validateAiPayload({ summary: ["한 줄"], tags: ["a"] });
} catch {
  threw = true;
}
assert.equal(threw, true);

assert.match(subtypeHelp("학교생활경험", "인턴십"), /직무 경험/);
assert.match(subtypeHelp("학교생활경험", "현장실습"), /학점/);
assert.match(subtypeHelp("합격수기", "전문직 시험"), /세무사/);
assert.match(subtypeHelp("합격수기", "자격증 취득"), /재경관리사/);
assert.match(subtypeHelp("합격수기", "기타"), /합격 경험/);
assert.match(subtypeHelp("학교생활경험", "기타"), /학교생활/);

const handler = readFileSync(new URL("./aiHandler.js", import.meta.url), "utf8");
const openai = readFileSync(new URL("./aiOpenAI.js", import.meta.url), "utf8");
assert.match(handler, /ai_consent === "동의"/);
assert.match(handler, /p_tags: patch\.ai_tags/);
assert.match(openai, /2~5개/);
assert.doesNotMatch(openai, /uniqueTags\(post\.tags\)/);

console.log("ai tests passed");
