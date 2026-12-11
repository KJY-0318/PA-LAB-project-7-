import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AuthError, consumeAuthCallbackError, getRuntimeConfig, loginAdmin, loginAsGuest, loginWithGoogle } from "../lib/authRepo";
import { sanitizeAuthError } from "../lib/oauthCallback";
import { useApp } from "../store";

const field = "mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-accent-500";

const loginBtn =
  "inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl px-3 py-2.5 text-base font-semibold leading-snug transition-[background-color,border-color,transform] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0 sm:px-4";

function GoogleMark() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden>
      <rect width="24" height="24" rx="5" fill="#fff" />
      <path fill="#4285F4" d="M21.2 12.23c0-.7-.06-1.37-.18-2.02H12v3.82h5.16a4.42 4.42 0 0 1-1.91 2.9v2.4h3.09c1.81-1.67 2.86-4.13 2.86-7.1Z" />
      <path fill="#34A853" d="M12 21.5c2.59 0 4.76-.86 6.34-2.33l-3.09-2.4c-.86.58-1.96.92-3.25.92-2.5 0-4.62-1.69-5.38-3.96H3.43v2.48A9.49 9.49 0 0 0 12 21.5Z" />
      <path fill="#FBBC05" d="M6.62 13.73a5.7 5.7 0 0 1 0-3.46V7.79H3.43a9.5 9.5 0 0 0 0 8.42l3.19-2.48Z" />
      <path fill="#EA4335" d="M12 6.31c1.41 0 2.67.48 3.67 1.43l2.75-2.75A9.2 9.2 0 0 0 12 2.5a9.49 9.49 0 0 0-8.57 5.29l3.19 2.48C7.38 8 9.5 6.31 12 6.31Z" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}

function ChevronIcon({ open }) {
  return (
    <svg className={`h-5 w-5 shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden>
      <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="12" cy="8" r="3.25" />
      <path d="M5.2 19.2a6.8 6.8 0 0 1 13.6 0" strokeLinecap="round" />
    </svg>
  );
}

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

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={google}
            className={`${loginBtn} bg-navy-900 text-white hover:bg-navy-800 active:bg-navy-950`}
          >
            <GoogleMark />
            <span className="min-w-0 text-center">{busy === "google" ? "이동 중…" : "가천대학교 계정으로 로그인"}</span>
          </button>

          <button
            type="button"
            aria-expanded={passwordOpen}
            aria-controls="password-login-panel"
            onClick={() => setPasswordOpen((open) => !open)}
            className={`${loginBtn} border-2 text-navy-900 ${
              passwordOpen
                ? "border-navy-800 bg-[#d5e2f3] hover:bg-[#c9d9ee] active:bg-[#bdd0e8]"
                : "border-[#7ea4d0] bg-[#e8f0fa] hover:bg-[#dbe7f6] active:bg-[#d0dff2]"
            }`}
          >
            <span className="grid w-full grid-cols-[1.25rem_minmax(0,1fr)_1.25rem] items-center gap-2">
              <MailIcon />
              <span className="text-center">이메일·비밀번호로 로그인</span>
              <ChevronIcon open={passwordOpen} />
            </span>
          </button>

          <div
            id="password-login-panel"
            className={`grid transition-[grid-template-rows] duration-300 ease-out ${passwordOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
          >
            <div className={`overflow-hidden ${passwordOpen ? "" : "pointer-events-none"}`} inert={passwordOpen ? undefined : true}>
              <form className="space-y-3 pt-1 pb-1" onSubmit={passwordLogin}>
                <p className="text-sm leading-[1.6] text-slate-600">데이터베이스에 관리자로 지정된 계정만 이 방식으로 로그인할 수 있습니다.</p>
                <label className="block text-sm font-medium text-navy-900">
                  이메일
                  <input className={field} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required={passwordOpen} />
                </label>
                <label className="block text-sm font-medium text-navy-900">
                  비밀번호
                  <input className={field} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required={passwordOpen} />
                </label>
                <button disabled={Boolean(busy)} className={`${loginBtn} bg-navy-800 text-white hover:bg-navy-900 active:bg-navy-950`}>
                  {busy === "password" ? "확인 중…" : "로그인"}
                </button>
              </form>
            </div>
          </div>

          {testMode ? (
            <div>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={guest}
                className={`${loginBtn} border-2 border-slate-300 bg-white text-navy-800 hover:bg-slate-50 active:bg-slate-100`}
              >
                <UserIcon />
                <span className="min-w-0 text-center">{busy === "guest" ? "세션 생성 중…" : "게스트로 체험하기"}</span>
              </button>
              <p className="mt-2 text-sm leading-[1.6] text-slate-600">
                게스트는 이메일 없이 체험할 수 있습니다. 로그아웃하거나 브라우저 데이터를 삭제하면 이 계정에 다시 접근하지 못할 수 있습니다.
              </p>
            </div>
          ) : null}
        </div>
      </div>
      <Link to="/" className="mt-4 inline-block rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-[15px] text-navy-900">
        메인페이지로 돌아가기
      </Link>
    </section>
  );
}
