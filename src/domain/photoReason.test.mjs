import assert from "node:assert/strict";
import { catalogHttpReason, classifyPhotoNode, photoPlaceholder } from "./photoReason.js";

assert.equal(catalogHttpReason(403, "forbidden", ""), "forbidden");
assert.equal(catalogHttpReason(502, "sign_failed", ""), "sign");
assert.equal(catalogHttpReason(502, "file_missing", ""), "missing");
assert.equal(catalogHttpReason(500, "missing_server_storage", ""), "catalog");

assert.equal(classifyPhotoNode({ status: "loading", mediaId: "a" }), "loading");
assert.equal(classifyPhotoNode({ status: "ready", file: { url: "https://signed.example/a" }, mediaId: "a" }), "");
assert.equal(classifyPhotoNode({ status: "error", reason: "catalog", mediaId: "a" }), "catalog");
assert.equal(classifyPhotoNode({
  status: "ready",
  photos: [{ id: "11111111-1111-4111-8111-111111111111", url: "https://signed.example/a" }],
  mediaId: "22222222-2222-4222-8222-222222222222",
}), "mismatch");
assert.equal(classifyPhotoNode({
  status: "ready",
  photos: [{ id: "11111111-1111-4111-8111-111111111111" }],
  mediaId: "11111111-1111-4111-8111-111111111111",
}), "sign");
assert.equal(classifyPhotoNode({ status: "ready", imgFailed: true, mediaId: "a", file: { url: "https://x" } }), "request");
assert.equal(photoPlaceholder("mismatch", { dev: true }).includes("ID"), true);
assert.equal(photoPlaceholder("mismatch").includes("다시 불러오기"), true);
assert.equal(photoPlaceholder("sign").includes("주소 발급"), false);

console.log("photo reason tests passed");
