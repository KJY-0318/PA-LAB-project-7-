import assert from "node:assert/strict";
import { catalogStatus, keepMediaForSave, photoSaveAllowed } from "./photoCatalog.js";
import { plainToRichDoc } from "./tiptapDoc.js";

assert.equal(catalogStatus(undefined), "loading");
assert.equal(catalogStatus([]), "empty");
assert.equal(catalogStatus([{ id: "1" }]), "error");
assert.equal(catalogStatus([{ id: "1", url: "https://signed.example/a" }]), "ready");
assert.equal(catalogStatus([], "fail"), "error");
assert.equal(photoSaveAllowed("ready"), true);
assert.equal(photoSaveAllowed("empty"), true);
assert.equal(photoSaveAllowed("loading"), false);
assert.equal(photoSaveAllowed("error"), false);

const galleryId = "11111111-1111-4111-8111-111111111111";
const inlineId = "22222222-2222-4222-8222-222222222222";
const doc = plainToRichDoc("본문");
doc.content[0].content.push({ type: "image", attrs: { mediaId: inlineId, caption: "본문", width: 100 } });
const kept = keepMediaForSave({
  contentDoc: doc,
  preparationDoc: plainToRichDoc(""),
  difficultiesDoc: plainToRichDoc(""),
  adviceDoc: plainToRichDoc(""),
}, [{ id: galleryId, caption: "첨부" }, { id: inlineId, caption: "무시" }]);
assert.equal(kept.some((item) => item.id === inlineId), true);
assert.equal(kept.some((item) => item.id === galleryId), true);
assert.equal(kept.filter((item) => item.id === inlineId).length, 1);

console.log("photo catalog tests passed");
