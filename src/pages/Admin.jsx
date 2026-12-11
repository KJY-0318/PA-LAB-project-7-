import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { REVIEW_STATUSES } from "../data/constants";
import { formatDate } from "../lib/format";
import { useApp } from "../store";

const AI_LABEL = {
  none: "AI 미생성",
  pending: "AI 생성 중",
  ready: "AI 완료",
  failed: "AI 실패",
  skipped: "AI 생략",
};

export function AdminPage() {
  const { store, batchAi, refresh } = useApp();
  const [status, setStatus] = useState("전체");
  const [aiFilter, setAiFilter] = useState("전체");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const posts = useMemo(() => {
    let list = status === "전체" ? store.posts : store.posts.filter((p) => p.reviewStatus === status);
    if (aiFilter !== "전체") list = list.filter((p) => (p.aiStatus || "none") === aiFilter);
    return [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [store.posts, status, aiFilter]);
  const openReports = store.reports.filter((r) => r.status === "미처리");
  const batchTargets = posts
    .filter((p) => p.consent === "동의" && p.reviewStatus === "승인" && p.aiConsent === "동의" && (p.aiStatus === "none" || p.aiStatus === "failed"))
    .slice(0, 10);

  async function runBatch() {
    if (!batchTargets.length) return;
    if (!window.confirm(`최대 ${batchTargets.length}건의 AI 요약·태그를 생성합니다. 계속할까요?`)) return;
    setBusy(true);
    setMsg("");
    try {
      const result = await batchAi(batchTargets.map((p) => p.id));
      const ok = (result.results || []).filter((r) => r.ok && !r.skipped).length;
      const skip = (result.results || []).filter((r) => r.skipped).length;
      const fail = (result.results || []).filter((r) => !r.ok && !r.skipped).length;
      setMsg(`일괄 생성 완료: 성공 ${ok} · 생략 ${skip} · 실패 ${fail}`);
      await refresh(true);
    } catch (e) {
      setMsg(e?.message || "일괄 생성에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm leading-[1.6] text-slate-600">학생용 메인에는 공개동의+승인 글만 보입니다. 여기서 검토해도 조회수는 오르지 않습니다.</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold text-navy-950">관리자 검토</h1>
        <Link to="/admin/dashboard" className="rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] font-medium text-white">
          운영현황 대시보드
        </Link>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || !batchTargets.length}
          onClick={runBatch}
          className="rounded-md bg-navy-900 px-3 py-2 text-[15px] text-white disabled:opacity-40"
        >
          기존 글 AI 일괄 생성 (최대 10건)
        </button>
        <p className="text-sm text-slate-600">공개·승인·AI동의이며 미생성/실패인 글만 대상입니다.</p>
      </div>
      {msg ? <p className="mt-2 text-sm text-navy-800">{msg}</p> : null}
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
      <div className="mt-3 flex flex-wrap gap-2">
        {["전체", "none", "ready", "failed", "pending"].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setAiFilter(s)}
            className={`rounded-full px-3 py-1.5 text-[15px] ${aiFilter === s ? "bg-accent-500 text-white" : "bg-white ring-1 ring-slate-200"}`}
          >
            {s === "전체" ? "AI 전체" : AI_LABEL[s]}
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
              {p.reviewStatus} · {AI_LABEL[p.aiStatus] || "AI 미생성"} · 요약 {p.aiSummary?.length === 3 ? "있음" : "없음"} · 태그 {p.tags?.length || 0}개 · {p.experienceType} · {formatDate(p.createdAt)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
