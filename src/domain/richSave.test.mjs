import assert from "node:assert/strict";
import { plainToRichDoc } from "./tiptapDoc.js";
import { approvalDocs, mediaPlan, photoItemsFromDocs, storedDocs } from "./richSave.js";

const tmp = "tmp_0123456789abcdef";
const real = "11111111-1111-4111-8111-111111111111";
const doc = plainToRichDoc("경험");
doc.content[0].content.push({ type: "image", attrs: { mediaId: tmp, caption: "설명", width: 80 } });
const docs = {
  contentDoc: doc,
  preparationDoc: plainToRichDoc("준비"),
  difficultiesDoc: plainToRichDoc(""),
  adviceDoc: plainToRichDoc("조언"),
};
const plan = mediaPlan(docs, {});
assert.deepEqual(plan.pending, [tmp]);
assert.equal(plan.count, 1);
const again = mediaPlan(docs, { [tmp]: real });
assert.deepEqual(again.pending, []);
const saved = storedDocs(docs, { [tmp]: real });
assert.equal(saved.ok, true);
assert.equal(saved.docs.content.includes("경험") || saved.docs.contentDoc.content[0].content[0].text === "경험", true);
assert.equal(JSON.stringify(saved.docs).includes(tmp), false);
assert.equal(JSON.stringify(saved.docs).includes(real), true);
assert.equal(saved.docs.preparationProcess, "준비");
const blocked = storedDocs(docs, {});
assert.equal(blocked.ok, false);

const oldId = "22222222-2222-4222-8222-222222222222";
const newId = "33333333-3333-4333-8333-333333333333";
const revisionBody = {
  content: "경험",
  content_doc: {
    version: 1,
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "경험" }, { type: "image", attrs: { mediaId: oldId, caption: "현장", width: 60 } }] }],
  },
};
const approved = approvalDocs(revisionBody, { [oldId]: newId });
assert.equal(approved.ok, true);
assert.equal(JSON.stringify(approved.docs.contentDoc).includes(newId), true);
assert.equal(JSON.stringify(approved.docs.contentDoc).includes(oldId), false);
assert.equal(approved.docs.contentDoc.content[0].content[1].attrs.caption, "현장");
assert.equal(approved.docs.contentDoc.content[0].content[1].attrs.width, 60);
assert.deepEqual(photoItemsFromDocs(approved.docs, {}), [{ id: newId, caption: "현장" }]);
const rejected = approvalDocs({ content: "공개본", content_doc: revisionBody.content_doc }, {});
assert.equal(rejected.ok, true);
assert.equal(rejected.docs.content, "경험");

console.log("rich save tests passed");
