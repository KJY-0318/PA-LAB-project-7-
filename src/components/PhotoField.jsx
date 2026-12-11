import { useState } from "react";
import { MAX_PHOTOS, photoAcceptError, sniffImageMime } from "../lib/mediaRules";

export function PhotoField({ items, onChange }) {
  const [error, setError] = useState("");

  async function addFiles(list) {
    setError("");
    const next = [...items];
    for (const file of list) {
      if (next.length >= MAX_PHOTOS) {
        setError(`사진은 게시글당 ${MAX_PHOTOS}장까지 첨부할 수 있습니다.`);
        break;
      }
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      const message = photoAcceptError({ mime: sniffImageMime(head), size: file.size, count: next.length + 1 });
      if (message) {
        setError(message);
        continue;
      }
      next.push({
        key: `${file.name}-${file.size}-${next.length}`,
        name: file.name,
        file,
        caption: "",
        preview: URL.createObjectURL(file),
      });
    }
    onChange(next);
  }

  function move(index, direction) {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [row] = next.splice(index, 1);
    next.splice(target, 0, row);
    onChange(next);
  }

  return (
    <fieldset className="rounded-xl border border-slate-200 p-4">
      <legend className="px-1 text-sm font-medium text-navy-900">사진 첨부 (선택)</legend>
      <p className="text-sm leading-[1.65] text-slate-600">
        JPG, PNG, WebP 파일을 최대 10장, 한 장당 5MB까지 선택할 수 있습니다. 업로드 전에 크기를 줄이고 위치 정보 등 사진에 숨은 개인정보를 제거합니다.
        얼굴, 학번, 연락처가 보이는 사진은 올리기 전에 확인해 주세요.
      </p>
      <label className="mt-3 inline-flex cursor-pointer rounded-lg border border-slate-300 px-4 py-3 text-[15px] text-navy-900">
        사진 선택
        <input
          className="sr-only"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(e) => {
            addFiles(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />
      </label>
      {error ? <p className="mt-2 text-sm text-red-800">{error}</p> : null}
      {items.length ? (
        <ul className="mt-4 space-y-3">
          {items.map((item, index) => (
            <li key={item.id || item.key} className="flex gap-3 rounded-lg border border-slate-200 p-3">
              <img src={item.preview || item.url} alt="" className="h-20 w-20 rounded-md object-cover" />
              <div className="min-w-0 flex-1">
                <label className="block text-sm text-navy-900">
                  설명 (선택)
                  <input
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
                    value={item.caption || ""}
                    maxLength={200}
                    onChange={(e) => onChange(items.map((row, rowIndex) => rowIndex === index ? { ...row, caption: e.target.value } : row))}
                  />
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="rounded-md border border-slate-300 px-2 py-1 text-sm" onClick={() => move(index, -1)}>앞으로</button>
                  <button type="button" className="rounded-md border border-slate-300 px-2 py-1 text-sm" onClick={() => move(index, 1)}>뒤로</button>
                  <button type="button" className="rounded-md px-2 py-1 text-sm text-red-800" onClick={() => onChange(items.filter((_, rowIndex) => rowIndex !== index))}>이 사진 빼기</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </fieldset>
  );
}
