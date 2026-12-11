import { useState } from "react";
import { TrashIcon } from "./Icons";

export function DeletePostButton({ title, requireReason = false, onConfirm }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setError("");
    setBusy(true);
    try {
      await onConfirm(reason.trim());
      setOpen(false);
    } catch (err) {
      setError(err?.message || "삭제하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-md bg-red-700 px-3 py-2 text-[15px] text-white">
        <TrashIcon className="h-4 w-4" />
        삭제
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-950/50 p-4 sm:items-center" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl bg-white p-5">
            <h2 className="text-lg font-semibold text-navy-950">게시글을 삭제할까요?</h2>
            <p className="mt-3 text-base font-medium text-navy-900">{title}</p>
            <p className="mt-2 text-sm leading-[1.65] text-slate-600">
              삭제하면 게시판, 검색, 추천, 마이페이지, 관리자 검토 목록에서 빠지고 주소로도 본문을 열 수 없습니다. 비공개로 내리는 것과 달리 글과 첨부 사진이 제거됩니다.
            </p>
            {requireReason ? (
              <label className="mt-3 block text-sm text-navy-900">
                삭제 사유 (선택)
                <textarea className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
            ) : null}
            {error ? <p className="mt-2 text-sm text-red-800">{error}</p> : null}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" className="rounded-md border border-slate-300 px-3 py-2 text-[15px]" onClick={() => setOpen(false)} disabled={busy}>취소</button>
              <button type="button" className="inline-flex items-center gap-1.5 rounded-md bg-red-700 px-3 py-2 text-[15px] text-white disabled:opacity-50" onClick={confirm} disabled={busy}>
                <TrashIcon className="h-4 w-4" />
                {busy ? "삭제 중" : "삭제하기"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
