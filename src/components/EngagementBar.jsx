import { BookmarkIcon, EyeIcon, HeartIcon } from "./Icons";

export function EngagementBar({
  views,
  likes,
  liked,
  bookmarked,
  onLike,
  onBookmark,
  compact = false,
}) {
  return (
    <div className={`flex items-center gap-3 text-[13px] ${compact ? "text-slate-600" : "text-slate-700"}`}>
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
    </div>
  );
}
