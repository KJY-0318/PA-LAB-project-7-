import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { EngagementBar } from "../components/EngagementBar";
import { TagList } from "../components/TagList";
import { isPublicPost, relatedPosts } from "../domain/post";
import { displayAuthor, formatDate } from "../lib/format";
import { useApp } from "../store";

export function PostDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const app = useApp();
  const post = app.store.posts.find((p) => p.id === id);
  const related = useMemo(() => relatedPosts(post, app.store.posts, 3), [post, app.store.posts]);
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
        <p className="mt-3 text-base leading-[1.65] text-slate-600">비공개·미승인 글이거나 주소가 올바르지 않습니다.</p>
        <Link to="/" className="mt-6 inline-block text-accent-600">
          메인으로
        </Link>
      </section>
    );
  }

  return (
    <article className="mx-auto max-w-3xl px-4 py-8">
      <Link to={back} className="text-[15px] text-accent-600">
        ← 목록으로
      </Link>
      <div className="mt-4 flex flex-wrap gap-2">
        <span className="rounded bg-navy-900 px-2 py-0.5 text-[13px] font-medium text-white">{post.experienceType}</span>
        <span className="rounded bg-blue-50 px-2 py-0.5 text-[13px] font-medium text-accent-600">{post.experienceSubtype}</span>
        <span className="rounded bg-slate-100 px-2 py-0.5 text-[13px] text-slate-700">{post.careerField}</span>
        {post.isVirtual ? (
          <span className="rounded bg-slate-100 px-2 py-0.5 text-[13px] text-slate-600">가상 예시</span>
        ) : null}
      </div>
      <h1 className="mt-4 text-[1.75rem] font-bold leading-snug text-navy-950 sm:text-[2rem]">{post.title}</h1>
      <p className="mt-3 text-[13px] leading-snug text-slate-600 sm:text-sm">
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
      <p className="mt-6 rounded-lg bg-slate-50 p-5 text-base leading-[1.65] text-navy-900">{post.shortTip}</p>
      {post.aiStatus === "ready" && post.aiSummary.length === 3 ? (
        <section className="mt-6 rounded-xl border border-blue-100 bg-blue-50/60 p-5">
          <h2 className="text-base font-semibold text-navy-900">AI 핵심 3줄 요약</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-base leading-[1.65] text-slate-800">
            {post.aiSummary.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <p className="mt-4 text-[13px] text-slate-500">AI가 원문을 기반으로 생성한 요약입니다.</p>
        </section>
      ) : null}
      {post.tags?.length ? (
        <div className="mt-5">
          <TagList tags={post.tags} />
        </div>
      ) : null}
      <div className="mt-8 whitespace-pre-wrap text-base leading-[1.7] text-slate-800">{post.content}</div>
      {post.preparationProcess && (
        <section className="mt-8">
          <h2 className="text-lg font-semibold text-navy-900">준비 과정</h2>
          <p className="mt-3 whitespace-pre-wrap text-base leading-[1.7] text-slate-700">{post.preparationProcess}</p>
        </section>
      )}
      {post.difficulties && (
        <section className="mt-8">
          <h2 className="text-lg font-semibold text-navy-900">어려웠던 점</h2>
          <p className="mt-3 whitespace-pre-wrap text-base leading-[1.7] text-slate-700">{post.difficulties}</p>
        </section>
      )}
      {post.adviceToJuniors && (
        <section className="mt-8">
          <h2 className="text-lg font-semibold text-navy-900">후배에게</h2>
          <p className="mt-3 whitespace-pre-wrap text-base leading-[1.7] text-slate-700">{post.adviceToJuniors}</p>
        </section>
      )}
      <dl className="mt-8 grid gap-2 rounded-xl border border-slate-200 bg-white p-5 text-sm leading-[1.6] text-slate-600">
        <div>경험 세부 유형: {post.experienceSubtype}</div>
        <div>진로 분야: {post.careerField}</div>
        <div>준비기간: {post.preparationPeriod}</div>
      </dl>
      <form
        className="mt-8 space-y-2 rounded-xl border border-slate-200 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          app
            .addReport({ postId: post.id, type: reportType, body: reportBody })
            .then(() => {
              setReportMsg("신고가 접수되었습니다.");
              setReportBody("");
            })
            .catch((err) => setReportMsg(err?.message || "신고 접수에 실패했습니다."));
        }}
      >
        <h2 className="text-lg font-semibold text-navy-900">오류·신고</h2>
        <select className="h-11 w-full rounded-md border border-slate-300 px-2 text-[15px]" value={reportType} onChange={(e) => setReportType(e.target.value)}>
          <option>오류 신고</option>
          <option>개인정보 노출</option>
          <option>허위 정보</option>
        </select>
        <textarea className="w-full rounded-md border border-slate-300 p-3 text-base" rows={3} value={reportBody} onChange={(e) => setReportBody(e.target.value)} required />
        <button type="submit" className="rounded-md bg-navy-900 px-4 py-2.5 text-[15px] text-white">
          제출
        </button>
        {reportMsg && <p className="text-sm text-emerald-900">{reportMsg}</p>}
      </form>
      {related.length > 0 ? (
        <section className="mt-10">
          <h2 className="text-lg font-semibold text-navy-900">이런 경험도 참고해 보세요</h2>
          <ul className="mt-3 space-y-2">
            {related.map((p) => (
              <li key={p.id}>
                <Link to={`/posts/${p.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-accent-500">
                  <p className="font-semibold text-navy-900">{p.title}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    {p.experienceType} · {p.careerField}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
