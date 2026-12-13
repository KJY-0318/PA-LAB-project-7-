import assert from "node:assert/strict";
import { collectMediaIds, findPhotoByMediaId, galleryPhotosFor, isClientMediaId, plainTextFromDoc, remapMediaIds, validateRichDoc } from "./richDoc.js";
import { galleryWithoutPlacedPhotos, storedSection } from "./sectionBody.js";

const mediaId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";

const doc = {
  version: 1,
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "첫째 줄", marks: [{ type: "bold" }, { type: "italic" }, { type: "underline" }] },
        { type: "hardBreak" },
        { type: "text", text: "둘째 줄", marks: [{ type: "textStyle", attrs: { color: "#1558b0", fontSize: "18px" } }] },
      ],
    },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "준비" }] },
    { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "항목" }] }] }] },
    { type: "paragraph", content: [{ type: "image", attrs: { mediaId, caption: "설명", width: 60 } }] },
  ],
};

const parsed = validateRichDoc(doc);
assert.equal(parsed.ok, true);
assert.equal(plainTextFromDoc(doc).includes("첫째 줄"), true);
assert.equal(plainTextFromDoc(doc).includes("둘째 줄"), true);
assert.equal(plainTextFromDoc(doc).includes(mediaId), false);
assert.deepEqual(collectMediaIds(doc), [mediaId]);
assert.equal(findPhotoByMediaId([{ id: mediaId.toUpperCase(), url: "https://signed.example/a" }], mediaId)?.url, "https://signed.example/a");
assert.equal(findPhotoByMediaId([{ id: mediaId }], mediaId), null);

assert.equal(storedSection(null), null);
assert.equal(storedSection(""), null);
const legacyPhotos = [{ id: mediaId, url: "https://signed.example/a" }];
assert.deepEqual(galleryWithoutPlacedPhotos(legacyPhotos, [null]), legacyPhotos);
assert.deepEqual(galleryWithoutPlacedPhotos(legacyPhotos, [parsed.doc]).map((item) => item.id), []);
assert.deepEqual(galleryPhotosFor([{ id: otherId }, { id: mediaId }], [doc]).map((item) => item.id), [otherId]);

assert.equal(validateRichDoc({ ...doc, content: [{ type: "paragraph", content: [{ type: "text", text: "<script>alert(1)</script>" }] }] }).ok, true);
assert.equal(validateRichDoc({ version: 1, type: "doc", content: [{ type: "html", html: "<script>alert(1)</script>" }] }).ok, false);
assert.equal(validateRichDoc({ version: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "image", attrs: { mediaId, src: "https://evil.example/a.jpg", width: 100 } }] }] }).ok, false);
assert.equal(validateRichDoc({ version: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }] }).ok, false);
assert.equal(validateRichDoc({ version: 2, type: "doc", content: [] }).ok, false);
assert.equal(validateRichDoc({ version: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a", marks: [{ type: "textStyle", attrs: { fontSize: "64px" } }] }] }] }).ok, false);

const clientDoc = { version: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "image", attrs: { mediaId: "tmp_draftphoto", width: 100 } }] }] };
assert.equal(isClientMediaId("tmp_draftphoto"), true);
assert.equal(validateRichDoc(clientDoc, "stored").ok, false);
assert.equal(validateRichDoc(clientDoc, "draft").ok, true);
assert.equal(validateRichDoc({ version: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "image", attrs: { mediaId: "not-an-id", width: 100 } }] }] }).ok, false);
assert.equal(validateRichDoc({ version: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "image", attrs: { caption: "", width: 100 } }] }] }).ok, false);
assert.equal(validateRichDoc({ version: 1, type: "doc", content: [{ type: "paragraph", content: [{ type: "image", attrs: { mediaId: null, caption: "", width: 100 } }] }] }).ok, false);

const moved = remapMediaIds(clientDoc, { tmp_draftphoto: otherId });
assert.equal(moved.ok, true);
assert.deepEqual(collectMediaIds(moved.doc), [otherId]);
assert.equal(validateRichDoc(moved.doc, "stored").ok, true);

console.log("rich doc tests passed");
