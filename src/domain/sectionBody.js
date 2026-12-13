import { galleryPhotosFor, validateRichDoc } from "./richDoc.js";

export function storedSection(doc) {
  if (doc == null || doc === "") return null;
  const parsed = validateRichDoc(doc, "stored");
  return parsed.ok ? parsed.doc : null;
}

export function sectionVisible(text, doc) {
  return Boolean(String(text || "").trim() || storedSection(doc));
}

export function galleryWithoutPlacedPhotos(photos, docs) {
  const present = (docs || []).filter(Boolean);
  if (!present.length) return photos || [];
  return galleryPhotosFor(photos, present);
}
