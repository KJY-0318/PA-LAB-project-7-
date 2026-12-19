import { useNavigate } from "react-router-dom";
import { rememberReturnPath } from "../lib/authRepo";
import { LoginPrivacyNotice } from "./LoginPrivacyNotice";

export function MemberPrompt({ returnPath, onClose }) {
  const navigate = useNavigate();

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="member-prompt-title">
      <div className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 sm:p-6 shadow-xl">
        <h2 id="member-prompt-title" className="text-xl font-bold text-[#0D2B55]">가천대학교 구성원 전용 콘텐츠입니다.</h2>
        <p className="mt-2 text-sm text-slate-600">학교 Google 계정으로 로그인하면 글을 읽을 수 있어요.</p>
        <LoginPrivacyNotice beforeLogin={() => rememberReturnPath(returnPath)} />
        <div className="mt-2 flex flex-col">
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
