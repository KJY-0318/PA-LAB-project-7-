import { mediaKey } from "./richDoc.js";
import { photoItemsFromDocs } from "./richSave.js";

export function catalogStatus(rows, error) {
  if (error) return "error";
  if (!Array.isArray(rows)) return "loading";
  if (!rows.length) return "empty";
  if (rows.every((row) => !row?.url)) return "error";
  return "ready";
}

export function photoSaveAllowed(status) {
  return status === "ready" || status === "empty";
}

export function keepMediaForSave(docs, catalogItems = []) {
  const items = photoItemsFromDocs(docs, {});
  const seen = new Set(items.map((item) => mediaKey(item.id)));
  for (const photo of catalogItems) {
    const id = String(photo?.id || "");
    if (!id || seen.has(mediaKey(id))) continue;
    seen.add(mediaKey(id));
    items.push({ id, caption: String(photo.caption || "").slice(0, 200) });
  }
  return items;
}
