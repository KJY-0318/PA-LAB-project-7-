import { collectMediaIds, isClientMediaId, isStoredMediaId, plainTextFromDoc, remapMediaIds, validateRichDoc } from "./richDoc.js";

export const SAVE_FIELDS = [
  { text: "content", doc: "contentDoc", column: "content_doc", payload: "content_doc" },
  { text: "preparationProcess", doc: "preparationDoc", column: "preparation_doc", payload: "preparation_doc" },
  { text: "difficulties", doc: "difficultiesDoc", column: "difficulties_doc", payload: "difficulties_doc" },
  { text: "adviceToJuniors", doc: "adviceDoc", column: "advice_doc", payload: "advice_doc" },
];

export function docsFromParts(parts) {
  return {
    contentDoc: parts?.docs?.contentDoc || null,
    preparationDoc: parts?.docs?.preparationDoc || null,
    difficultiesDoc: parts?.docs?.difficultiesDoc || null,
    adviceDoc: parts?.docs?.adviceDoc || null,
  };
}

export function mediaPlan(docs, uploaded = {}) {
  const ids = SAVE_FIELDS.flatMap((field) => collectMediaIds(docs[field.doc]));
  const unique = [...new Set(ids)];
  const pending = unique.filter((id) => isClientMediaId(id) && !uploaded[id]);
  const ready = unique.filter((id) => isStoredMediaId(id) || uploaded[id]);
  const invalid = unique.filter((id) => !isClientMediaId(id) && !isStoredMediaId(id) && !uploaded[id]);
  return { pending, ready, invalid, count: unique.length };
}

export function storedDocs(docs, uploaded = {}) {
  const next = {};
  for (const field of SAVE_FIELDS) {
    const mapped = remapMediaIds(docs[field.doc], uploaded);
    if (!mapped.ok) return { ok: false, errors: mapped.errors };
    const stored = validateRichDoc(mapped.doc, "stored");
    if (!stored.ok) return stored;
    next[field.doc] = stored.doc;
    next[field.text] = plainTextFromDoc(stored.doc);
  }
  return { ok: true, docs: next };
}

export function photoItemsFromDocs(docs, uploaded = {}) {
  const items = [];
  const seen = new Set();
  for (const field of SAVE_FIELDS) {
    const parsed = validateRichDoc(docs[field.doc], "draft");
    if (!parsed.ok) continue;
    const walk = (nodes) => {
      for (const node of nodes || []) {
        if (node.type === "image") {
          const raw = node.attrs?.mediaId;
          const id = uploaded[raw] || raw;
          if (isStoredMediaId(id) && !seen.has(id)) {
            seen.add(id);
            items.push({ id, caption: String(node.attrs?.caption || "").slice(0, 200) });
          }
        }
        if (node.content) walk(node.content);
      }
    };
    walk(parsed.doc.content);
  }
  return items;
}

export function inlinePhotoItems(docs, uploaded, attachmentIds) {
  const known = new Set(attachmentIds);
  const items = [];
  for (const field of SAVE_FIELDS) {
    for (const id of collectMediaIds(docs[field.doc])) {
      const storedId = uploaded[id] || id;
      if (!isStoredMediaId(storedId) || known.has(storedId)) continue;
      known.add(storedId);
      items.push({ id: storedId, caption: "" });
    }
  }
  return items;
}

export function approvalDocs(body, idMap = {}) {
  return storedDocs({
    contentDoc: body?.content_doc || plainDoc(body?.content),
    preparationDoc: body?.preparation_doc || plainDoc(body?.preparation_process),
    difficultiesDoc: body?.difficulties_doc || plainDoc(body?.difficulties),
    adviceDoc: body?.advice_doc || plainDoc(body?.advice_to_juniors),
  }, idMap);
}

function plainDoc(text) {
  const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
  return {
    version: 1,
    type: "doc",
    content: lines.map((line) => ({ type: "paragraph", content: line ? [{ type: "text", text: line }] : [] })),
  };
}

export function payloadDocs(stored) {
  const payload = {};
  for (const field of SAVE_FIELDS) {
    payload[field.text] = stored[field.text];
    payload[field.payload] = stored[field.doc];
  }
  return payload;
}
