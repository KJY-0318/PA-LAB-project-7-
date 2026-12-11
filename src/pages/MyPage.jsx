import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { DeletePostButton } from "../components/DeletePostButton";
import { formatDate } from "../lib/format";
import { CLEANUP_PENDING_MESSAGE, deletePostRemote } from "../lib/postMedia";
import { listMySubmissions } from "../lib/postRepo";
import { useApp } from "../store";

const FILTERS = ["전체", "검토대기", "승인", "수정 요청", "반려", "비공개"];

export function MyPage() {
  const { session, authReady, isAdmin, refresh } = useApp();
  const location = useLocation();
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [filter, setFilter] = useState("전체");
  const [notice, setNotice] = useState(location.state?.notice || "");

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

  const counts = useMemo(() => {
    const base = Object.fromEntries(FILTERS.map((name) => [name, 0]));
    base["전체"] = rows.length;
    for (const row of rows) {
      if (base[row.reviewStatus] !== undefined) base[row.reviewStatus] += 1;
    }
    return base;
  }, [rows]);

  const visible = filter === "전체" ? rows : rows.filter((row) => row.reviewStatus === filter);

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
        {session.isGuest ? "게스트 계정" : isAdmin ? "관리자 계정" : "가천대학교 인증 회원"} · 이 계정으로 등록한 글만 보입니다.
        {isAdmin ? " 전체 게시글 검토는 관리자 페이지에서 합니다." : ""}
      </p>
      {session.isGuest ? (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm leading-[1.6] text-amber-950">
          로그아웃하거나 브라우저 데이터를 삭제하면 이 게스트 계정에 다시 접근하지 못할 수 있습니다.
        </p>
      ) : null}
      {notice ? <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-navy-900">{notice}</p> : null}
      {error ? <p className="mt-4 text-sm text-red-800">{error}</p> : null}
      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {FILTERS.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => setFilter(name)}
            className={`rounded-xl border px-3 py-3 text-left ${filter === name ? "border-navy-900 bg-navy-900 text-white" : "border-slate-200 bg-white text-navy-900"}`}
          >
            <span className="block text-sm">{name === "수정 요청" ? "수정요청" : name}</span>
            <span className="mt-1 block text-xl font-semibold">{counts[name] || 0}</span>
          </button>
        ))}
      </div>
      {busy ? <p className="mt-6 text-slate-600">불러오는 중입니다.</p> : null}
      {!busy && visible.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <p className="text-slate-600">이 조건에 해당하는 경험정보가 없습니다.</p>
          <Link to="/register" className="mt-4 inline-block rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] text-white">경험정보 등록하기</Link>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {visible.map((p) => {
            const approved = p.reviewStatus === "승인";
            const reason = approved ? "" : p.reviewReason;
            const showReason = !approved && (p.reviewStatus === "수정 요청" || p.reviewStatus === "반려") && reason;
            return (
              <li key={p.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <Link to={`/mypage/posts/${p.id}`} className="text-lg font-semibold text-navy-900">{p.title}</Link>
                <p className="mt-2 text-sm text-slate-600">
                  제출 {formatDate(p.createdAt)} · 최근 수정 {formatDate(p.updatedAt || p.createdAt)} · {p.reviewStatus}
                </p>
                <p className="mt-2 text-sm text-slate-600">댓글 {p.commentCount || 0}</p>
                {p.photoCount > 0 ? (
                  <p className="mt-2 inline-flex items-center gap-1 text-sm text-slate-600">
                    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
                      <path fill="currentColor" d="M9 4.5h6l1.2 2H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h3.8L9 4.5Zm3 11a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5Z" />
                    </svg>
                    사진 {p.photoCount}
                  </p>
                ) : null}
                {showReason && reason ? (
                  <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm leading-[1.65] text-amber-950">검토 사유: {reason}</p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link to={`/mypage/posts/${p.id}`} className="rounded-md border border-slate-300 px-3 py-2 text-[15px] text-navy-900">상세 보기</Link>
                  <Link to={`/mypage/posts/${p.id}/edit`} className="rounded-md bg-navy-900 px-3 py-2 text-[15px] text-white">
                    {p.reviewStatus === "수정 요청" ? "수정 후 재제출" : "수정하기"}
                  </Link>
                  <DeletePostButton
                    title={p.title}
                    requireReason={isAdmin}
                    onConfirm={async (reason) => {
                      const deleted = await deletePostRemote(p.id, p.editVersion, reason);
                      setRows((current) => current.filter((row) => row.id !== p.id));
                      await refresh();
                      setNotice(deleted.cleanupPending ? CLEANUP_PENDING_MESSAGE : "게시글을 삭제했습니다. 목록과 상태별 건수에서 빠졌습니다.");
                    }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
