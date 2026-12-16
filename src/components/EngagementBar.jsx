import { Link } from "react-router-dom";
import { BookmarkIcon, EyeIcon, HeartIcon } from "./Icons";

export function EngagementBar({
  views,
  likes,
  comments = 0,
  liked,
  bookmarked,
  onLike,
  onBookmark,
  commentTo,
  onOpenComments,
  compact = false,
}) {
  return (
    <div className={`flex w-full items-center gap-3 text-[13px] ${compact ? "text-slate-600" : "text-slate-700"}`}>
      <span className="inline-flex items-center gap-1" title="조회수">
        <EyeIcon />
        <span>{views}</span>
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onLike?.();
        }}
        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 ${liked ? "text-red-600" : "hover:bg-slate-50"}`}
        aria-pressed={liked}
        aria-label="좋아요"
      >
        <HeartIcon filled={liked} />
        <span>{likes}</span>
      </button>
      {commentTo ? (
        <Link to={commentTo} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-slate-50" aria-label="댓글 창으로 이동">
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
            <path fill="currentColor" d="M5 5.5h14a2 2 0 0 1 2 2v7.2a2 2 0 0 1-2 2H9.2L5 20.2V5.5Z" />
          </svg>
          <span>{comments}</span>
        </Link>
      ) : (
        <span className="inline-flex items-center gap-1" title="댓글">
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
            <path fill="currentColor" d="M5 5.5h14a2 2 0 0 1 2 2v7.2a2 2 0 0 1-2 2H9.2L5 20.2V5.5Z" />
          </svg>
          <span>{comments}</span>
        </span>
      )}
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onBookmark?.();
        }}
        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 ${bookmarked ? "text-accent-600" : "hover:bg-slate-50"}`}
        aria-pressed={bookmarked}
        aria-label="북마크"
      >
        <BookmarkIcon filled={bookmarked} />
        <span>{bookmarked ? "저장됨" : "저장"}</span>
      </button>
      {onOpenComments ? (
        <button
          type="button"
          onClick={onOpenComments}
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-[#d5e2f2] px-2.5 py-1 font-medium text-[#0D2B55] hover:bg-slate-50"
          aria-label="댓글 창으로 이동"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
            <path fill="currentColor" d="M5 5.5h14a2 2 0 0 1 2 2v7.2a2 2 0 0 1-2 2H9.2L5 20.2V5.5Z" />
          </svg>
          댓글{comments > 0 ? ` ${comments}` : ""}
        </button>
      ) : null}
    </div>
  );
}
