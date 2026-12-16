import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AuthError, consumeAuthCallbackError, loginWithGoogle } from "../lib/authRepo";
import { sanitizeAuthError } from "../lib/oauthCallback";
import { useApp } from "../store";

export function LoginPage() {
  const { session, authReady } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from ?? "/";
  const [error, setError] = useState(() => {
    const callbackError = consumeAuthCallbackError();
    if (callbackError) return callbackError;
    if (location.state?.authError) return sanitizeAuthError(location.state.authError);
    return "";
  });
  const [busy, setBusy] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    if (!authReady || !session?.isCampusMember) return;
    if (session.role === "admin") {
      navigate(from.startsWith("/admin") ? from : "/admin", { replace: true });
      return;
    }
    const next = !from || from.startsWith("/login") ? "/" : from;
    navigate(next, { replace: true });
  }, [authReady, session, from, navigate]);

  async function google() {
    setError("");
    setBusy(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "로그인에 실패했습니다.");
      setBusy(false);
    }
  }

  if (!authReady) {
    return <section className="mx-auto max-w-lg px-4 py-16 text-center text-base text-slate-600">로그인 상태를 확인하는 중입니다.</section>;
  }
  if (session?.isCampusMember) return null;

  return (
    <section className="bg-[#f4f7fb] px-4 py-8 sm:py-14">
      <div className="mx-auto max-w-xl rounded-3xl border border-[#d5e2f2] bg-white px-5 py-8 shadow-sm sm:px-10 sm:py-12">
        <div className="flex flex-wrap items-center justify-center gap-4">
          {logoFailed ? (
            <p className="text-sm font-semibold tracking-wide text-[#0D2B55]">가천대학교</p>
          ) : (
            <img src="/gachon-logo.jpg" alt="가천대학교" className="h-10 w-auto max-w-[220px] object-contain" onError={() => setLogoFailed(true)} />
          )}
          <span className="hidden h-8 w-px bg-slate-200 sm:block" aria-hidden />
          <img src="/itgo-logo.png" alt="잇고 ITGO" className="h-auto w-[92px]" />
        </div>
        <p className="mt-8 text-center text-sm font-medium tracking-wide text-slate-500 sm:text-[15px]">경험을 잇고, 사람을 잇고, 기회를 잇는다.</p>
        <h1 className="mt-3 text-center text-[1.7rem] font-bold leading-tight text-[#0D2B55] sm:text-4xl">가천인을 위한 잇는 공간</h1>
        {error ? <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm leading-[1.6] text-red-800">{error}</p> : null}
        <button
          type="button"
          disabled={busy}
          onClick={google}
          className="mt-8 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#0D2B55] px-4 py-3 text-base font-semibold text-white hover:bg-navy-900 disabled:opacity-50"
        >
          {busy ? "이동 중…" : "가천대학교 계정으로 로그인"}
        </button>
        <p className="mt-6 text-sm leading-[1.65] text-slate-600">가천대학교 구성원 전용 서비스입니다.</p>
        <p className="mt-1 text-sm leading-[1.65] text-slate-600">가천대학교 공식 Google 계정으로 로그인해 주세요.</p>
        <p className="mt-4 text-sm leading-[1.65] text-slate-500">수업 과제로 운영하는 잇고입니다. 가천대학교 공식 서비스가 아닙니다.</p>
      </div>
    </section>
  );
}
