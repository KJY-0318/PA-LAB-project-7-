import { Link } from "react-router-dom";
import { PostCard } from "../components/PostCard";
import { isPublicPost } from "../domain/post";
import { useApp } from "../store";

export function SavedPage() {
  const app = useApp();
  if (!app.authReady || !app.session?.isCampusMember) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-16 text-center">
        <p className="text-base leading-[1.65] text-slate-600">가천대학교 Google 계정으로 로그인하면 경험정보를 볼 수 있어요.</p>
        <Link to="/login" state={{ from: "/saved" }} className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-[#0D2B55] px-4 text-[15px] font-medium text-white">로그인</Link>
      </section>
    );
  }
  const saved = app.myBookmarkIds.map((id) => app.store.posts.find((p) => p.id === id)).filter((p) => p && isPublicPost(p));
  const hidden = app.myBookmarkIds.filter((id) => {
    const p = app.store.posts.find((x) => x.id === id);
    return !p || !isPublicPost(p);
  }).length;

  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-bold text-navy-950">북마크</h1>
      <p className="mt-2 text-base leading-[1.65] text-slate-600">
        북마크는 이 브라우저에만 저장됩니다. 다른 기기나 다른 브라우저와는 자동으로 연동되지 않습니다.
      </p>
      {hidden > 0 && (
        <p className="mt-3 text-sm leading-[1.6] text-slate-600">승인 취소 또는 비공개 처리된 글 {hidden}건은 목록에서 숨겼습니다.</p>
      )}
      <div className="mt-6">
        {saved.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center text-slate-600">
            아직 북마크한 글이 없습니다.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {saved.map((p) => (
              <PostCard key={p.id} post={p} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
