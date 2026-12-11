import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AuthError, loginAdmin } from "../lib/authRepo";
import { useApp } from "../store";

const field = "mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-accent-500";

export function AdminLoginPage() {
  const { isAdmin, authReady } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from ?? "/admin";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
      await loginAdmin(email, password);
    } catch (err) {
      setError(err instanceof AuthError ? err.message : "로그인에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-bold text-navy-950">관리자 로그인</h1>
      <p className="mt-3 text-base leading-[1.65] text-slate-600">학과에서 승인한 관리자만 이용할 수 있습니다. 기존 이메일·비밀번호 방식을 유지합니다.</p>
      <form className="mt-6 space-y-3" onSubmit={submit}>
        <label className="block text-sm font-medium text-navy-900">
          이메일
          <input className={field} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="block text-sm font-medium text-navy-900">
          비밀번호
          <input className={field} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="text-sm text-red-800">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] font-medium text-white disabled:opacity-50">
          로그인
        </button>
      </form>
      <Link to="/login" className="mt-6 inline-block text-[15px] text-accent-600">
        학교 계정 로그인
      </Link>
      <div>
        <Link to="/" className="mt-4 inline-block rounded-lg border border-slate-300 px-4 py-2.5 text-[15px] text-navy-900">
          메인페이지로 돌아가기
        </Link>
      </div>
    </section>
  );
}
