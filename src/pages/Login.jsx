import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AuthError, consumeAuthCallbackError, getRuntimeConfig, loginAdmin, loginAsGuest, loginWithGoogle } from "../lib/authRepo";
import { sanitizeAuthError } from "../lib/oauthCallback";
import { useApp } from "../store";

const field = "mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-accent-500";

export function LoginPage() {
  const { session, authReady, runtimeConfig } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from ?? "/mypage";
  const [error, setError] = useState(() => {
    const callbackError = consumeAuthCallbackError();
    if (callbackError) return callbackError;
    if (location.state?.authError) return sanitizeAuthError(location.state.authError);
    return "";
  });
  const [notice, setNotice] = useState(location.state?.notice || "");
  const [passwordOpen, setPasswordOpen] = useState(Boolean(location.state?.openPassword));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState("");

  const testMode = runtimeConfig?.testMode ?? getRuntimeConfig().testMode;
  const domains = runtimeConfig?.schoolDomains ?? getRuntimeConfig().schoolDomains;

  useEffect(() => {
    if (!authReady || !session?.userId) return;
    if (session.role === "admin") {
      navigate(from.startsWith("/admin") ? from : "/admin", { replace: true });
      return;
    }
    const next = !from || from.startsWith("/login") || from.startsWith("/admin") ? "/mypage" : from;
    navigate(next, { replace: true });
  }, [authReady, session, from, navigate]);

  async function google() {
    setError("");
    setNotice("");
    setBusy("google");
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "학교 계정 로그인에 실패했습니다.");
      setBusy("");
    }
  }

  async function guest() {
    setError("");
    setNotice("");
    setBusy("guest");
    try {
      await loginAsGuest();
      setNotice("게스트로 로그인했습니다. 브라우저 데이터를 지우거나 로그아웃하면 이 계정에 다시 들어오지 못할 수 있습니다.");
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "게스트 로그인에 실패했습니다.");
      setBusy("");
    }
  }

  async function passwordLogin(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy("password");
    try {
      await loginAdmin(email, password);
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "로그인에 실패했습니다.");
      setBusy("");
    }
  }

  if (!authReady) {
    return (
      <section className="mx-auto max-w-lg px-4 py-16 text-center text-base text-slate-600">로그인 상태를 확인하는 중입니다.</section>
    );
  }

  if (session?.userId) return null;

  return (
    <section className="mx-auto max-w-lg px-4 py-8 sm:py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
        <h1 className="text-2xl font-bold text-navy-950">로그인</h1>
        <p className="mt-3 text-base leading-[1.65] text-slate-600">
          가천대학교 계정({domains.join(", ")})으로 로그인합니다. 개인 Gmail은 사용할 수 없습니다.
        </p>
        {notice ? <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm leading-[1.6] text-navy-900">{notice}</p> : null}
        {error ? <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm leading-[1.6] text-red-800">{error}</p> : null}

        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={google}
          className="mt-6 w-full rounded-lg bg-navy-900 px-4 py-3 text-base font-medium text-white disabled:opacity-50"
        >
          {busy === "google" ? "이동 중…" : "가천대학교 계정으로 로그인"}
        </button>

        <div className="mt-4 border-t border-slate-200 pt-4">
          <button
            type="button"
            aria-expanded={passwordOpen}
            onClick={() => setPasswordOpen((open) => !open)}
            className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-left text-[15px] font-medium text-navy-900"
          >
            {passwordOpen ? "이메일·비밀번호 입력 닫기" : "이메일·비밀번호로 로그인"}
          </button>
          {passwordOpen ? (
            <form className="mt-4 space-y-3" onSubmit={passwordLogin}>
              <p className="text-sm leading-[1.6] text-slate-600">데이터베이스에 관리자로 지정된 계정만 이 방식으로 로그인할 수 있습니다.</p>
              <label className="block text-sm font-medium text-navy-900">
                이메일
                <input className={field} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </label>
              <label className="block text-sm font-medium text-navy-900">
                비밀번호
                <input className={field} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </label>
              <button disabled={Boolean(busy)} className="w-full rounded-lg bg-navy-800 px-4 py-2.5 text-[15px] font-medium text-white disabled:opacity-50">
                {busy === "password" ? "확인 중…" : "로그인"}
              </button>
            </form>
          ) : null}
        </div>

        {testMode ? (
          <div className="mt-4">
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={guest}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-[15px] font-medium text-navy-900 disabled:opacity-50"
            >
              {busy === "guest" ? "세션 생성 중…" : "게스트로 체험하기"}
            </button>
            <p className="mt-2 text-sm leading-[1.6] text-slate-600">
              게스트는 이메일 없이 체험할 수 있습니다. 로그아웃하거나 브라우저 데이터를 삭제하면 이 계정에 다시 접근하지 못할 수 있습니다.
            </p>
          </div>
        ) : null}
      </div>
      <Link to="/" className="mt-4 inline-block rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-[15px] text-navy-900">
        메인페이지로 돌아가기
      </Link>
    </section>
  );
}
