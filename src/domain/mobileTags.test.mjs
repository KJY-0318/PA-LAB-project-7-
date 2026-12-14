import assert from "node:assert/strict";
import { mobileTagLimit, popularTagPool, tagsForCollapsedRow, visibleTagCount } from "./mobileTags.js";

const tags = ["a", "b", "c", "d", "e", "f"];

assert.equal(mobileTagLimit(320), 3);
assert.equal(mobileTagLimit(400), 4);
assert.equal(mobileTagLimit(600), 5);
assert.equal(mobileTagLimit(800), Number.POSITIVE_INFINITY);
assert.deepEqual(tagsForCollapsedRow(tags, 3, ""), ["a", "b", "c"]);
assert.deepEqual(tagsForCollapsedRow(tags, 3, "f"), ["f", "a", "b"]);
assert.deepEqual(tagsForCollapsedRow(tags, 3, "b"), ["a", "b", "c"]);

const ranked = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"];
assert.equal(popularTagPool(ranked).length, 10);
assert.equal(popularTagPool(ranked)[0], "1");
assert.equal(popularTagPool(ranked).includes("11"), false);
assert.deepEqual(popularTagPool(["a", "b"]), ["a", "b"]);
assert.deepEqual(popularTagPool(null), []);

assert.equal(visibleTagCount([40, 40, 40], 80, 8), 1);
assert.equal(visibleTagCount([40, 40, 40], 88, 8), 2);
assert.equal(visibleTagCount([40, 40], 200, 8), 2);
assert.equal(visibleTagCount([80], 40, 8), 0);

console.log("mobile tags ok");
