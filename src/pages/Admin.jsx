import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DeletePostButton } from "../components/DeletePostButton";
import { REVIEW_STATUSES } from "../data/constants";
import { CLEANUP_PENDING_MESSAGE, deletePostRemote } from "../lib/postMedia";
import { adminDeleteComment, listAdminComments } from "../lib/commentRepo";
import { displayAuthor, formatDate, formatDateTime, visibilityLabel } from "../lib/format";
import { useApp } from "../store";
import { listWithdrawals } from "../lib/withdrawalRepo";

const HIDDEN_COMMENT_CARDS = "itgo-admin-hidden-comment-cards";

function hiddenCommentIds() {
  try {
    const parsed = JSON.parse(localStorage.getItem(HIDDEN_COMMENT_CARDS) || "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

const AI_LABEL = {
  none: "AI 미생성",
  pending: "AI 생성 중",
  ready: "AI 완료",
  failed: "AI 실패",
  skipped: "AI 생략",
};

function CountLink({ to, label, value, active, warn }) {
  return (
    <Link
      to={to}
      className={`rounded-xl border p-4 transition ${
        active ? "border-navy-900 bg-navy-900 text-white" : "border-slate-200 bg-white hover:border-accent-500"
      }`}
    >
      <p className={`text-sm ${active ? "text-slate-200" : "text-slate-600"}`}>{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${active ? "text-white" : warn && value ? "text-orange-800" : "text-navy-900"}`}>{value}</p>
    </Link>
  );
}

export function AdminPage() {
  const { store, batchAi, refresh, resolveReport, runtimeConfig, setTestMode, isAdmin } = useApp();
  const [params, setParams] = useSearchParams();
  const view = ["inbox", "comments"].includes(params.get("view")) ? params.get("view") : "posts";
  const status = REVIEW_STATUSES.includes(params.get("status")) ? params.get("status") : "전체";
  const aiFilter = params.get("ai") || "전체";
  const reportStatus = params.get("rs") || "미처리";
  const reportType = params.get("rt") || "전체";
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [comments, setComments] = useState([]);
  const [commentsError, setCommentsError] = useState("");
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [hiddenCards, setHiddenCards] = useState(hiddenCommentIds);
  const [withdrawals, setWithdrawals] = useState([]);
  const [withdrawalError, setWithdrawalError] = useState("");

  useEffect(() => {
    if (!isAdmin) return undefined;
    let cancelled = false;
    listWithdrawals()
      .then((rows) => {
        if (!cancelled) setWithdrawals(rows);
      })
      .catch((err) => {
        if (!cancelled) setWithdrawalError(err?.message || "탈퇴 신청을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  function patch(next) {
    const merged = {
      view,
      status,
      ai: aiFilter,
      rs: reportStatus,
      rt: reportType,
      ...next,
    };
    const p = new URLSearchParams();
    if (merged.view === "inbox" || merged.view === "comments") p.set("view", merged.view);
    if (merged.status && merged.status !== "전체") p.set("status", merged.status);
    if (merged.ai && merged.ai !== "전체") p.set("ai", merged.ai);
    if (merged.view === "inbox") {
      if (merged.rs && merged.rs !== "전체") p.set("rs", merged.rs);
      if (merged.rt && merged.rt !== "전체") p.set("rt", merged.rt);
    }
    setParams(p, { replace: true });
  }

  const posts = useMemo(() => {
    let list = status === "전체" ? store.posts : store.posts.filter((p) => p.reviewStatus === status);
    if (aiFilter !== "전체") list = list.filter((p) => (p.aiStatus || "none") === aiFilter);
    return [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }, [store.posts, status, aiFilter]);

  const reports = useMemo(() => {
    return (store.reports || [])
      .filter((r) => (reportStatus === "전체" ? true : r.status === reportStatus))
      .filter((r) => (reportType === "전체" ? true : r.type === reportType))
      .sort((a, b) => String(b.createdAt) > String(a.createdAt) ? 1 : -1);
  }, [store.reports, reportStatus, reportType]);

  const openReports = (store.reports || []).filter((r) => r.status === "미처리");
  const userEdits = openReports.filter((r) => r.type === "수정 요청");
  const otherOpen = openReports.filter((r) => r.type !== "수정 요청");
  const doneInbox = (store.reports || []).filter((r) => r.status === "처리완료");
  const waiting = store.posts.filter((p) => p.reviewStatus === "검토대기").length;
  const approved = store.posts.filter((p) => p.reviewStatus === "승인").length;
  const revisionPosts = store.posts.filter((p) => p.reviewStatus === "수정 요청").length;
  const aiFailed = store.posts.filter((p) => p.aiStatus === "failed").length;

  const batchTargets = store.posts
    .filter((p) => p.consent === "동의" && p.reviewStatus === "승인" && p.aiConsent === "동의" && (p.aiStatus === "none" || p.aiStatus === "failed"))
    .slice(0, 10);

  useEffect(() => {
    if (view !== "comments") return undefined;
    let cancelled = false;
    setCommentsLoading(true);
    listAdminComments()
      .then((rows) => {
        if (!cancelled) {
          setComments(rows);
          setCommentsError("");
        }
      })
      .catch((err) => {
        if (!cancelled) setCommentsError(err?.message || "댓글을 불러오지 못했습니다.");
      })
      .finally(() => {
        if (!cancelled) setCommentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [view]);

  function hideDeletedCard(id) {
    if (!isAdmin) return;
    if (!window.confirm("이 카드를 관리자 댓글 목록에서 제거할까요? 댓글 삭제 기록은 그대로 남습니다.")) return;
    const next = new Set(hiddenCards);
    next.add(id);
    localStorage.setItem(HIDDEN_COMMENT_CARDS, JSON.stringify([...next]));
    setHiddenCards(next);
  }

  async function removeComment(id) {
    if (!window.confirm("이 댓글을 삭제할까요? 달린 답글은 남습니다.")) return;
    setBusy(true);
    setMsg("");
    try {
      await adminDeleteComment(id);
      setComments((rows) => rows.map((row) => (row.id === id ? { ...row, deleted: true, body: null } : row)));
      await refresh(true);
      setMsg("댓글을 삭제했습니다.");
    } catch (err) {
      setMsg(err?.message || "댓글을 삭제하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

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

  async function markDone(id) {
    setBusy(true);
    setMsg("");
    try {
      await resolveReport(id, "처리완료");
      setMsg("처리 완료로 변경했습니다.");
    } catch (e) {
      setMsg(e?.message || "처리에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  }

  const postById = (id) => store.posts.find((p) => p.id === id);

  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm leading-[1.6] text-slate-600">
        학생용 메인에는 공개동의+승인 글만 보입니다. 신규 글 검토와 이용자 신고는 따로 관리합니다.
      </p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold text-navy-950">관리자 검토</h1>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/team" className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-[15px] font-medium text-navy-900">
            관리자 관리
          </Link>
          <Link to="/admin/dashboard" className="rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] font-medium text-white">
            운영현황 대시보드
          </Link>
        </div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <CountLink to="/admin?status=검토대기" label="검토대기 게시글" value={waiting} active={view === "posts" && status === "검토대기"} />
        <CountLink to="/admin?status=승인" label="승인 게시글" value={approved} active={view === "posts" && status === "승인"} />
        <CountLink to="/admin?status=수정 요청" label="수정 요청 상태 게시글" value={revisionPosts} active={view === "posts" && status === "수정 요청"} />
        <CountLink to="/admin?view=inbox&rt=수정 요청&rs=미처리" label="이용자 수정 요청" value={userEdits.length} active={view === "inbox" && reportType === "수정 요청"} warn />
        <CountLink to="/admin?view=inbox&rs=미처리" label="미처리 신고" value={otherOpen.length} active={view === "inbox" && reportStatus === "미처리" && reportType === "전체"} warn />
        <CountLink to="/admin?view=inbox&rs=처리완료" label="처리 완료 신고·요청" value={doneInbox.length} active={view === "inbox" && reportStatus === "처리완료"} />
        <CountLink to="/admin?ai=failed" label="AI 생성 실패" value={aiFailed} active={view === "posts" && aiFilter === "failed"} warn />
      </div>
      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-sm font-medium text-navy-900">테스트 모드 {runtimeConfig?.testMode ? "켜짐" : "꺼짐"}</p>
        <p className="mt-1 text-sm leading-[1.6] text-slate-600">
          게스트 체험과 비로그인 열람은 더 이상 제공하지 않습니다. 이 스위치는 기존 설정을 바꿀 뿐이며, 기존 계정과 게시글은 삭제되지 않습니다.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setMsg("");
            try {
              const on = await setTestMode(!runtimeConfig?.testMode);
              setMsg(on ? "테스트 모드 값을 켰습니다. 게스트 열람은 열리지 않습니다." : "테스트 모드 값을 껐습니다.");
            } catch (e) {
              setMsg(e?.message || "테스트 모드를 변경하지 못했습니다.");
            } finally {
              setBusy(false);
            }
          }}
          className="mt-3 rounded-md bg-navy-900 px-3 py-2 text-[15px] text-white disabled:opacity-40"
        >
          테스트 모드 {runtimeConfig?.testMode ? "끄기" : "켜기"}
        </button>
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
      {store.reportsError ? <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{store.reportsError}</p> : null}

      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" onClick={() => patch({ view: "posts", status: "전체", ai: "전체" })} className={`rounded-full px-3 py-1.5 text-[15px] ${view === "posts" ? "bg-navy-900 text-white" : "bg-white ring-1 ring-slate-200"}`}>
          게시글
        </button>
        <button type="button" onClick={() => patch({ view: "inbox", rs: "미처리", rt: "전체" })} className={`rounded-full px-3 py-1.5 text-[15px] ${view === "inbox" ? "bg-navy-900 text-white" : "bg-white ring-1 ring-slate-200"}`}>
          신고·이용자 요청 {openReports.length ? `(${openReports.length})` : ""}
        </button>
        <button type="button" onClick={() => patch({ view: "comments" })} className={`rounded-full px-3 py-1.5 text-[15px] ${view === "comments" ? "bg-navy-900 text-white" : "bg-white ring-1 ring-slate-200"}`}>
          댓글
        </button>
      </div>

      {view === "comments" ? (
        <ul className="mt-4 space-y-2">
          {commentsError ? (
            <li className="rounded-xl border border-red-200 bg-red-50 px-6 py-8 text-center text-base text-red-800">{commentsError}</li>
          ) : commentsLoading ? (
            <li className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-center text-base text-slate-600">댓글을 불러오는 중입니다.</li>
          ) : comments.filter((row) => !hiddenCards.has(row.id)).length === 0 ? (
            <li className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-base text-slate-600">댓글이 없습니다.</li>
          ) : (
            comments.filter((row) => !hiddenCards.has(row.id)).map((row) => (
              <li key={row.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-lg font-semibold text-navy-900">{row.post_title || "연결된 게시글"}</p>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[13px] text-slate-700">
                    {row.deleted ? "삭제됨" : row.is_private ? "비공개" : "공개"}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  {row.author_label || "회원"} · {formatDateTime(row.created_at)}
                  {row.parent_id ? " · 답글" : " · 댓글"}
                </p>
                <p className="mt-3 whitespace-pre-wrap text-base leading-[1.65] text-slate-800">{row.deleted ? "삭제된 댓글입니다." : row.body}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link to={`/admin/posts/${row.post_id}`} className="rounded-md bg-navy-900 px-3 py-2 text-[15px] text-white">게시글 검토</Link>
                  {row.deleted ? (
                    <button type="button" onClick={() => hideDeletedCard(row.id)} className="rounded-md border border-slate-300 px-3 py-2 text-[15px]">
                      목록에서 제거
                    </button>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => removeComment(row.id)} className="rounded-md border border-slate-300 px-3 py-2 text-[15px] disabled:opacity-40">
                      댓글 삭제
                    </button>
                  )}
                </div>
              </li>
            ))
          )}
        </ul>
      ) : view === "posts" ? (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            {["전체", ...REVIEW_STATUSES].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => patch({ view: "posts", status: s })}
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
                onClick={() => patch({ view: "posts", ai: s })}
                className={`rounded-full px-3 py-1.5 text-[15px] ${aiFilter === s ? "bg-accent-500 text-white" : "bg-white ring-1 ring-slate-200"}`}
              >
                {s === "전체" ? "AI 전체" : AI_LABEL[s]}
              </button>
            ))}
          </div>
          <ul className="mt-4 space-y-2">
            {posts.length === 0 ? (
              <li className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-base text-slate-600">
                {store.dbError ? store.dbError : "해당 조건의 게시글이 없습니다."}
              </li>
            ) : null}
            {posts.map((p) => (
              <li key={p.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <Link to={`/admin/posts/${p.id}`} className="text-lg font-semibold leading-snug text-navy-900 hover:underline">
                  {p.title}
                </Link>
                <p className="mt-2 text-sm leading-snug text-slate-600">
                  {p.reviewStatus} · {AI_LABEL[p.aiStatus] || "AI 미생성"} · {p.experienceType} · {formatDate(p.createdAt)}
                </p>
                <p className="mt-1 text-sm leading-snug text-slate-600">
                  입력 이름: {p.authorName || "미입력"} · 공개 범위: {visibilityLabel(p.visibility)} · 공개 표시: {displayAuthor(p)}
                </p>
                <div className="mt-3">
                  <DeletePostButton
                    title={p.title}
                    requireReason
                    onConfirm={async (reason) => {
                      const deleted = await deletePostRemote(p.id, p.editVersion, reason);
                      setMsg(deleted.cleanupPending ? CLEANUP_PENDING_MESSAGE : "게시글을 삭제했습니다.");
                      await refresh(true);
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            {["미처리", "처리완료", "전체"].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => patch({ view: "inbox", rs: s })}
                className={`rounded-full px-3 py-1.5 text-[15px] ${reportStatus === s ? "bg-navy-900 text-white" : "bg-white ring-1 ring-slate-200"}`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {["전체", "수정 요청", "오류 신고", "개인정보 노출", "허위 정보"].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => patch({ view: "inbox", rt: s })}
                className={`rounded-full px-3 py-1.5 text-[15px] ${reportType === s ? "bg-accent-500 text-white" : "bg-white ring-1 ring-slate-200"}`}
              >
                {s}
              </button>
            ))}
          </div>
          <ul className="mt-4 space-y-2">
            {store.reportsError ? (
              <li className="rounded-xl border border-red-200 bg-red-50 px-6 py-8 text-center text-base text-red-800">{store.reportsError}</li>
            ) : reports.length === 0 ? (
              <li className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-base text-slate-600">해당 조건의 신고·요청이 없습니다.</li>
            ) : (
              reports.map((r) => {
                const post = postById(r.postId);
                return (
                  <li key={r.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-accent-600">{r.commentId ? `댓글 · ${r.type}` : r.type}</p>
                        <p className="mt-1 text-lg font-semibold text-navy-900">{post?.title || "연결된 게시글을 찾을 수 없습니다"}</p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[13px] text-slate-700">{r.status}</span>
                    </div>
                    <p className="mt-3 whitespace-pre-wrap text-base leading-[1.65] text-slate-800">{r.body}</p>
                    <p className="mt-2 text-sm text-slate-600">{formatDateTime(r.createdAt)}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {r.commentId ? (
                        <Link to={`/posts/${r.postId}?comment=${r.commentId}`} className="rounded-md bg-navy-900 px-3 py-2 text-[15px] text-white">
                          댓글 보기
                        </Link>
                      ) : post ? (
                        <Link to={`/admin/posts/${post.id}`} className="rounded-md bg-navy-900 px-3 py-2 text-[15px] text-white">
                          게시글 검토
                        </Link>
                      ) : null}
                      {r.status !== "처리완료" ? (
                        <button type="button" disabled={busy} onClick={() => markDone(r.id)} className="rounded-md border border-slate-300 px-3 py-2 text-[15px] disabled:opacity-40">
                          처리 완료
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </>
      )}
      <div className="mt-8">
        <h2 className="text-lg font-semibold text-navy-900">회원 탈퇴 신청</h2>
        <p className="mt-1 text-sm text-slate-600">접수만 표시합니다. 계정 삭제는 이 화면에서 실행하지 않습니다.</p>
        {withdrawalError ? <p className="mt-2 text-sm text-red-800">{withdrawalError}</p> : null}
        {withdrawals.length === 0 && !withdrawalError ? <p className="mt-2 text-sm text-slate-600">접수된 탈퇴 신청이 없습니다.</p> : null}
        <ul className="mt-2 space-y-2">
          {withdrawals.map((row) => (
            <li key={row.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
              접수번호 {row.id} · {row.status} · {row.created_at ? formatDateTime(row.created_at) : ""}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
