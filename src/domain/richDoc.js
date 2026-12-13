export const RICH_DOC_VERSION = 1;

export const RICH_SECTIONS = [
  { key: "contentDoc", column: "content_doc", textKey: "content", textColumn: "content" },
  { key: "preparationDoc", column: "preparation_doc", textKey: "preparationProcess", textColumn: "preparation_process" },
  { key: "difficultiesDoc", column: "difficulties_doc", textKey: "difficulties", textColumn: "difficulties" },
  { key: "adviceDoc", column: "advice_doc", textKey: "adviceToJuniors", textColumn: "advice_to_juniors" },
];

const STORED_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CLIENT_ID = /^tmp_[A-Za-z0-9_-]{8,64}$/;
const COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const FONT_SIZES = new Set(["16px", "18px", "20px"]);
const MARKS = new Set(["bold", "italic", "underline"]);
const BLOCKS = new Set(["paragraph", "heading", "bulletList", "orderedList", "listItem"]);

export function isStoredMediaId(id) {
  return STORED_ID.test(String(id || ""));
}

export function isClientMediaId(id) {
  return CLIENT_ID.test(String(id || ""));
}

function fail(errors, message) {
  errors.push(message);
  return null;
}

function allowedKeys(node, keys, errors) {
  const extra = Object.keys(node).filter((key) => !keys.includes(key));
  if (extra.length) return fail(errors, `허용되지 않은 필드: ${extra.join(", ")}`);
  return true;
}

function readMarks(marks, errors, mode) {
  if (marks == null) return [];
  if (!Array.isArray(marks) || marks.length > 4) return fail(errors, "서식 표시가 올바르지 않습니다.");
  const next = [];
  for (const mark of marks) {
    if (!mark || typeof mark !== "object" || Array.isArray(mark)) return fail(errors, "서식 표시가 올바르지 않습니다.");
    if (mark.type === "textStyle") {
      if (!allowedKeys(mark, ["type", "attrs"], errors)) return null;
      const attrs = mark.attrs || {};
      if (!attrs || typeof attrs !== "object" || !allowedKeys(attrs, ["color", "fontSize"], errors)) return null;
      const clean = {};
      if (attrs.color != null) {
        if (!COLOR.test(attrs.color)) return fail(errors, "글자 색상이 허용 범위를 벗어났습니다.");
        clean.color = attrs.color;
      }
      if (attrs.fontSize != null) {
        if (!FONT_SIZES.has(attrs.fontSize)) return fail(errors, "글자 크기가 허용 범위를 벗어났습니다.");
        clean.fontSize = attrs.fontSize;
      }
      if (!clean.color && !clean.fontSize) return fail(errors, "글자 서식 값이 없습니다.");
      next.push({ type: "textStyle", attrs: clean });
      continue;
    }
    if (!MARKS.has(mark.type) || !allowedKeys(mark, ["type"], errors)) return fail(errors, "허용되지 않은 서식입니다.");
    next.push({ type: mark.type });
  }
  void mode;
  return next;
}

function readInline(nodes, errors, mode) {
  if (nodes == null) return [];
  if (!Array.isArray(nodes)) return fail(errors, "문단 구조가 올바르지 않습니다.");
  const next = [];
  for (const node of nodes) {
    if (!node || typeof node !== "object") return fail(errors, "문단 구조가 올바르지 않습니다.");
    if (node.type === "text") {
      if (!allowedKeys(node, ["type", "text", "marks"], errors)) return null;
      if (typeof node.text !== "string" || node.text.length > 20000) return fail(errors, "텍스트가 올바르지 않습니다.");
      const marks = readMarks(node.marks, errors, mode);
      if (!marks) return null;
      next.push(marks.length ? { type: "text", text: node.text, marks } : { type: "text", text: node.text });
      continue;
    }
    if (node.type === "hardBreak") {
      if (!allowedKeys(node, ["type"], errors)) return null;
      next.push({ type: "hardBreak" });
      continue;
    }
    if (node.type === "image") {
      const image = readImage(node, errors, mode);
      if (!image) return null;
      next.push(image);
      continue;
    }
    return fail(errors, "허용되지 않은 내용입니다.");
  }
  return next;
}

function readImage(node, errors, mode) {
  if (!allowedKeys(node, ["type", "attrs"], errors)) return null;
  const attrs = node.attrs;
  if (!attrs || typeof attrs !== "object" || !allowedKeys(attrs, ["mediaId", "caption", "width"], errors)) return null;
  if (typeof attrs.mediaId !== "string") return fail(errors, "사진 정보가 올바르지 않습니다.");
  const mediaId = attrs.mediaId;
  const stored = isStoredMediaId(mediaId);
  const client = mode === "draft" && isClientMediaId(mediaId);
  if (!stored && !client) return fail(errors, "사진 정보가 올바르지 않습니다.");
  const caption = attrs.caption == null ? "" : String(attrs.caption);
  if (caption.length > 200) return fail(errors, "사진 설명이 너무 깁니다.");
  const width = attrs.width == null ? 100 : Number(attrs.width);
  if (!Number.isInteger(width) || width < 30 || width > 100) return fail(errors, "사진 너비가 허용 범위를 벗어났습니다.");
  return { type: "image", attrs: { mediaId, caption, width } };
}

function readBlocks(nodes, errors, mode, depth) {
  if (!Array.isArray(nodes)) return fail(errors, "문서 구조가 올바르지 않습니다.");
  if (depth > 6) return fail(errors, "문서 중첩이 너무 깊습니다.");
  const next = [];
  for (const node of nodes) {
    if (!node || typeof node !== "object" || typeof node.type !== "string") return fail(errors, "문서 구조가 올바르지 않습니다.");
    if (node.type === "paragraph") {
      if (!allowedKeys(node, ["type", "content"], errors)) return null;
      const content = readInline(node.content, errors, mode);
      if (!content) return null;
      next.push({ type: "paragraph", content });
      continue;
    }
    if (node.type === "heading") {
      if (!allowedKeys(node, ["type", "attrs", "content"], errors)) return null;
      const level = Number(node.attrs?.level);
      if (!allowedKeys(node.attrs || {}, ["level"], errors) || (level !== 2 && level !== 3)) return fail(errors, "소제목 단계가 올바르지 않습니다.");
      const content = readInline(node.content, errors, mode);
      if (!content) return null;
      next.push({ type: "heading", attrs: { level }, content });
      continue;
    }
    if (node.type === "bulletList" || node.type === "orderedList") {
      if (!allowedKeys(node, ["type", "content"], errors)) return null;
      if (!Array.isArray(node.content) || node.content.some((item) => item?.type !== "listItem")) return fail(errors, "목록 구조가 올바르지 않습니다.");
      const content = readBlocks(node.content, errors, mode, depth + 1);
      if (!content) return null;
      next.push({ type: node.type, content });
      continue;
    }
    if (node.type === "listItem") {
      if (!allowedKeys(node, ["type", "content"], errors)) return null;
      const content = readBlocks(node.content, errors, mode, depth + 1);
      if (!content || content.some((item) => !BLOCKS.has(item.type) || item.type === "listItem")) return fail(errors, "목록 항목이 올바르지 않습니다.");
      next.push({ type: "listItem", content });
      continue;
    }
    return fail(errors, "허용되지 않은 블록입니다.");
  }
  return next;
}

export function validateRichDoc(input, mode = "stored") {
  const errors = [];
  if (input == null || input === "") return { ok: false, errors: ["문서가 없습니다."] };
  if (typeof input !== "object" || Array.isArray(input)) return { ok: false, errors: ["문서 형식이 올바르지 않습니다."] };
  if (!allowedKeys(input, ["version", "type", "content"], errors)) return { ok: false, errors };
  if (input.version !== RICH_DOC_VERSION || input.type !== "doc") return { ok: false, errors: ["지원하지 않는 문서 버전입니다."] };
  const content = readBlocks(input.content, errors, mode, 0);
  if (!content) return { ok: false, errors };
  return { ok: true, doc: { version: RICH_DOC_VERSION, type: "doc", content }, errors: [] };
}

function textOf(nodes, parts) {
  for (const node of nodes || []) {
    if (node.type === "text") parts.push(node.text);
    else if (node.type === "hardBreak") parts.push("\n");
    else if (node.type === "image") continue;
    else if (node.content) {
      textOf(node.content, parts);
      if (node.type === "paragraph" || node.type === "heading" || node.type === "listItem") parts.push("\n");
    }
  }
}

export function plainTextFromDoc(doc) {
  const parsed = validateRichDoc(doc, "draft");
  if (!parsed.ok) return "";
  const parts = [];
  textOf(parsed.doc.content, parts);
  return parts.join("").replace(/\n{3,}/g, "\n\n").trim();
}

export function collectMediaIds(doc) {
  const parsed = validateRichDoc(doc, "draft");
  if (!parsed.ok) return [];
  const ids = [];
  function walk(nodes) {
    for (const node of nodes || []) {
      if (node.type === "image") ids.push(node.attrs.mediaId);
      if (node.content) walk(node.content);
    }
  }
  walk(parsed.doc.content);
  return ids;
}

export function remapMediaIds(doc, idMap) {
  const parsed = validateRichDoc(doc, "draft");
  if (!parsed.ok) return parsed;
  function walk(nodes) {
    return nodes.map((node) => {
      if (node.type === "image") {
        const next = idMap[node.attrs.mediaId] || node.attrs.mediaId;
        return { ...node, attrs: { ...node.attrs, mediaId: next } };
      }
      if (!node.content) return node;
      return { ...node, content: walk(node.content) };
    });
  }
  return { ok: true, doc: { ...parsed.doc, content: walk(parsed.doc.content) }, errors: [] };
}

export function mediaKey(id) {
  return String(id || "").toLowerCase();
}

export function findPhotoByMediaId(photos, mediaId) {
  const wanted = mediaKey(mediaId);
  if (!wanted) return null;
  return (photos || []).find((item) => item?.url && mediaKey(item.id || item.mediaId) === wanted) || null;
}

export function galleryPhotosFor(photos, docs) {
  const used = new Set();
  for (const doc of docs || []) {
    for (const id of collectMediaIds(doc)) used.add(id);
  }
  if (!used.size) return photos || [];
  return (photos || []).filter((photo) => !used.has(photo.id));
}
