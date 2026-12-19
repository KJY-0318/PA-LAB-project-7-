import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthError, loginWithGoogle, rememberReturnPath } from "../lib/authRepo";
import { LoginPrivacyNotice } from "./LoginPrivacyNotice";

export function MemberPrompt({ returnPath, onClose }) {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function login() {
    setError("");
    setBusy(true);
    rememberReturnPath(returnPath);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "로그인에 실패했습니다.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="member-prompt-title">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <h2 id="member-prompt-title" className="text-xl font-bold text-[#0D2B55]">가천대학교 구성원 전용 콘텐츠입니다.</h2>
        <p className="mt-4 text-base leading-[1.7] text-slate-700">선배의 경험이 후배의 길이 되는 곳, 잇고.</p>
        <p className="mt-2 text-base leading-[1.7] text-slate-700">이 콘텐츠는 가천대학교 구성원만 열람할 수 있습니다. 가천대학교 Google 계정으로 로그인해 주세요.</p>
        {error ? <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm leading-[1.6] text-red-800">{error}</p> : null}
        <LoginPrivacyNotice />
        <div className="mt-6 flex flex-col gap-2">
          <button type="button" disabled={busy} onClick={login} className="min-h-12 rounded-xl bg-[#0D2B55] px-4 text-base font-semibold text-white disabled:opacity-50">
            {busy ? "이동 중…" : "Google 계정으로 로그인"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (onClose) onClose();
              else navigate("/");
            }}
            className="min-h-12 rounded-xl border border-slate-300 px-4 text-base font-semibold text-[#0D2B55]"
          >
            돌아가기
          </button>
        </div>
      </div>
    </div>
  );
}
