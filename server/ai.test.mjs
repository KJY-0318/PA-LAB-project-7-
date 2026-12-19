import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripPersonalInfo } from "./aiSanitize.js";
import { openaiTransferAllowed, userPrompt } from "./aiOpenAI.js";

const priorFlag = process.env.OPENAI_TRANSFER_ENABLED;
delete process.env.OPENAI_TRANSFER_ENABLED;
assert.equal(openaiTransferAllowed(), false);
process.env.OPENAI_TRANSFER_ENABLED = "true";
assert.equal(openaiTransferAllowed(), true);
if (priorFlag === undefined) delete process.env.OPENAI_TRANSFER_ENABLED;
else process.env.OPENAI_TRANSFER_ENABLED = priorFlag;
const prompt = userPrompt({ title: "제목 test@gachon.ac.kr", content: "본문", careerField: "공무원", shortTip: "팁" });
assert.match(prompt, /\[이메일\]/);
assert.doesNotMatch(prompt, /공무원/);
assert.doesNotMatch(prompt, /팁/);
import { assertStructuredSummary, uniqueTags, validateAiPayload } from "./aiValidate.js";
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

let plainRejected = false;
try {
  assertStructuredSummary(["한 줄 요약입니다.", "둘째 문장입니다.", "셋째 문장입니다."]);
} catch (err) {
  plainRejected = /기존 요약은 유지됩니다/.test(err.message);
}
assert.equal(plainRejected, true);

const rich = validateAiPayload({
  summary: [
    { icon: "award", headline: "국가직 7급 세무직에 합격", detail: "군 복무 중 진로를 정하고 2년 이상 준비해 세무직에 합격했다." },
    { icon: "book-open", headline: "기본서와 기출을 반복", detail: "기본서를 반복하고 기출로 취약 과목을 보완했다. 스터디에서 답안 구조를 점검했다." },
    { icon: "not-an-icon", headline: "시간 배분을 고정", detail: "모의고사에서 과목별 시간을 정해 실전 페이스를 맞췄다." },
  ],
  tags: ["세무직", "PSAT"],
});
assert.equal(rich.summary.length, 3);
assert.equal(JSON.parse(rich.summary[0]).icon, "award");
assert.notEqual(JSON.parse(rich.summary[2]).icon, "not-an-icon");
assert.equal(JSON.parse(rich.summary[0]).headline, "국가직 7급 세무직에 합격");
assert.match(JSON.parse(rich.summary[1]).detail, /스터디/);

const samples = [
  { type: "합격수기", icons: ["award", "pen-line", "lightbulb"] },
  { type: "현장실습", icons: ["briefcase", "wrench", "users"] },
  { type: "교환학생", icons: ["globe", "graduation-cap", "lightbulb"] },
  { type: "학교생활", icons: ["graduation-cap", "users", "target"] },
];
for (const sample of samples) {
  const result = validateAiPayload({
    summary: sample.icons.map((icon, index) => ({
      icon,
      headline: `${sample.type} 핵심 ${index + 1}`,
      detail: `${sample.type} 원문에 있는 준비와 활동, 어려웠던 점과 얻은 점을 설명하는 문장이다.`,
    })),
    tags: [sample.type],
  });
  const icons = result.summary.map((item) => JSON.parse(item).icon);
  assert.equal(new Set(icons).size, 3);
  assert.ok(result.summary.every((item) => JSON.parse(item).detail.length > 20));
}

assert.match(subtypeHelp("학교생활경험", "인턴십"), /직무 경험/);
assert.match(subtypeHelp("학교생활경험", "현장실습"), /학점/);
assert.match(subtypeHelp("합격수기", "전문직 시험"), /세무사/);
assert.match(subtypeHelp("합격수기", "자격증 취득"), /재경관리사/);
assert.match(subtypeHelp("합격수기", "기타"), /합격 경험/);
assert.match(subtypeHelp("학교생활경험", "기타"), /학교생활/);

const handler = readFileSync(new URL("./aiHandler.js", import.meta.url), "utf8");
const openai = readFileSync(new URL("./aiOpenAI.js", import.meta.url), "utf8");
assert.match(handler, /ai_consent === "동의"/);
assert.match(handler, /hasReadySummary \? \(post\.ai_tags \|\| \[\]\) : result\.tags/);
assert.match(handler, /if \(!hasReadySummary\) \{\s*try \{\s*await writePost\(supabase, post, \{ ai_status: "failed" \}\)/);
assert.match(handler, /p_tags: patch\.ai_tags/);
assert.match(openai, /2~5개/);
assert.match(openai, /assertStructuredSummary/);
assert.match(handler, /payload\?\.ok !== true/);
assert.match(handler, /isStructuredSummary\(fresh\?\.ai_summary\)/);
assert.doesNotMatch(openai, /uniqueTags\(post\.tags\)/);

console.log("ai tests passed");
