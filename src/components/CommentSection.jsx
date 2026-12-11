import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { commentBodyError, COMMENT_MAX, normalizeCommentBody } from "../lib/commentRules";
import { createPostComment, deletePostComment, listPostComments, updatePostComment } from "../lib/commentRepo";
import { formatDateTime } from "../lib/format";
import { useApp } from "../store";

const COMMENT_REPORTS = ["오류 신고", "개인정보 노출", "허위 정보"];

function edited(comment) {
  if (!comment.createdAt || !comment.updatedAt) return false;
  return new Date(comment.updatedAt).getTime() - new Date(comment.createdAt).getTime() > 1000;
}

function CommentForm({ privateChoice, onSubmit, busy, placeholder }) {
  const [body, setBody] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [error, setError] = useState("");

  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        const next = commentBodyError(body);
        if (next) {
          setError(next);
          return;
        }
        setError("");
        onSubmit(normalizeCommentBody(body), privateChoice ? isPrivate : false)
          .then(() => {
            setBody("");
            setIsPrivate(false);
          })
          .catch((err) => setError(err?.message || "등록하지 못했습니다."));
      }}
    >
      <textarea
        className="min-h-28 w-full rounded-md border border-slate-300 bg-white p-3 text-base leading-7"
        rows={4}
        maxLength={COMMENT_MAX}
        value={body}
        placeholder={placeholder}
        onChange={(e) => setBody(e.target.value)}
        required
      />
      {privateChoice ? (
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
          <input className="h-4 w-4" type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
          비공개 댓글
        </label>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-slate-500">{body.trim().length}/{COMMENT_MAX}</p>
        <button type="submit" disabled={busy} className="rounded-md bg-navy-900 px-4 py-2.5 text-[15px] text-white disabled:opacity-40">
          등록
        </button>
      </div>
      {error ? <p className="text-sm text-red-800">{error}</p> : null}
    </form>
  );
}

function CommentItem({ comment, replies, highlightId, onChanged, onCount, nested = false }) {
  const app = useApp();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [replying, setReplying] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportType, setReportType] = useState(COMMENT_REPORTS[0]);
  const [reportBody, setReportBody] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const highlighted = Boolean(highlightId) && highlightId === comment.id;
  const sortedReplies = useMemo(() => {
    return [...replies].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  }, [replies]);

  useEffect(() => {
    if (!highlighted) return undefined;
    const node = document.getElementById(`comment-${comment.id}`);
    node?.scrollIntoView({ behavior: "smooth", block: "center" });
    return undefined;
  }, [highlighted, comment.id]);

  async function saveEdit(e) {
    e.preventDefault();
    const next = commentBodyError(draft);
    if (next) {
      setNote(next);
      return;
    }
    setBusy(true);
    setNote("");
    try {
      await updatePostComment(comment.id, normalizeCommentBody(draft));
      setEditing(false);
      await onChanged();
    } catch (err) {
      setNote(err?.message || "수정하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("이 댓글을 삭제할까요? 달린 답글은 남습니다.")) return;
    setBusy(true);
    try {
      const result = await deletePostComment(comment.id);
      onCount(result.commentCount);
      await onChanged();
    } catch (err) {
      setNote(err?.message || "삭제하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  const shell = comment.deleted
    ? "py-1"
    : nested
    ? highlighted
      ? "rounded-md bg-amber-50 px-3 py-2"
      : comment.redacted || comment.isPrivate
        ? "rounded-md bg-slate-50 px-3 py-2"
        : "px-1 py-2"
    : highlighted
      ? "rounded-xl border border-amber-400 bg-amber-50 p-4 sm:p-5"
      : comment.redacted || comment.isPrivate
        ? "rounded-xl border border-slate-300 bg-slate-100 p-4 sm:p-5"
        : "rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5";
  const actionClass = nested
    ? "rounded px-2 py-1 text-[13px] text-slate-600 hover:bg-slate-100"
    : "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[15px] text-navy-900 shadow-sm";

  return (
    <li id={`comment-${comment.id}`} className={`scroll-mt-24 ${shell}`}>
      {highlighted ? <p className="mb-2 text-[13px] font-medium text-amber-900">신고된 댓글</p> : null}
      {comment.deleted ? (
        <p className="text-sm leading-6 text-slate-500">{highlighted ? "신고된 댓글이 삭제되었습니다." : "삭제된 댓글입니다."}</p>
      ) : comment.redacted ? (
        <p className="flex items-center gap-2 text-sm font-medium leading-6 text-slate-700">
          <span aria-hidden="true">🔒</span>
          비공개 댓글
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
            <span className="font-medium text-navy-900">{comment.authorLabel}</span>
            {comment.authorLabel === "관리자" ? <span className="rounded bg-navy-900 px-2 py-0.5 text-[13px] font-medium text-white">관리자</span> : null}
            {comment.isPostAuthor ? <span className="rounded bg-blue-50 px-2 py-0.5 text-[13px] font-medium text-accent-600">글 작성자</span> : null}
            {comment.isPrivate ? (
              <span className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[13px] text-slate-700 ring-1 ring-slate-300">
                <span aria-hidden="true">🔒</span>
                비공개
              </span>
            ) : null}
            <span>{formatDateTime(comment.createdAt)}</span>
            {edited(comment) ? <span>수정 {formatDateTime(comment.updatedAt)}</span> : null}
          </div>
          <p className={`whitespace-pre-wrap text-slate-800 ${nested ? "mt-2 text-[15px] leading-6" : "mt-3 text-base leading-7"}`}>{comment.body}</p>
          <div className={`flex flex-wrap gap-2 ${nested ? "mt-2" : "mt-4"}`}>
            {comment.canReply && app.canSubmit ? (
              <button type="button" className={actionClass} onClick={() => setReplying((v) => !v)}>
                답글 달기
              </button>
            ) : null}
            {comment.canEdit ? (
              <>
                <button type="button" className={actionClass} onClick={() => setEditing((v) => !v)}>
                  수정
                </button>
                <button type="button" disabled={busy} className={`${actionClass} disabled:opacity-40`} onClick={remove}>
                  삭제
                </button>
              </>
            ) : null}
            <button type="button" className={actionClass} onClick={() => setReporting((v) => !v)}>
              신고
            </button>
          </div>
          {editing ? (
            <form className="mt-3 space-y-2" onSubmit={saveEdit}>
              <textarea className="w-full rounded-md border border-slate-300 p-3 text-base leading-[1.7]" rows={3} maxLength={COMMENT_MAX} value={draft} onChange={(e) => setDraft(e.target.value)} />
              <button type="submit" disabled={busy} className="rounded-md bg-navy-900 px-4 py-2.5 text-[15px] text-white disabled:opacity-40">저장</button>
            </form>
          ) : null}
          {reporting ? (
            <form
              className="mt-3 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!reportBody.trim()) return;
                setBusy(true);
                app
                  .addReport({ postId: comment.postId, commentId: comment.id, type: reportType, body: reportBody.trim() })
                  .then(() => {
                    setReportBody("");
                    setReporting(false);
                    setNote("신고가 접수되었습니다.");
                  })
                  .catch((err) => setNote(err?.message || "신고를 접수하지 못했습니다."))
                  .finally(() => setBusy(false));
              }}
            >
              <select className="h-11 w-full rounded-md border border-slate-300 px-2 text-[15px]" value={reportType} onChange={(e) => setReportType(e.target.value)}>
                {COMMENT_REPORTS.map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
              <textarea className="w-full rounded-md border border-slate-300 p-3 text-base" rows={2} value={reportBody} onChange={(e) => setReportBody(e.target.value)} required />
              <button type="submit" disabled={busy} className="rounded-md bg-navy-900 px-4 py-2.5 text-[15px] text-white disabled:opacity-40">신고 제출</button>
            </form>
          ) : null}
        </>
      )}
      {replying && comment.canReply ? (
        <div className="mt-3">
          <CommentForm
            busy={busy}
            placeholder="답글을 입력해 주세요."
            onSubmit={async (body) => {
              setBusy(true);
              try {
                const result = await createPostComment({ postId: comment.postId, parentId: comment.id, body, isPrivate: false });
                onCount(result.commentCount);
                setReplying(false);
                await onChanged();
              } finally {
                setBusy(false);
              }
            }}
          />
        </div>
      ) : null}
      {note ? <p className="mt-2 text-sm text-slate-700">{note}</p> : null}
      {sortedReplies.length ? (
        <ul className="mt-3 space-y-1 border-l border-slate-300 pl-3 sm:ml-1 sm:pl-4">
          {sortedReplies.map((reply) => (
            <CommentItem key={reply.id} comment={reply} replies={[]} highlightId={highlightId} onChanged={onChanged} onCount={onCount} nested />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function CommentSection({ postId, highlightId = "", onCount }) {
  const app = useApp();
  const [comments, setComments] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [order, setOrder] = useState("asc");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function reload() {
    const result = await listPostComments(postId);
    setComments(result.comments);
    setLoaded(true);
    onCount(result.commentCount);
    return result;
  }

  useEffect(() => {
    let cancelled = false;
    listPostComments(postId)
      .then((result) => {
        if (cancelled) return;
        setComments(result.comments);
        setLoaded(true);
        onCount(result.commentCount);
        setError("");
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || "댓글을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [postId]);

  const roots = useMemo(() => {
    const items = comments.filter((row) => !row.parentId);
    items.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) * (order === "asc" ? 1 : -1));
    return items;
  }, [comments, order]);
  const repliesOf = (id) => comments.filter((row) => row.parentId === id);
  const highlighted = comments.find((row) => row.id === highlightId);

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-navy-900">댓글</h2>
        <div className="flex gap-2">
          {[
            ["asc", "등록순"],
            ["desc", "최신순"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setOrder(value)}
              className={`rounded-full px-3 py-1.5 text-[15px] ${order === value ? "bg-navy-900 text-white" : "bg-white ring-1 ring-slate-200"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {error ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p> : null}
      {loaded && highlightId && highlighted?.deleted ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">신고된 댓글이 삭제되었습니다. 해당 위치의 안내를 확인해 주세요.</p>
      ) : null}
      {loaded && highlightId && !highlighted ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">신고된 댓글을 이 글에서 찾지 못했습니다.</p>
      ) : null}
      <div className="space-y-3 border-b border-slate-200 pb-5">
      {app.canSubmit ? (
        <CommentForm
          privateChoice
          busy={busy}
          placeholder="댓글을 입력해 주세요. 기본값은 공개 댓글입니다."
          onSubmit={async (body, isPrivate) => {
            setBusy(true);
            try {
              const result = await createPostComment({ postId, body, isPrivate });
              onCount(result.commentCount);
              await reload();
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm leading-[1.6] text-slate-700">
          {app.session?.userId
            ? "테스트 모드가 꺼져 있어 게스트는 댓글을 작성할 수 없습니다."
            : "로그인 후 댓글을 작성할 수 있습니다."}{" "}
          {!app.session?.userId ? (
            <Link to="/login" state={{ from: `/posts/${postId}` }} className="text-accent-600">
              로그인
            </Link>
          ) : null}
        </p>
      )}
      </div>
      {roots.length === 0 ? <p className="text-sm leading-6 text-slate-600">아직 댓글이 없습니다.</p> : null}
      <ul className="space-y-4">
        {roots.map((comment) => (
          <CommentItem
            key={comment.id}
            comment={comment}
            replies={repliesOf(comment.id)}
            highlightId={highlightId}
            onChanged={reload}
            onCount={onCount}
          />
        ))}
      </ul>
    </section>
  );
}
