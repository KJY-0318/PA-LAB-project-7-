import { Link } from "react-router-dom";
import { CAREER_FIELDS, EXPERIENCE_TYPES, REVIEW_STATUSES } from "../data/constants";
import { isPublicPost } from "../domain/post";
import { topPublicPostsByViews, totalPublicViews } from "../domain/publicViewStats";
import { formatDate } from "../lib/format";
import { useApp } from "../store";

function Stat({ label, value, to }) {
  const inner = (
    <>
      <p className="text-sm text-slate-600">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-navy-900">{value}</p>
    </>
  );
  if (to) {
    return (
      <Link to={to} className="rounded-xl border border-slate-200 bg-white p-4 hover:border-accent-500">
        {inner}
      </Link>
    );
  }
  return <div className="rounded-xl border border-slate-200 bg-white p-4">{inner}</div>;
}

export function DashboardPage() {
  const { store, likesOf, bookmarksOf, viewsOf } = useApp();
  const posts = store.posts;
  const publicPosts = posts.filter(isPublicPost);
  const byStatus = Object.fromEntries(REVIEW_STATUSES.map((s) => [s, posts.filter((p) => p.reviewStatus === s).length]));
  const byCareer = Object.fromEntries(CAREER_FIELDS.map((c) => [c, posts.filter((p) => p.careerField === c).length]));
  const careerViews = Object.fromEntries(
    CAREER_FIELDS.map((c) => [c, publicPosts.filter((p) => p.careerField === c).reduce((n, p) => n + viewsOf(p), 0)])
  );
  const typeUsage = Object.fromEntries(
    EXPERIENCE_TYPES.map((t) => [
      t,
      {
        count: publicPosts.filter((p) => p.experienceType === t).length,
        views: publicPosts.filter((p) => p.experienceType === t).reduce((n, p) => n + viewsOf(p), 0),
        likes: publicPosts.filter((p) => p.experienceType === t).reduce((n, p) => n + likesOf(p.id), 0),
      },
    ])
  );
  const totalViews = totalPublicViews(posts);
  const totalLikes = publicPosts.reduce((n, p) => n + likesOf(p.id), 0);
  const totalBookmarks = publicPosts.reduce((n, p) => n + bookmarksOf(p.id), 0);
  const openReports = store.reports.filter((r) => r.status === "미처리");
  const userEdits = openReports.filter((r) => r.type === "수정 요청").length;
  const doneInbox = store.reports.filter((r) => r.status === "처리완료").length;
  const aiFailed = posts.filter((p) => p.aiStatus === "failed").length;
  const topViews = topPublicPostsByViews(posts, 5);
  const topLikes = [...publicPosts].sort((a, b) => likesOf(b.id) - likesOf(a.id) || (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 5);
  const maxCareer = Math.max(1, ...CAREER_FIELDS.map((c) => careerViews[c]));

  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <p className="text-sm leading-[1.6] text-slate-600">조회수는 공개 게시물 상세 페이지의 유효 열람 누적 건수이며, 재방문과 새로고침도 각각 집계합니다. 고유 이용자 수를 뜻하지 않습니다. 좋아요는 공개 게시물 기준이며 북마크는 개인 브라우저에만 저장됩니다.</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold text-navy-950">운영현황 대시보드</h1>
        <Link to="/admin" className="text-sm text-accent-600">
          검토 목록
        </Link>
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="전체 등록" value={posts.length} />
        <Stat label="실제 공개 가능 (동의+승인)" value={publicPosts.length} />
        <Stat label="공개글 누적 조회수" value={totalViews} />
        <Stat label="전체 좋아요 수" value={totalLikes} />
        <Stat label="전체 북마크 수" value={totalBookmarks} />
        <Stat label="미처리 신고" value={openReports.filter((r) => r.type !== "수정 요청").length} to="/admin?view=inbox&rs=미처리" />
        <Stat label="이용자 수정 요청" value={userEdits} to="/admin?view=inbox&rt=수정 요청&rs=미처리" />
        <Stat label="처리 완료 신고·요청" value={doneInbox} to="/admin?view=inbox&rs=처리완료" />
        <Stat label="AI 생성 실패" value={aiFailed} to="/admin?ai=failed" />
      </div>
      <h2 className="mt-8 text-xl font-semibold text-navy-900">검토상태별 건수</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {REVIEW_STATUSES.map((s) => (
          <Stat key={s} label={s} value={byStatus[s]} to={`/admin?status=${encodeURIComponent(s)}`} />
        ))}
      </div>
      <h2 className="mt-8 text-xl font-semibold text-navy-900">경험유형별 이용 현황</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {EXPERIENCE_TYPES.map((t) => (
          <Stat key={t} label={`${t} (공개 ${typeUsage[t].count} · 조회 ${typeUsage[t].views} · 좋아요 ${typeUsage[t].likes})`} value={typeUsage[t].count} />
        ))}
      </div>
      <h2 className="mt-8 text-xl font-semibold text-navy-900">진로 분야별 조회수</h2>
      <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-white p-4">
        {CAREER_FIELDS.map((d) => (
          <div key={d}>
            <div className="mb-1 flex justify-between text-[15px]">
              <span>{d}</span>
              <span>{careerViews[d]}</span>
            </div>
            <div className="h-3 rounded bg-slate-100">
              <div className="h-3 rounded bg-navy-800" style={{ width: `${(careerViews[d] / maxCareer) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm leading-[1.6] text-slate-600">참고: 분야별 게시글 수 {[CAREER_FIELDS.map((c) => `${c} ${byCareer[c]}`).join(", ")]}</p>
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="text-xl font-semibold text-navy-900">조회수가 높은 게시글 TOP 5</h2>
          <ul className="mt-3 space-y-2 text-[15px] leading-snug">
            {topViews.map((d) => (
              <li key={d.id}>
                <Link to={`/admin/posts/${d.id}`} className="text-navy-900 hover:underline">
                  {d.title}
                </Link>
                <span className="text-slate-600"> · 조회 {viewsOf(d)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="text-xl font-semibold text-navy-900">좋아요가 많은 게시글 TOP 5</h2>
          <ul className="mt-3 space-y-2 text-[15px] leading-snug">
            {topLikes.map((d) => (
              <li key={d.id}>
                <Link to={`/admin/posts/${d.id}`} className="text-navy-900 hover:underline">
                  {d.title}
                </Link>
                <span className="text-slate-600"> · 좋아요 {likesOf(d.id)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <h2 className="mt-8 text-xl font-semibold text-navy-900">최근 등록</h2>
      <ul className="mt-3 space-y-2 text-[15px] leading-snug">
        {[...posts]
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
          .slice(0, 5)
          .map((d) => (
            <li key={d.id}>
              <Link to={`/admin/posts/${d.id}`} className="text-navy-900 hover:underline">
                {d.title}
              </Link>
              <span className="text-slate-600"> · {formatDate(d.createdAt)}</span>
            </li>
          ))}
      </ul>
    </section>
  );
}
