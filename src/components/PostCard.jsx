import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { postExcerpt } from "../domain/post";
import { searchableAiTags } from "../domain/search";
import { formatDate, publicDisplayAuthor } from "../lib/format";
import { useApp } from "../store";
import { EngagementBar } from "./EngagementBar";
import { MemberPrompt } from "./MemberPrompt";
import { TagList } from "./TagList";

export function PostCard({ post }) {
  const location = useLocation();
  const app = useApp();
  const [prompt, setPrompt] = useState(false);
  const locked = app.authReady && !app.session?.isCampusMember;
  const body = (
    <>
      {prompt ? <MemberPrompt returnPath={`/posts/${post.id}`} onClose={() => setPrompt(false)} /> : null}
    <article className="flex h-full flex-col rounded-xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-accent-500 hover:shadow-md">
      {locked ? (
        <button type="button" onClick={() => setPrompt(true)} className="flex flex-1 flex-col text-left">
          <PreviewBody post={post} />
        </button>
      ) : (
      <Link to={`/posts/${post.id}`} state={{ fromSearch: location.search }} className="flex flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded bg-navy-900 px-2 py-0.5 text-[13px] font-medium text-white">{post.experienceType}</span>
          {post.careerField ? (
            <span className="rounded bg-blue-50 px-2 py-0.5 text-[13px] font-medium text-accent-600">{post.careerField}</span>
          ) : null}
          {post.isVirtual ? (
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[13px] text-slate-600">가상 예시</span>
          ) : null}
          {post.photoCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-[13px] text-slate-600">
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
                <path fill="currentColor" d="M9 4.5h6l1.2 2H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h3.8L9 4.5Zm3 11a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5Z" />
              </svg>
              사진 {post.photoCount}
            </span>
          ) : null}
        </div>
        <h2 className="mt-4 line-clamp-2 min-h-[3.05rem] text-lg font-semibold leading-snug text-navy-900">{post.title}</h2>
        {locked ? null : <p className="mt-3 line-clamp-3 min-h-[4.95rem] text-base leading-[1.65] text-slate-700">{postExcerpt(post)}</p>}
        <dl className="mt-auto grid grid-cols-2 gap-x-3 gap-y-1.5 pt-5 text-[13px] leading-snug text-slate-600 sm:text-sm">
          {locked ? null : (
          <div>
            <dt className="inline">작성자 </dt>
            <dd className="inline font-medium text-slate-800">{publicDisplayAuthor(post)}</dd>
          </div>
          )}
          <div>
            <dt className="inline">작성일 </dt>
            <dd className="inline">{formatDate(post.createdAt)}</dd>
          </div>
        </dl>
      </Link>
      )}
      {locked ? null : (
      <div className="mt-4 min-h-8">
        {searchableAiTags(post).length ? <TagList tags={searchableAiTags(post)} limit={4} /> : null}
      </div>
      )}
      {locked ? null : (
      <div className="mt-4 border-t border-slate-100 pt-4">
        <EngagementBar
          compact
          views={app.viewsOf(post)}
          likes={app.likesOf(post.id)}
          comments={post.commentCount || 0}
          liked={app.liked(post.id)}
          bookmarked={app.bookmarked(post.id)}
          onLike={() => app.toggleLike(post.id)}
          onBookmark={() => app.toggleBookmark(post.id)}
        />
      </div>
      )}
    </article>
    </>
  );
  return body;
}

function PreviewBody({ post }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-navy-900 px-2 py-0.5 text-[13px] font-medium text-white">{post.experienceType}</span>
        {post.careerField ? <span className="rounded bg-blue-50 px-2 py-0.5 text-[13px] font-medium text-accent-600">{post.careerField}</span> : null}
        {post.experienceSubtype ? <span className="rounded bg-slate-100 px-2 py-0.5 text-[13px] text-slate-700">{post.experienceSubtype}</span> : null}
      </div>
      <h2 className="mt-4 line-clamp-2 min-h-[3.05rem] text-lg font-semibold leading-snug text-navy-900">{post.title}</h2>
      {post.shortTip ? <p className="mt-3 truncate whitespace-nowrap text-base leading-[1.65] text-slate-700">{post.shortTip}</p> : null}
      {searchableAiTags(post).length ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {searchableAiTags(post).slice(0, 2).map((tag) => (
            <span key={tag} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[13px] text-slate-700">
              #{tag}
            </span>
          ))}
        </div>
      ) : null}
      <p className="mt-4 text-[13px] text-slate-600">작성일 {formatDate(post.createdAt)}</p>
    </>
  );
}
