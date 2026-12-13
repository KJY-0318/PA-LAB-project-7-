import { collectMediaIds, isClientMediaId, isStoredMediaId, plainTextFromDoc, validateRichDoc } from "./richDoc.js";

export const WRITING_SECTIONS = [
  { key: "content", field: "content", title: "경험 내용", required: true, hint: "어떤 경험이었는지 적어 주세요. 이 항목은 필수입니다." },
  { key: "preparation", field: "preparationProcess", title: "준비 과정", required: false, hint: "어떻게 준비했는지 적어도 됩니다. 비워 두어도 됩니다." },
  { key: "difficulties", field: "difficulties", title: "어려웠던 점", required: false, hint: "막혔던 부분과 어떻게 넘겼는지 적어도 됩니다." },
  { key: "advice", field: "adviceToJuniors", title: "후배에게 전하는 말", required: false, hint: "같은 경험을 준비하는 후배에게 남길 말을 적어도 됩니다." },
];

const FONT_SIZES = new Set(["16px", "18px", "20px"]);
const COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function plainToRichDoc(text) {
  const lines = String(text ?? "").replace(/\r\n/g, "\n").split("\n");
  return {
    version: 1,
    type: "doc",
    content: (lines.length ? lines : [""]).map((line) => ({
      type: "paragraph",
      content: line ? [{ type: "text", text: line }] : [],
    })),
  };
}

export function richDocToTiptap(doc) {
  const parsed = validateRichDoc(doc, "draft");
  const source = parsed.ok ? parsed.doc : plainToRichDoc("");
  return { type: "doc", content: source.content };
}

function cleanMarks(marks) {
  if (!Array.isArray(marks)) return [];
  const next = [];
  for (const mark of marks) {
    if (!mark || typeof mark !== "object") continue;
    if (mark.type === "bold" || mark.type === "italic" || mark.type === "underline") {
      next.push({ type: mark.type });
      continue;
    }
    if (mark.type !== "textStyle") continue;
    const attrs = {};
    if (COLOR.test(mark.attrs?.color || "")) attrs.color = mark.attrs.color;
    if (FONT_SIZES.has(mark.attrs?.fontSize)) attrs.fontSize = mark.attrs.fontSize;
    if (attrs.color || attrs.fontSize) next.push({ type: "textStyle", attrs });
  }
  return next;
}

function cleanImage(node) {
  const mediaId = String(node.attrs?.mediaId || "");
  if (!isStoredMediaId(mediaId) && !isClientMediaId(mediaId)) return null;
  const caption = String(node.attrs?.caption || "").slice(0, 200);
  const rawWidth = Number(node.attrs?.width ?? 100);
  const width = Number.isInteger(rawWidth) ? Math.min(100, Math.max(30, rawWidth)) : 100;
  return { type: "image", attrs: { mediaId, caption, width } };
}

function cleanInline(nodes) {
  const next = [];
  for (const node of nodes || []) {
    if (!node || typeof node !== "object") continue;
    if (node.type === "text" && typeof node.text === "string") {
      const marks = cleanMarks(node.marks);
      next.push(marks.length ? { type: "text", text: node.text, marks } : { type: "text", text: node.text });
      continue;
    }
    if (node.type === "hardBreak") next.push({ type: "hardBreak" });
    if (node.type === "image") {
      const image = cleanImage(node);
      if (image) next.push(image);
    }
  }
  return next;
}

function cleanBlocks(nodes) {
  const next = [];
  for (const node of nodes || []) {
    if (!node || typeof node !== "object") continue;
    if (node.type === "paragraph") {
      next.push({ type: "paragraph", content: cleanInline(node.content) });
      continue;
    }
    if (node.type === "heading") {
      const level = Number(node.attrs?.level) === 3 ? 3 : 2;
      next.push({ type: "heading", attrs: { level }, content: cleanInline(node.content) });
      continue;
    }
    if (node.type === "bulletList" || node.type === "orderedList") {
      const items = (node.content || [])
        .filter((item) => item?.type === "listItem")
        .map((item) => ({ type: "listItem", content: cleanBlocks(item.content).filter((block) => block.type === "paragraph" || block.type === "heading") }));
      if (items.length) next.push({ type: node.type, content: items });
      continue;
    }
    if (node.type === "image") {
      const image = cleanImage(node);
      if (image) next.push({ type: "paragraph", content: [image] });
      continue;
    }
    if (node.type === "text" || node.type === "hardBreak") {
      next.push({ type: "paragraph", content: cleanInline([node]) });
    }
  }
  return next.length ? next : [{ type: "paragraph", content: [] }];
}

export function tiptapToRichDoc(json) {
  if (!json || json.type !== "doc" || !Array.isArray(json.content)) {
    return { ok: false, errors: ["문서가 없습니다."] };
  }
  return validateRichDoc({ version: 1, type: "doc", content: cleanBlocks(json.content) }, "draft");
}

export function docNeedsRichStorage(doc) {
  const parsed = validateRichDoc(doc, "draft");
  if (!parsed.ok) return true;
  function walk(nodes) {
    for (const node of nodes || []) {
      if (node.type === "image" || node.type === "heading" || node.type === "bulletList" || node.type === "orderedList") return true;
      if (node.marks?.length) return true;
      if (node.content && walk(node.content)) return true;
    }
    return false;
  }
  return walk(parsed.doc.content);
}

export function editorStateFromText(text) {
  const doc = plainToRichDoc(text);
  return { doc, text: plainTextFromDoc(doc), tiptap: richDocToTiptap(doc) };
}

export function isRichTextEmpty(text) {
  return !String(text ?? "").trim();
}

export function unifiedFromFields(fields = {}, docs = {}) {
  const stored = {
    content: docs.contentDoc || docs.content_doc,
    preparationProcess: docs.preparationDoc || docs.preparation_doc,
    difficulties: docs.difficultiesDoc || docs.difficulties_doc,
    adviceToJuniors: docs.adviceDoc || docs.advice_doc,
  };
  return {
    type: "doc",
    content: WRITING_SECTIONS.map((section) => {
      const parsed = stored[section.field] ? validateRichDoc(stored[section.field], "draft") : { ok: false };
      const content = parsed.ok ? parsed.doc.content : richDocToTiptap(plainToRichDoc(fields[section.field] || "")).content;
      return { type: "writingSection", attrs: { sectionKey: section.key }, content };
    }),
  };
}

export function splitUnified(json) {
  const byKey = new Map();
  for (const node of json?.content || []) {
    if (node?.type === "writingSection" && node.attrs?.sectionKey) byKey.set(node.attrs.sectionKey, node.content);
  }
  const sections = {};
  let blocksSave = false;
  let imageCount = 0;
  for (const section of WRITING_SECTIONS) {
    const parsed = tiptapToRichDoc({ type: "doc", content: byKey.get(section.key) || [{ type: "paragraph", content: [] }] });
    const doc = parsed.ok ? parsed.doc : plainToRichDoc("");
    imageCount += collectMediaIds(doc).length;
    const rich = docNeedsRichStorage(doc);
    blocksSave = blocksSave || rich;
    sections[section.field] = { text: plainTextFromDoc(doc), doc, blocksSave: rich };
  }
  const order = (json?.content || []).filter((node) => node?.type === "writingSection").map((node) => node.attrs?.sectionKey);
  const intact = order.join(",") === WRITING_SECTIONS.map((section) => section.key).join(",");
  return { sections, blocksSave, imageCount, intact };
}
