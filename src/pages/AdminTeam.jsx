import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { cancelAdminInvite, createAdminInvite, inviteMessage, loadAdminTeam, revokeAdmin } from "../lib/adminTeam";
import { formatDateTime } from "../lib/format";
import { useApp } from "../store";

const STATUS_LABEL = {
  pending: "초대 대기",
  accepted: "수락 완료",
  expired: "만료",
  cancelled: "취소",
};

export function AdminTeamPage() {
  const { session } = useApp();
  const [admins, setAdmins] = useState([]);
  const [invites, setInvites] = useState([]);
  const [email, setEmail] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  async function reload() {
    const data = await loadAdminTeam();
    setAdmins(data.admins || []);
    setInvites(data.invites || []);
  }

  useEffect(() => {
    let cancelled = false;
    loadAdminTeam()
      .then((data) => {
        if (cancelled) return;
        setAdmins(data.admins || []);
        setInvites(data.invites || []);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.code ? inviteMessage(err.code) : err?.message || "목록을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function invite(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMsg("");
    setLink("");
    try {
      const created = await createAdminInvite(email);
      setLink(created.link);
      setEmail("");
      setMsg("초대 링크를 만들었습니다. 이 화면을 떠나면 링크를 다시 볼 수 없습니다.");
      await reload();
    } catch (err) {
      setError(err?.code ? inviteMessage(err.code) : err?.message || "초대를 만들지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setMsg("초대 링크를 복사했습니다. 이 화면을 떠나면 링크를 다시 볼 수 없습니다.");
    } catch {
      setError("링크를 복사하지 못했습니다. 입력란의 주소를 직접 복사해 주세요.");
    }
  }

  async function cancel(id) {
    if (!window.confirm("이 초대를 취소할까요? 이미 전달된 링크는 사용할 수 없게 됩니다.")) return;
    setBusy(true);
    setError("");
    try {
      await cancelAdminInvite(id);
      setMsg("초대를 취소했습니다.");
      await reload();
    } catch (err) {
      setError(err?.code ? inviteMessage(err.code) : err?.message || "초대를 취소하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(admin) {
    if (!window.confirm(`${admin.email} 계정의 관리자 권한을 회수할까요? 계정과 작성 글은 유지되고 일반 회원으로 바뀝니다.`)) return;
    setBusy(true);
    setError("");
    try {
      await revokeAdmin(admin.id);
      setMsg("관리자 권한을 회수했습니다.");
      await reload();
    } catch (err) {
      setError(err?.code ? inviteMessage(err.code) : err?.message || "권한을 회수하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold text-navy-950">관리자 관리</h1>
        <Link to="/admin" className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-[15px] font-medium text-navy-900">
          검토 화면
        </Link>
      </div>
      <p className="mt-3 text-base leading-[1.65] text-slate-600">
        학교 이메일로 일회용 초대 링크를 만들어 전달합니다. 초대받은 사람이 같은 학교 Google 계정으로 로그인하면 관리자 권한이 부여됩니다.
      </p>
      {msg ? <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm leading-[1.6] text-navy-900">{msg}</p> : null}
      {error ? <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm leading-[1.6] text-red-800">{error}</p> : null}

      <form onSubmit={invite} className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
        <label className="block text-sm font-medium text-navy-900">
          초대할 가천대학교 이메일
          <input
            className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-accent-500"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="off"
          />
        </label>
        <button disabled={busy} className="mt-3 rounded-md bg-navy-900 px-3 py-2 text-[15px] text-white disabled:opacity-40">
          초대 링크 만들기
        </button>
        {link ? (
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input readOnly value={link} className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm" aria-label="초대 링크" />
            <button type="button" onClick={copyLink} className="shrink-0 rounded-md border border-slate-300 px-3 py-2 text-[15px] text-navy-900">
              링크 복사
            </button>
          </div>
        ) : null}
      </form>

      <h2 className="mt-8 text-xl font-bold text-navy-950">현재 관리자</h2>
      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-3 py-2 font-medium">이메일</th>
              <th className="px-3 py-2 font-medium">이름</th>
              <th className="px-3 py-2 font-medium">권한 부여일</th>
              <th className="px-3 py-2 font-medium">상태</th>
              <th className="px-3 py-2 font-medium"> </th>
            </tr>
          </thead>
          <tbody>
            {admins.map((admin) => (
              <tr key={admin.id} className="border-b border-slate-100 last:border-0">
                <td className="px-3 py-3">{admin.email}</td>
                <td className="px-3 py-3">{admin.name || "—"}</td>
                <td className="px-3 py-3">{admin.granted_at ? formatDateTime(admin.granted_at) : "기존 지정"}</td>
                <td className="px-3 py-3">{admin.active ? "활성" : "비활성"}</td>
                <td className="px-3 py-3 text-right">
                  {admin.id === session?.userId ? (
                    <span className="text-slate-500">본인</span>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => revoke(admin)} className="rounded-md border border-slate-300 px-3 py-1.5 text-[15px] disabled:opacity-40">
                      권한 회수
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="mt-8 text-xl font-bold text-navy-950">초대</h2>
      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-3 py-2 font-medium">이메일</th>
              <th className="px-3 py-2 font-medium">상태</th>
              <th className="px-3 py-2 font-medium">만든 사람</th>
              <th className="px-3 py-2 font-medium">생성</th>
              <th className="px-3 py-2 font-medium">만료</th>
              <th className="px-3 py-2 font-medium"> </th>
            </tr>
          </thead>
          <tbody>
            {invites.length ? invites.map((invite) => (
              <tr key={invite.id} className="border-b border-slate-100 last:border-0">
                <td className="px-3 py-3">{invite.email}</td>
                <td className="px-3 py-3">{STATUS_LABEL[invite.status] || invite.status}</td>
                <td className="px-3 py-3">{invite.created_by_email || "—"}</td>
                <td className="px-3 py-3">{formatDateTime(invite.created_at)}</td>
                <td className="px-3 py-3">{formatDateTime(invite.expires_at)}</td>
                <td className="px-3 py-3 text-right">
                  {invite.status === "pending" ? (
                    <button type="button" disabled={busy} onClick={() => cancel(invite.id)} className="rounded-md border border-slate-300 px-3 py-1.5 text-[15px] disabled:opacity-40">
                      초대 취소
                    </button>
                  ) : null}
                </td>
              </tr>
            )) : (
              <tr>
                <td colSpan={6} className="px-3 py-4 text-slate-600">초대 기록이 없습니다.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
