import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { REVIEW_STATUSES } from "../data/constants";
import { formatDate } from "../lib/format";
import { useApp } from "../store";

export function AdminPage() {
  const { store } = useApp();
  const [status, setStatus] = useState("전체");
  const posts = useMemo(() => {
    const list = status === "전체" ? store.posts : store.posts.filter((p) => p.reviewStatus === status);
    return [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [store.posts, status]);
  const openReports = store.reports.filter((r) => r.status === "미처리");

  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm leading-[1.6] text-slate-600">학생용 메인에는 공개동의+승인 글만 보입니다. 여기서 검토해도 조회수는 오르지 않습니다.</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold text-navy-950">관리자 검토</h1>
        <Link to="/admin/dashboard" className="rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] font-medium text-white">
          운영현황 대시보드
        </Link>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        {["전체", ...REVIEW_STATUSES].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(s)}
            className={`rounded-full px-3 py-1.5 text-[15px] ${status === s ? "bg-navy-900 text-white" : "bg-white ring-1 ring-slate-200"}`}
          >
            {s}
          </button>
        ))}
      </div>
      {openReports.length > 0 && <p className="mt-4 text-sm text-orange-900">미처리 신고 {openReports.length}건</p>}
      <ul className="mt-4 space-y-2">
        {posts.length === 0 ? (
          <li className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-base text-slate-600">
            아직 등록된 경험정보가 없습니다.
          </li>
        ) : null}
        {posts.map((p) => (
          <li key={p.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <Link to={`/admin/posts/${p.id}`} className="text-lg font-semibold leading-snug text-navy-900 hover:underline">
              {p.title}
            </Link>
            <p className="mt-2 text-sm leading-snug text-slate-600">
              {p.isVirtual ? "가상 예시 · " : ""}
              {p.reviewStatus} · {p.experienceType} · {p.experienceSubtype} · {formatDate(p.createdAt)} · 조회 {p.viewCount || 0}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
