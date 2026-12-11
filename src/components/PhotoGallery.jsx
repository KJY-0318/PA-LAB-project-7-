import { useState } from "react";

export function PhotoGallery({ photos }) {
  const items = (photos || []).filter((photo) => photo.url);
  const [open, setOpen] = useState(-1);
  if (!items.length) return null;
  const current = open >= 0 ? items[open] : null;
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map((photo, index) => (
          <figure key={photo.id || photo.url} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <button type="button" className="block w-full" onClick={() => setOpen(index)}>
              <img src={photo.url} alt={photo.caption || "첨부 사진"} loading="lazy" className="aspect-[4/3] w-full object-cover" />
            </button>
            {photo.caption ? <figcaption className="px-3 py-2 text-sm leading-[1.6] text-slate-700">{photo.caption}</figcaption> : null}
          </figure>
        ))}
      </div>
      {current ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/80 p-4" role="dialog" aria-modal="true">
          <button type="button" className="absolute right-4 top-4 rounded-md bg-white px-3 py-2 text-sm text-navy-900" onClick={() => setOpen(-1)}>
            닫기
          </button>
          {open > 0 ? (
            <button type="button" className="absolute left-4 rounded-md bg-white px-3 py-2 text-sm" onClick={() => setOpen(open - 1)}>이전</button>
          ) : null}
          <figure className="max-h-full max-w-4xl">
            <img src={current.url} alt={current.caption || "확대 사진"} className="max-h-[80vh] w-full object-contain" />
            {current.caption ? <figcaption className="mt-3 text-center text-sm text-white">{current.caption}</figcaption> : null}
          </figure>
          {open < items.length - 1 ? (
            <button type="button" className="absolute right-4 rounded-md bg-white px-3 py-2 text-sm" onClick={() => setOpen(open + 1)}>다음</button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
