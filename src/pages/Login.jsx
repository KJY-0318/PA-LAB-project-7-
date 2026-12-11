import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AuthError, getRuntimeConfig, loginAsGuest, loginWithGoogle, readOAuthErrorFromUrl } from "../lib/authRepo";
import { useApp } from "../store";

export function LoginPage() {
  const { session, authReady, runtimeConfig } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from ?? "/mypage";
  const [error, setError] = useState(() => decodeURIComponent(readOAuthErrorFromUrl() || location.state?.authError || ""));
  const [notice, setNotice] = useState(location.state?.notice || "");
  const [busy, setBusy] = useState("");

  const testMode = runtimeConfig?.testMode ?? getRuntimeConfig().testMode;
  const domains = runtimeConfig?.schoolDomains ?? getRuntimeConfig().schoolDomains;

  useEffect(() => {
    if (!authReady || !session?.userId) return;
    if (session.role === "admin") {
      navigate(from.startsWith("/admin") ? from : "/admin", { replace: true });
      return;
    }
    navigate(from === "/login" || from.startsWith("/login") ? "/mypage" : from, { replace: true });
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

  return (
    <section className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-bold text-navy-950">로그인</h1>
      <p className="mt-3 text-base leading-[1.65] text-slate-600">
        가천대학교 계정({domains.join(", ")})으로만 일반 회원 로그인이 가능합니다. 개인 Gmail은 사용할 수 없습니다.
      </p>
      {notice ? <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm leading-[1.6] text-navy-900">{notice}</p> : null}
      {error ? <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p> : null}
      <div className="mt-6 space-y-3">
        <button
          type="button"
          disabled={Boolean(busy)}
          onClick={google}
          className="w-full rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] font-medium text-white disabled:opacity-50"
        >
          {busy === "google" ? "이동 중…" : "가천대학교 계정으로 로그인"}
        </button>
        {testMode ? (
          <>
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={guest}
              className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-[15px] font-medium text-navy-900 disabled:opacity-50"
            >
              {busy === "guest" ? "세션 생성 중…" : "회원가입 없이 체험하기"}
            </button>
            <p className="text-sm leading-[1.6] text-slate-600">
              게스트는 이메일 없이 체험할 수 있습니다. 로그아웃하거나 브라우저 데이터를 삭제하면 기존 게스트 계정에 접근하지 못할 수 있습니다.
            </p>
          </>
        ) : (
          <p className="text-sm leading-[1.6] text-slate-600">테스트 모드가 꺼져 있어 게스트 체험은 사용할 수 없습니다.</p>
        )}
      </div>
      <Link to="/login/admin" className="mt-6 inline-block text-[15px] text-accent-600">
        관리자 로그인
      </Link>
      <div>
        <Link to="/" className="mt-4 inline-block rounded-lg border border-slate-300 px-4 py-2.5 text-[15px] text-navy-900">
          메인페이지로 돌아가기
        </Link>
      </div>
    </section>
  );
}
