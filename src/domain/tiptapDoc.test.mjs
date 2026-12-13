import assert from "node:assert/strict";
import { plainTextFromDoc } from "./richDoc.js";
import { docNeedsRichStorage, editorStateFromText, isRichTextEmpty, plainToRichDoc, richDocToTiptap, splitUnified, tiptapToRichDoc, unifiedFromFields } from "./tiptapDoc.js";
import { createClientMediaId, localImageError, photoBudgetError } from "./editorPhotos.js";

const loaded = editorStateFromText("첫 줄\n둘째 줄");
assert.equal(plainTextFromDoc(loaded.doc), "첫 줄\n둘째 줄");
assert.equal(isRichTextEmpty("  \n"), true);
assert.equal(isRichTextEmpty("가나다"), false);

const marked = tiptapToRichDoc({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "한글", marks: [{ type: "bold" }, { type: "textStyle", attrs: { color: "#1558b0", fontSize: "20px", href: "javascript:alert(1)" } }] },
      ],
    },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "소제목" }] },
    { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "항목" }] }] }] },
  ],
});
assert.equal(marked.ok, true);
assert.equal(JSON.stringify(marked.doc).includes("javascript"), false);
assert.equal(JSON.stringify(marked.doc).includes("href"), false);
assert.equal(plainTextFromDoc(marked.doc).includes("한글"), true);

const hostile = tiptapToRichDoc({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "남김" }] },
    { type: "image", attrs: { src: "https://evil.example/a.jpg" } },
    { type: "codeBlock", content: [{ type: "text", text: "<script>alert(1)</script>" }] },
  ],
});
assert.equal(hostile.ok, true);
assert.equal(JSON.stringify(hostile.doc).includes("evil.example"), false);
assert.equal(JSON.stringify(hostile.doc).includes("script"), false);
assert.equal(plainTextFromDoc(hostile.doc), "남김");

const round = tiptapToRichDoc(richDocToTiptap(plainToRichDoc("가\n나")));
assert.equal(round.ok, true);
assert.equal(plainTextFromDoc(round.doc), "가\n나");

const mediaId = createClientMediaId();
assert.equal(mediaId.startsWith("tmp_"), true);
const photo = tiptapToRichDoc({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "앞" }] },
    { type: "image", attrs: { mediaId, caption: "설명", width: 40, src: "blob:local", url: "data:image/png;base64,aaaa" } },
    { type: "paragraph", content: [{ type: "text", text: "뒤" }] },
  ],
});
assert.equal(photo.ok, true);
assert.equal(JSON.stringify(photo.doc).includes("blob:"), false);
assert.equal(JSON.stringify(photo.doc).includes("base64"), false);
assert.equal(photo.doc.content[1].content[0].attrs.mediaId, mediaId);
assert.equal(photo.doc.content[1].content[0].attrs.width, 40);
assert.equal(plainTextFromDoc(photo.doc), "앞\n\n뒤");
assert.equal(docNeedsRichStorage(photo.doc), true);
assert.equal(docNeedsRichStorage(plainToRichDoc("일반")), false);
assert.equal(photoBudgetError(10, 1).includes("10"), true);
assert.equal(localImageError({ size: 10 }, new Uint8Array([0, 1, 2]), 1).includes("JPG"), true);

const unified = unifiedFromFields({ content: "경험", preparationProcess: "준비\n다음", difficulties: "", adviceToJuniors: "조언" });
const parts = splitUnified(unified);
assert.equal(parts.intact, true);
assert.equal(parts.sections.content.text, "경험");
assert.equal(parts.sections.preparationProcess.text, "준비\n다음");
assert.equal(parts.sections.difficulties.text, "");
assert.equal(parts.sections.adviceToJuniors.text, "조언");
assert.equal(parts.blocksSave, false);
const mixed = splitUnified({
  type: "doc",
  content: [
    { type: "writingSection", attrs: { sectionKey: "advice" }, content: [{ type: "paragraph", content: [{ type: "text", text: "바뀜" }] }] },
    ...unified.content.slice(1),
  ],
});
assert.equal(mixed.intact, false);
assert.equal(mixed.sections.content.text, "");
assert.equal(mixed.sections.adviceToJuniors.text, "조언");

console.log("tiptap doc tests passed");
