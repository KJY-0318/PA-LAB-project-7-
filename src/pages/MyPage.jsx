import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { DeletePostButton } from "../components/DeletePostButton";
import { deletePostComment, listCommentsOnMyPosts, listMyComments } from "../lib/commentRepo";
import { formatDate, formatDateTime } from "../lib/format";
import { CLEANUP_PENDING_MESSAGE, deletePostRemote } from "../lib/postMedia";
import { listMySubmissions } from "../lib/postRepo";
import { useApp } from "../store";
import { myWithdrawal, requestWithdrawal } from "../lib/withdrawalRepo";

const FILTERS = ["전체", "검토대기", "승인", "수정 요청", "반려", "비공개"];
const COMMENT_SETUP = "댓글 목록 기능이 데이터베이스에 아직 연결되지 않았습니다. Supabase SQL Editor에서 supabase/my-comments.sql 을 한 번 실행하면 이 칸에 댓글이 표시됩니다.";

function commentLoadError(text, fallback) {
  if (text.includes("list_my_comments") || text.includes("list_comments_on_my_posts")) return COMMENT_SETUP;
  return text || fallback;
}

export function MyPage() {
  const { session, authReady, isAdmin, refresh } = useApp();
  const location = useLocation();
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [filter, setFilter] = useState("전체");
  const [notice, setNotice] = useState(location.state?.notice || "");
  const [myComments, setMyComments] = useState([]);
  const [commentError, setCommentError] = useState("");
  const [commentsBusy, setCommentsBusy] = useState(true);
  const [deletingCommentId, setDeletingCommentId] = useState("");
  const [received, setReceived] = useState([]);
  const [receivedError, setReceivedError] = useState("");
  const [receivedBusy, setReceivedBusy] = useState(true);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [withdrawStatus, setWithdrawStatus] = useState("");
  const [withdrawError, setWithdrawError] = useState("");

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

  useEffect(() => {
    if (!authReady || !session?.userId) return undefined;
    let cancelled = false;
    setWithdrawStatus("");
    setWithdrawError("");
    setWithdrawOpen(false);
    myWithdrawal().then((row) => {
      if (!cancelled && row?.status) setWithdrawStatus(row.status);
    }).catch(() => {
      if (!cancelled) setWithdrawError("탈퇴 신청 상태를 확인하지 못했습니다. 새로고침해 주세요.");
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, session?.userId]);

  useEffect(() => {
    if (!authReady || !session?.userId) return undefined;
    let cancelled = false;
    setCommentsBusy(true);
    listMyComments()
      .then((list) => {
        if (!cancelled) {
          setMyComments(list.filter((row) => !row.deleted));
          setCommentError("");
        }
      })
      .catch((e) => {
        if (cancelled) return;
        const text = String(e?.message || "");
        setCommentError(commentLoadError(text, "내가 단 댓글을 불러오지 못했습니다."));
      })
      .finally(() => {
        if (!cancelled) setCommentsBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, session?.userId]);

  async function removeMyComment(id) {
    if (!session?.userId) return;
    if (!window.confirm("내가 단 이 댓글을 삭제할까요? 달린 답글은 남고, 삭제 기록은 보관됩니다.")) return;
    setDeletingCommentId(id);
    setCommentError("");
    try {
      await deletePostComment(id);
      setMyComments((current) => current.filter((row) => row.id !== id));
      setNotice("댓글을 삭제했습니다.");
    } catch (err) {
      setCommentError(err?.message || "댓글을 삭제하지 못했습니다.");
    } finally {
      setDeletingCommentId("");
    }
  }

  useEffect(() => {
    if (!authReady || !session?.userId) return undefined;
    let cancelled = false;
    setReceivedBusy(true);
    listCommentsOnMyPosts()
      .then((list) => {
        if (!cancelled) {
          setReceived(list);
          setReceivedError("");
        }
      })
      .catch((e) => {
        if (!cancelled) setReceivedError(commentLoadError(String(e?.message || ""), "내 글에 달린 댓글을 불러오지 못했습니다."));
      })
      .finally(() => {
        if (!cancelled) setReceivedBusy(false);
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
        {isAdmin ? "관리자 계정" : "가천대학교 인증 회원"} · 이 계정으로 등록한 글만 보입니다.
        {isAdmin ? " 전체 게시글 검토는 관리자 페이지에서 합니다." : ""}
      </p>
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
      <div className="mt-10">
        <h2 className="text-xl font-semibold text-navy-950">내 글에 달린 댓글</h2>
        <p className="mt-2 text-sm leading-[1.65] text-slate-600">내가 게시한 글에 다른 사람이 남긴 댓글과 답글입니다. 비공개 댓글도 작성자에게는 내용이 보입니다.</p>
        {receivedError ? <p className="mt-4 text-sm text-red-800">{receivedError}</p> : null}
        {receivedBusy ? <p className="mt-4 text-slate-600">댓글을 불러오는 중입니다.</p> : null}
        {!receivedBusy && !receivedError && received.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-slate-600">내 글에 달린 댓글이 없습니다.</p>
        ) : null}
        {!receivedBusy && received.length > 0 ? (
          <ul className="mt-4 space-y-3">
            {received.map((row) => (
              <li key={row.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  {row.post_public ? (
                    <Link to={`/posts/${row.post_id}?view=comments`} className="text-lg font-semibold text-navy-900">{row.post_title || "게시글"}</Link>
                  ) : (
                    <p className="text-lg font-semibold text-navy-900">{row.post_title || "게시글"}</p>
                  )}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[13px] text-slate-700">
                    {row.deleted ? "삭제됨" : row.is_private ? "비공개" : "공개"}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  {row.author_label || "회원"} · {formatDateTime(row.created_at)}
                  {row.parent_id ? " · 답글" : " · 댓글"}
                </p>
                <p className="mt-3 whitespace-pre-wrap text-base leading-[1.65] text-slate-800">{row.deleted ? "삭제된 댓글입니다." : row.body}</p>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="mt-10">
        <h2 className="text-xl font-semibold text-navy-950">내가 단 댓글</h2>
        <p className="mt-2 text-sm leading-[1.65] text-slate-600">이 계정으로 작성한 댓글과 답글입니다.</p>
        {commentError ? <p className="mt-4 text-sm text-red-800">{commentError}</p> : null}
        {commentsBusy ? <p className="mt-4 text-slate-600">댓글을 불러오는 중입니다.</p> : null}
        {!commentsBusy && !commentError && myComments.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-slate-600">아직 단 댓글이 없습니다.</p>
        ) : null}
        {!commentsBusy && myComments.length > 0 ? (
          <ul className="mt-4 space-y-3">
            {myComments.map((row) => (
              <li key={row.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  {row.post_public ? (
                    <Link to={`/posts/${row.post_id}?view=comments`} className="text-lg font-semibold text-navy-900">{row.post_title || "게시글"}</Link>
                  ) : (
                    <p className="text-lg font-semibold text-navy-900">{row.post_title || "게시글"}</p>
                  )}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[13px] text-slate-700">
                    {row.deleted ? "삭제됨" : row.is_private ? "비공개" : "공개"}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  {formatDateTime(row.created_at)}
                  {row.parent_id ? " · 답글" : " · 댓글"}
                  {row.post_public ? "" : " · 지금은 공개 글이 아닙니다"}
                </p>
                <p className="mt-3 whitespace-pre-wrap text-base leading-[1.65] text-slate-800">{row.body}</p>
                <div className="mt-3">
                  <button type="button" disabled={deletingCommentId === row.id} onClick={() => removeMyComment(row.id)} className="rounded-md border border-slate-300 px-3 py-2 text-[15px] disabled:opacity-40">
                    댓글 삭제
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="mt-10">
        {withdrawError && <p role="alert" className="text-sm text-red-800">{withdrawError}</p>}
        {withdrawStatus && <p className="text-sm text-slate-600">회원 탈퇴 신청 상태: {withdrawStatus}</p>}
        {!withdrawStatus && !withdrawError && <button type="button" className="mt-2 text-sm text-slate-500 underline" onClick={() => setWithdrawOpen(true)}>회원 탈퇴 신청</button>}
      </div>
      {withdrawOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 px-4 py-6 sm:items-center" role="presentation">
          <div role="dialog" aria-modal="true" aria-labelledby="withdraw-title" className="w-full max-w-md rounded-xl bg-white p-5 shadow-lg">
            <h2 id="withdraw-title" className="text-lg font-bold text-navy-950">회원 탈퇴 신청</h2>
            <p className="mt-2 text-sm leading-[1.65] text-slate-700">신청을 접수하면 운영자가 확인한 뒤 계정과 작성 글, 사진, 댓글의 개인정보를 삭제합니다. 처리 전에는 개인정보 처리방침의 이메일로 취소할 수 있습니다. 처리 후에는 복구가 어렵습니다. 브라우저에 저장된 북마크와 임시저장은 직접 지워 주세요.</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="rounded-md border border-slate-300 px-3 py-2 text-[15px]" onClick={() => setWithdrawOpen(false)}>취소</button>
              <button
                type="button"
                disabled={withdrawBusy || Boolean(withdrawStatus)}
                className="rounded-md bg-navy-900 px-3 py-2 text-[15px] text-white disabled:opacity-40"
                onClick={async () => {
                  if (!session?.userId || withdrawBusy) return;
                  setWithdrawBusy(true);
                  try {
                    const result = await requestWithdrawal();
                    setWithdrawStatus(result.status || "접수");
                    setWithdrawOpen(false);
                    setNotice("회원 탈퇴 신청이 접수되었습니다. 계정은 아직 삭제되지 않았습니다.");
                  } catch (err) {
                    setError(err?.message || "탈퇴 신청을 저장하지 못했습니다.");
                  } finally {
                    setWithdrawBusy(false);
                  }
                }}
              >
                신청하기
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
