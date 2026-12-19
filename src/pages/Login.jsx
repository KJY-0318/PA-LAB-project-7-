import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { consumeAuthCallbackError } from "../lib/authRepo";
import { sanitizeAuthError } from "../lib/oauthCallback";
import { useApp } from "../store";
import { LoginPrivacyNotice } from "../components/LoginPrivacyNotice";

export function LoginPage() {
  const { session, authReady } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from ?? "/";
  const [error] = useState(() => {
    const callbackError = consumeAuthCallbackError();
    if (callbackError) return callbackError;
    if (location.state?.authError) return sanitizeAuthError(location.state.authError);
    return "";
  });
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    if (!authReady || !session?.isCampusMember) return;
    const next = !from || from.startsWith("/login") ? "/" : from;
    navigate(next, { replace: true });
  }, [authReady, session, from, navigate]);

  if (!authReady) {
    return <section className="mx-auto max-w-lg px-4 py-16 text-center text-base text-slate-600">로그인 상태를 확인하는 중입니다.</section>;
  }
  if (session?.isCampusMember) return null;

  return (
    <section className="bg-[#f4f7fb] px-3 py-4 sm:py-10">
      <div className="mx-auto max-w-lg rounded-3xl border border-[#d5e2f2] bg-white px-4 py-6 shadow-sm sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-center justify-center gap-4">
          {logoFailed ? (
            <p className="text-sm font-semibold tracking-wide text-[#0D2B55]">가천대학교</p>
          ) : (
            <img src="/gachon-logo.jpg" alt="가천대학교" className="h-8 w-auto max-w-[46%] object-contain" onError={() => setLogoFailed(true)} />
          )}
          <span className="h-6 w-px bg-slate-200" aria-hidden />
          <img src="/itgo-logo.png" alt="잇고 ITGO" className="h-auto w-[72px]" />
        </div>
        <h1 className="mt-5 text-center text-2xl font-bold text-[#0D2B55]">잇고 로그인</h1>
        <p className="mt-1 text-center text-sm text-slate-600">학교 Google 계정(@gachon.ac.kr)으로 로그인하세요.</p>
        <LoginPrivacyNotice initialError={error} />
        <p className="mt-4 text-center text-xs leading-relaxed text-slate-500 [word-break:keep-all]">잇고는 교내 수업 프로젝트로, 학교 공식 서비스가 아닙니다.</p>
      </div>
    </section>
  );
}
