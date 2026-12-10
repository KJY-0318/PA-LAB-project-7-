import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { EngagementBar } from "../components/EngagementBar";
import { isPublicPost } from "../domain/post";
import { displayAuthor, formatDate, uid } from "../lib/format";
import { useApp } from "../store";

export function PostDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const app = useApp();
  const post = app.store.posts.find((p) => p.id === id);
  const back = "/" + (location.state?.fromSearch ?? "");
  const [reportType, setReportType] = useState("오류 신고");
  const [reportBody, setReportBody] = useState("");
  const [reportMsg, setReportMsg] = useState("");

  useEffect(() => {
    if (post && isPublicPost(post)) app.recordView(post, { adminReview: false });
  }, [post?.id]);

  if (!post || !isPublicPost(post)) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-xl font-bold text-navy-950">게시글을 찾을 수 없습니다</h1>
        <p className="mt-3 text-sm text-slate-600">비공개·미승인 글이거나 주소가 올바르지 않습니다.</p>
        <Link to="/" className="mt-6 inline-block text-accent-600">
          메인으로
        </Link>
      </section>
    );
  }

  return (
    <article className="mx-auto max-w-3xl px-4 py-8">
      <Link to={back} className="text-sm text-accent-600">
        ← 목록으로
      </Link>
      <div className="mt-4 flex flex-wrap gap-2">
        <span className="rounded bg-navy-900 px-2 py-0.5 text-xs font-medium text-white">{post.experienceType}</span>
        <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-accent-600">{post.experienceSubtype}</span>
        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{post.careerField}</span>
      </div>
      <h1 className="mt-3 text-2xl font-bold text-navy-950">{post.title}</h1>
      <p className="mt-2 text-sm text-slate-500">
        {displayAuthor(post)} · {formatDate(post.createdAt)}
      </p>
      <div className="mt-4">
        <EngagementBar
          views={app.viewsOf(post)}
          likes={app.likesOf(post.id)}
          liked={app.liked(post.id)}
          bookmarked={app.bookmarked(post.id)}
          onLike={() => app.toggleLike(post.id)}
          onBookmark={() => app.toggleBookmark(post.id)}
        />
      </div>
      <p className="mt-6 rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-navy-900">{post.shortTip}</p>
      {post.aiSummary.length > 0 && (
        <section className="mt-6">
          <h2 className="text-sm font-semibold text-navy-900">요약</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
            {post.aiSummary.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </section>
      )}
      <div className="mt-6 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{post.content}</div>
      {post.preparationProcess && (
        <section className="mt-6">
          <h2 className="text-sm font-semibold text-navy-900">준비 과정</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{post.preparationProcess}</p>
        </section>
      )}
      {post.difficulties && (
        <section className="mt-6">
          <h2 className="text-sm font-semibold text-navy-900">어려웠던 점</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{post.difficulties}</p>
        </section>
      )}
      {post.adviceToJuniors && (
        <section className="mt-6">
          <h2 className="text-sm font-semibold text-navy-900">후배에게</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{post.adviceToJuniors}</p>
        </section>
      )}
      <dl className="mt-8 grid gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
        <div>경험 세부 유형: {post.experienceSubtype}</div>
        <div>진로 분야: {post.careerField}</div>
        <div>준비기간: {post.preparationPeriod}</div>
      </dl>
      <form
        className="mt-8 space-y-2 rounded-xl border border-slate-200 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          app.addReport({
            id: uid("rp"),
            postId: post.id,
            type: reportType,
            body: reportBody,
            status: "미처리",
            createdAt: new Date().toISOString(),
          });
          setReportMsg("신고가 접수되었습니다.");
          setReportBody("");
        }}
      >
        <h2 className="text-sm font-semibold text-navy-900">오류·신고</h2>
        <select className="h-10 w-full rounded-md border border-slate-300 px-2 text-sm" value={reportType} onChange={(e) => setReportType(e.target.value)}>
          <option>오류 신고</option>
          <option>개인정보 노출</option>
          <option>허위 정보</option>
        </select>
        <textarea className="w-full rounded-md border border-slate-300 p-2 text-sm" rows={3} value={reportBody} onChange={(e) => setReportBody(e.target.value)} required />
        <button type="submit" className="rounded-md bg-navy-900 px-4 py-2 text-sm text-white">
          제출
        </button>
        {reportMsg && <p className="text-xs text-emerald-900">{reportMsg}</p>}
      </form>
    </article>
  );
}
