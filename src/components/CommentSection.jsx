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
        className="w-full rounded-md border border-slate-300 p-3 text-base leading-[1.7]"
        rows={3}
        maxLength={COMMENT_MAX}
        value={body}
        placeholder={placeholder}
        onChange={(e) => setBody(e.target.value)}
        required
      />
      {privateChoice ? (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
          비공개 댓글
        </label>
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] text-slate-500">{body.trim().length}/{COMMENT_MAX}</p>
        <button type="submit" disabled={busy} className="rounded-md bg-navy-900 px-4 py-2.5 text-[15px] text-white disabled:opacity-40">
          등록
        </button>
      </div>
      {error ? <p className="text-sm text-red-800">{error}</p> : null}
    </form>
  );
}

function CommentItem({ comment, replies, order, onChanged, onCount }) {
  const app = useApp();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [replying, setReplying] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportType, setReportType] = useState(COMMENT_REPORTS[0]);
  const [reportBody, setReportBody] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const sortedReplies = useMemo(() => {
    return [...replies].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  }, [replies]);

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

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4">
      {comment.deleted ? (
        <p className="text-sm text-slate-500">삭제된 댓글입니다.</p>
      ) : comment.redacted ? (
        <p className="text-sm font-medium text-slate-600">비공개 댓글</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span className="font-medium text-slate-800">{comment.authorLabel}</span>
            {comment.isPostAuthor ? <span className="rounded bg-blue-50 px-2 py-0.5 text-[13px] font-medium text-accent-600">글 작성자</span> : null}
            {comment.isPrivate ? <span className="rounded bg-slate-100 px-2 py-0.5 text-[13px] text-slate-600">비공개</span> : null}
            <span>{formatDateTime(comment.createdAt)}</span>
            {edited(comment) ? <span>수정 {formatDateTime(comment.updatedAt)}</span> : null}
          </div>
          <p className="mt-2 whitespace-pre-wrap text-base leading-[1.7] text-slate-800">{comment.body}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {comment.canReply && app.canSubmit ? (
              <button type="button" className="rounded-md border border-slate-300 px-3 py-1.5 text-[15px]" onClick={() => setReplying((v) => !v)}>
                답글
              </button>
            ) : null}
            {comment.canEdit ? (
              <>
                <button type="button" className="rounded-md border border-slate-300 px-3 py-1.5 text-[15px]" onClick={() => setEditing((v) => !v)}>
                  수정
                </button>
                <button type="button" disabled={busy} className="rounded-md border border-slate-300 px-3 py-1.5 text-[15px] disabled:opacity-40" onClick={remove}>
                  삭제
                </button>
              </>
            ) : null}
            <button type="button" className="rounded-md border border-slate-300 px-3 py-1.5 text-[15px]" onClick={() => setReporting((v) => !v)}>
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
        <ul className="mt-3 space-y-3 border-l border-slate-200 pl-3 sm:pl-4">
          {sortedReplies.map((reply) => (
            <CommentItem key={reply.id} comment={reply} replies={[]} order={order} onChanged={onChanged} onCount={onCount} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function CommentSection({ postId, onCount }) {
  const app = useApp();
  const [comments, setComments] = useState([]);
  const [order, setOrder] = useState("asc");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function reload() {
    const result = await listPostComments(postId);
    setComments(result.comments);
    onCount(result.commentCount);
    return result;
  }

  useEffect(() => {
    let cancelled = false;
    listPostComments(postId)
      .then((result) => {
        if (cancelled) return;
        setComments(result.comments);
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

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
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
      {roots.length === 0 ? <p className="text-sm text-slate-600">아직 댓글이 없습니다.</p> : null}
      <ul className="space-y-3">
        {roots.map((comment) => (
          <CommentItem
            key={comment.id}
            comment={comment}
            replies={repliesOf(comment.id)}
            order={order}
            onChanged={reload}
            onCount={onCount}
          />
        ))}
      </ul>
    </section>
  );
}
