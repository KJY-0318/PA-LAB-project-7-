import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { formatDate } from "../lib/format";
import { listMySubmissions } from "../lib/postRepo";
import { useApp } from "../store";

export function MyPage() {
  const { session, authReady, isAdmin } = useApp();
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    if (!authReady || !session?.userId) return undefined;
    let cancelled = false;
    setBusy(true);
    listMySubmissions()
      .then((list) => {
        if (!cancelled) setRows(list);
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message || "내 글을 불러오지 못했습니다.");
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, session?.userId]);

  if (!authReady) {
    return <section className="mx-auto max-w-3xl px-4 py-16 text-center text-slate-600">로그인 상태를 확인하는 중입니다.</section>;
  }
  if (!session?.userId) {
    return <Navigate to="/login" replace state={{ from: "/mypage" }} />;
  }

  return (
    <section className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold text-navy-950">마이페이지</h1>
      <p className="mt-2 text-base leading-[1.65] text-slate-600">
        {session.isGuest ? "게스트 계정" : isAdmin ? "관리자" : "가천대학교 인증 회원"} · 이 계정으로 등록한 글만 보입니다.
      </p>
      {session.isGuest ? (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm leading-[1.6] text-slate-700">
          브라우저 데이터를 삭제하거나 로그아웃하면 이 게스트 계정에 다시 접근하지 못할 수 있습니다.
        </p>
      ) : null}
      {error ? <p className="mt-4 text-sm text-red-800">{error}</p> : null}
      {busy ? <p className="mt-6 text-slate-600">불러오는 중입니다.</p> : null}
      {!busy && rows.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-slate-600">등록한 경험정보가 없습니다.</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {rows.map((p) => (
            <li key={p.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-lg font-semibold text-navy-900">{p.title}</p>
              <p className="mt-2 text-sm text-slate-600">
                등록일 {formatDate(p.createdAt)} · {p.experienceType || ""} · {p.reviewStatus}
              </p>
              {p.reviewReason ? <p className="mt-2 text-sm leading-[1.65] text-slate-700">관리자 검토 사유: {p.reviewReason}</p> : <p className="mt-2 text-sm text-slate-500">관리자 검토 사유: 없음</p>}
            </li>
          ))}
        </ul>
      )}
      <Link to="/register" className="mt-6 inline-block rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] text-white">
        경험정보 등록하기
      </Link>
    </section>
  );
}
