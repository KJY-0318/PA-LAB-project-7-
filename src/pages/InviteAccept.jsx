import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { captureInviteTokenFromLocation, consumeInviteError, inviteMessage, peekInviteToken } from "../lib/adminTeam";
import { useApp } from "../store";
import { LoginPrivacyNotice } from "../components/LoginPrivacyNotice";

export function InviteAcceptPage() {
  const { authReady, session } = useApp();
  const location = useLocation();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hasToken] = useState(() => Boolean(captureInviteTokenFromLocation()));

  useEffect(() => {
    const code = location.state?.inviteCode || consumeInviteError();
    if (code) setError(inviteMessage(code));
  }, [location.state]);

  useEffect(() => {
    if (authReady && session?.userId && peekInviteToken()) setBusy(true);
  }, [authReady, session?.userId]);

  return (
    <section className="mx-auto max-w-lg px-4 py-8 sm:py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
        <h1 className="text-2xl font-bold text-navy-950">관리자 초대</h1>
        <p className="mt-3 text-base leading-[1.65] text-slate-600">
          초대받은 가천대학교 Google 계정으로 로그인하면 관리자 권한이 부여됩니다.
        </p>
        {!hasToken && !peekInviteToken() ? <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{inviteMessage("missing")}</p> : null}
        {error ? <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm leading-[1.6] text-red-800">{error}</p> : null}
        {busy ? <p className="mt-4 text-sm text-slate-600">확인 중입니다.</p> : null}
        {!session?.userId && (
          <LoginPrivacyNotice
            disabled={!authReady || busy || (!hasToken && !peekInviteToken())}
            beforeLogin={() => {
              setError("");
              captureInviteTokenFromLocation();
            }}
          />
        )}
      </div>
    </section>
  );
}
