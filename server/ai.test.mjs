import assert from "node:assert/strict";
import { stripPersonalInfo } from "./aiSanitize.js";
import { uniqueTags, validateAiPayload } from "./aiValidate.js";

assert.equal(stripPersonalInfo("문의 test@gachon.ac.kr 010-1234-5678").includes("[이메일]"), true);
assert.equal(stripPersonalInfo("010-1234-5678").includes("[연락처]"), true);

const parsed = validateAiPayload({
  summary: ["합격 분야는 공무원이다.", "준비 과정을 기록했다.", "시간 관리를 조언한다."],
  tags: ["공무원", "공무원시험", "NCS", "자격증", "ncs"],
});
assert.equal(parsed.summary.length, 3);
assert.deepEqual(uniqueTags(parsed.tags).slice(0, 3).length >= 3, true);
assert.ok(!parsed.tags.includes("공무원시험") || parsed.tags.includes("공무원"));

let threw = false;
try {
  validateAiPayload({ summary: ["한 줄"], tags: ["a"] });
} catch {
  threw = true;
}
assert.equal(threw, true);

console.log("ai tests passed");
