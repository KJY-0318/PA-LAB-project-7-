import { useId, useRef, useState } from "react";
import { AuthError, loginWithGoogle } from "../lib/authRepo";
import { PrivacyPage } from "../pages/Privacy";

export function LoginPrivacyNotice({ beforeLogin, disabled = false, initialError = "" }) {
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const policy = useRef(null);
  const titleId = useId();

  async function login() {
    if (!accepted || disabled || busy) return;
    setBusy(true);
    setError("");
    try {
      beforeLogin?.();
      await loginWithGoogle(accepted);
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "로그인에 실패했습니다.");
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 text-left text-sm leading-relaxed text-slate-700 [word-break:keep-all]">
      <div className="rounded-2xl bg-[#f4f7fb] px-4 pb-4 pt-2 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <h2 className="text-base font-bold text-[#0D2B55]">개인정보 수집·이용</h2>
          <button type="button" aria-haspopup="dialog" onClick={() => policy.current.showModal()}
            className="min-h-11 font-medium text-blue-800 underline underline-offset-4">
            처리방침 전문 보기
          </button>
        </div>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <dt className="font-semibold">수집 항목</dt><dd>학교 이메일, 계정 식별자, 표시 이름</dd>
          <dt className="font-semibold">이용 목적</dt><dd>가천대학교 구성원 확인 및 계정 관리</dd>
          <dt className="font-semibold">보관 기간</dt><dd>탈퇴 처리 완료일과 프로젝트 종료일 중 먼저 오는 날까지</dd>
        </dl>
        <div className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-[13px] text-slate-600">
          <p>Google과 Vercel의 해외 서버에서 로그인·접속 정보가 처리될 수 있습니다.</p>
          <p>동의를 거부할 수 있으며, 이 경우 로그인과 회원 전용 기능 이용이 제한됩니다.</p>
        </div>
      </div>
      <label className="flex cursor-pointer items-start gap-2.5 py-4 font-semibold text-[#0D2B55]">
        <input type="checkbox" required checked={accepted} disabled={busy || disabled}
          onChange={(event) => setAccepted(event.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 accent-[#0D2B55]" />
        <span>[필수] 위 개인정보 수집·이용에 동의합니다.</span>
      </label>
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-red-800">{error}</p>}
      <button type="button" disabled={!accepted || busy || disabled} onClick={login}
        className="min-h-12 w-full rounded-xl bg-[#0D2B55] px-3 py-3 text-base font-semibold text-white enabled:hover:bg-navy-900 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600">
        {busy ? "이동 중…" : "가천대학교 계정으로 로그인"}
      </button>
      <dialog ref={policy} aria-labelledby={titleId}
        className="m-auto w-[94vw] max-w-2xl overflow-hidden rounded-2xl bg-white shadow-xl backdrop:bg-slate-900/50">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-2">
          <h2 id={titleId} className="text-lg font-bold text-[#0D2B55]">개인정보 처리방침</h2>
          <button type="button" className="min-h-11 min-w-11 font-semibold text-blue-800" onClick={() => policy.current.close()}>닫기</button>
        </div>
        <div tabIndex={0} className="max-h-[calc(90dvh-4rem)] overflow-y-auto overscroll-contain px-5 py-4">
          <PrivacyPage embedded />
        </div>
      </dialog>
    </div>
  );
}
