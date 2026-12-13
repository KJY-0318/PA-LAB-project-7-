import { isClientMediaId } from "./richDoc.js";
import { MAX_PHOTOS, photoAcceptError, sniffImageMime } from "../lib/mediaRules.js";

export function createClientMediaId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const body = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `tmp_${body}`;
}

export function localImageError(file, head, count) {
  return photoAcceptError({
    mime: sniffImageMime(head),
    size: file?.size,
    count,
  });
}

export function photoBudgetError(used, adding = 1) {
  if (used + adding > MAX_PHOTOS) return `사진은 게시글당 ${MAX_PHOTOS}장까지 첨부할 수 있습니다.`;
  return "";
}

export function isKeptMediaId(id) {
  return isClientMediaId(id);
}
