import assert from "node:assert/strict";
import { commentBodyError, normalizeCommentBody } from "./commentRules.js";

assert.equal(commentBodyError("   "), "댓글 내용을 입력해 주세요.");
assert.equal(commentBodyError("a".repeat(1001)), "댓글은 1000자까지 작성할 수 있습니다.");
assert.equal(commentBodyError("  안녕하세요  "), "");
assert.equal(normalizeCommentBody("  안녕하세요  "), "안녕하세요");
console.log("commentRules ok");
