import assert from "node:assert/strict";
import { draftKey } from "./draftStore.js";

assert.equal(draftKey("", "post"), "");
assert.equal(draftKey("user-a", ""), "user-a:new");
assert.equal(draftKey("user-a", "post-1"), "user-a:post-1");
assert.notEqual(draftKey("user-a", "post-1"), draftKey("user-b", "post-1"));
assert.notEqual(draftKey("user-a", ""), draftKey("user-a", "post-1"));

console.log("draft keys ok");
