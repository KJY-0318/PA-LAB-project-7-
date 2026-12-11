import { Link, useLocation } from "react-router-dom";

export function TagList({ tags, limit }) {
  const location = useLocation();
  const list = (tags || []).slice(0, limit || tags?.length || 0);
  if (!list.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {list.map((t) => (
        <Link
          key={t}
          to={`/?tag=${encodeURIComponent(t)}`}
          state={{ fromSearch: location.search }}
          onClick={(e) => e.stopPropagation()}
          className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[13px] text-slate-700 hover:bg-blue-50 hover:text-accent-600"
        >
          #{t}
        </Link>
      ))}
    </div>
  );
}
