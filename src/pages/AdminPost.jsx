import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { REVIEW_STATUSES } from "../data/constants";
import { useApp } from "../store";

export function AdminPostPage() {
  const { id } = useParams();
  const { store, savePost } = useApp();
  const post = store.posts.find((p) => p.id === id);
  const [status, setStatus] = useState(post?.reviewStatus ?? "검토대기");
  const [reason, setReason] = useState(post?.reviewReason ?? "");
  const [title, setTitle] = useState(post?.title ?? "");
  const [content, setContent] = useState(post?.content ?? "");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!post) return;
    setStatus(post.reviewStatus);
    setReason(post.reviewReason ?? "");
    setTitle(post.title);
    setContent(post.content);
  }, [post?.id]);

  if (!post) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p>게시글을 찾을 수 없습니다.</p>
        <Link to="/admin" className="text-accent-600">
          목록
        </Link>
      </section>
    );
  }

  async function save(nextStatus) {
    const err =
      post.isVirtual
        ? "가상 예시 글은 데이터베이스에서 검토할 수 없습니다."
        : nextStatus === "승인" && post.consent !== "동의"
          ? "공개동의가 없는 게시글은 승인할 수 없습니다."
          : (nextStatus === "반려" || nextStatus === "수정 요청") && !reason.trim()
            ? `${nextStatus} 처리할 때는 사유를 입력해야 합니다.`
            : null;
    if (err) {
      setMsg(err);
      return;
    }
    try {
      await savePost(post, { title, content, reviewStatus: nextStatus, reviewReason: reason });
      setStatus(nextStatus);
      setMsg("저장되었습니다.");
    } catch (e) {
      setMsg(e?.message || "저장에 실패했습니다.");
    }
  }

  return (
    <section className="mx-auto max-w-3xl px-4 py-8">
      <Link to="/admin" className="text-[15px] text-accent-600">
        ← 검토 목록
      </Link>
      <h1 className="mt-3 text-2xl font-bold leading-snug text-navy-950">검토: {post.title}</h1>
      <p className="mt-2 text-sm leading-[1.6] text-slate-600">
        {post.experienceType} · {post.experienceSubtype} · {post.careerField} · 조회수 {post.viewCount || 0} (관리자 열람은 집계하지 않음)
      </p>
      <label className="mt-6 block text-sm font-medium">
        제목
        <input className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2.5 text-base" value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="mt-4 block text-sm font-medium">
        본문
        <textarea className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2.5 text-base leading-[1.65]" rows={10} value={content} onChange={(e) => setContent(e.target.value)} />
      </label>
      <label className="mt-4 block text-sm font-medium">
        처리 사유
        <textarea className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2.5 text-base leading-[1.65]" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <div className="mt-4 flex flex-wrap gap-2">
        {REVIEW_STATUSES.map((s) => (
          <button key={s} type="button" onClick={() => save(s)} className={`rounded-md px-3 py-2 text-[15px] ${s === status ? "bg-navy-900 text-white" : "border border-slate-300"}`}>
            {s}
          </button>
        ))}
      </div>
      {msg && <p className="mt-3 text-sm text-navy-800">{msg}</p>}
    </section>
  );
}
