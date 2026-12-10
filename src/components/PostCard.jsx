import { Link, useLocation } from "react-router-dom";
import { displayAuthor, formatDate } from "../lib/format";
import { useApp } from "../store";
import { EngagementBar } from "./EngagementBar";

export function PostCard({ post }) {
  const location = useLocation();
  const app = useApp();
  return (
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-accent-500 hover:shadow-md">
      <Link to={`/posts/${post.id}`} state={{ fromSearch: location.search }} className="flex flex-1 flex-col">
        <div className="flex flex-wrap gap-2">
          <span className="rounded bg-navy-900 px-2 py-0.5 text-xs font-medium text-white">{post.experienceType}</span>
          <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-accent-600">{post.experienceSubtype}</span>
        </div>
        <h2 className="mt-3 line-clamp-2 text-base font-semibold text-navy-900">{post.title}</h2>
        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">{post.shortTip}</p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {post.tags.slice(0, 4).map((t) => (
            <span key={t} className="text-xs text-slate-500">
              #{t}
            </span>
          ))}
        </div>
        <dl className="mt-auto grid grid-cols-2 gap-x-3 gap-y-1 pt-4 text-xs text-slate-500">
          <div>
            <dt className="inline">작성자 </dt>
            <dd className="inline font-medium text-slate-700">{displayAuthor(post)}</dd>
          </div>
          <div>
            <dt className="inline">작성일 </dt>
            <dd className="inline">{formatDate(post.createdAt)}</dd>
          </div>
          <div className="col-span-2">
            <dt className="inline">진로 분야 </dt>
            <dd className="inline">{post.careerField}</dd>
          </div>
        </dl>
      </Link>
      <div className="mt-3 border-t border-slate-100 pt-3">
        <EngagementBar
          compact
          views={app.viewsOf(post)}
          likes={app.likesOf(post.id)}
          liked={app.liked(post.id)}
          bookmarked={app.bookmarked(post.id)}
          onLike={() => app.toggleLike(post.id)}
          onBookmark={() => app.toggleBookmark(post.id)}
        />
      </div>
    </article>
  );
}
