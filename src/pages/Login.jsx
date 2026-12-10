import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ADMIN_INVITE_CODE, SCHOOL_DOMAINS } from "../data/constants";
import { AuthError, loginAdmin, registerAdmin } from "../lib/authRepo";
import { useApp } from "../store";

const field = "mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-accent-500";

export function LoginPage() {
  const { isAdmin, authReady } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from ?? "/admin";
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [adminCode, setAdminCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (authReady && isAdmin) navigate(from.startsWith("/admin") ? from : "/admin", { replace: true });
  }, [authReady, isAdmin, from, navigate]);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "register") {
        const result = await registerAdmin({ email, password, displayName, adminCode });
        if (result?.pending) {
          setError(result.message);
          setMode("login");
          return;
        }
      } else {
        await loginAdmin(email, password);
      }
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "로그인에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-md px-4 py-12">
      <p className="text-sm text-slate-600">관리자 전용</p>
      <h1 className="mt-2 text-2xl font-bold text-navy-950">{mode === "login" ? "관리자 로그인" : "관리자 계정 등록"}</h1>
      <p className="mt-2 text-base leading-[1.65] text-slate-600">
        학생은 로그인 없이 글을 읽고 등록할 수 있습니다. 이 페이지는 조교·운영자만 사용합니다.
      </p>
      <p className="mt-2 text-sm text-slate-600">허용 도메인: {SCHOOL_DOMAINS.map((d) => `@${d}`).join(", ")}</p>
      <form className="mt-6 space-y-3" onSubmit={submit}>
        {mode === "register" && (
          <label className="block text-sm font-medium text-navy-900">
            표시 이름
            <input className={field} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </label>
        )}
        <label className="block text-sm font-medium text-navy-900">
          학교 이메일
          <input className={field} type="email" autoComplete="username" placeholder="조교@gachon.ac.kr" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block text-sm font-medium text-navy-900">
          비밀번호
          <input className={field} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {mode === "register" && (
          <label className="block text-sm font-medium text-navy-900">
            관리자 초대 코드
            <input className={field} value={adminCode} onChange={(e) => setAdminCode(e.target.value)} placeholder={ADMIN_INVITE_CODE} />
          </label>
        )}
        {error && <p className="text-sm text-red-800">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] font-medium text-white disabled:opacity-50">
          {mode === "login" ? "로그인" : "관리자 계정 만들기"}
        </button>
      </form>
      <p className="mt-4 text-sm text-slate-600">
        {mode === "login" ? (
          <button type="button" className="text-accent-600" onClick={() => setMode("register")}>
            초대 코드로 관리자 등록
          </button>
        ) : (
          <button type="button" className="text-accent-600" onClick={() => setMode("login")}>
            이미 계정이 있으면 로그인
          </button>
        )}
      </p>
      <p className="mt-6 text-sm leading-[1.6] text-slate-600">
        관리자 권한은 데이터베이스의 역할로 확인합니다. 비밀번호는 코드에 포함되지 않습니다. <Link to="/" className="underline">메인으로</Link>
      </p>
    </section>
  );
}
