import test from "node:test";
import assert from "node:assert/strict";
import { editorKeyboardInset } from "./editorKeyboard.js";

test("no extra editor space at rest, on blur, desktop or browser zoom", () => {
  assert.equal(editorKeyboardInset(true, true, 1261, {height:1261,scale:1}), 0);
  assert.equal(editorKeyboardInset(false, true, 844, {height:510}), 0);
  assert.equal(editorKeyboardInset(true, false, 844, {height:510}), 0);
  assert.equal(editorKeyboardInset(true, true, 844, {height:422,scale:2}), 0);
  assert.equal(editorKeyboardInset(true, true, 844, {height:780}), 0);
  assert.equal(editorKeyboardInset(true, true, 844, null), 0);
});

test("only compensate the area covered by the keyboard and reset on close", () => {
  assert.deepEqual([844,510,490,844].map(height => editorKeyboardInset(true,true,844,{height,scale:1})), [0,334,354,0]);
  assert.equal(editorKeyboardInset(true,true,510,{height:510}),0);
});
