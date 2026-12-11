import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ContentSection, PreWrap } from "../components/ContentSection";
import { DeletePostButton } from "../components/DeletePostButton";
import { PhotoGallery } from "../components/PhotoGallery";
import { formatDate } from "../lib/format";
import { CLEANUP_PENDING_MESSAGE, deletePostRemote, mediaRevisionId, watchPostMedia } from "../lib/postMedia";
import { getMyPost } from "../lib/postRepo";
import { useApp } from "../store";

export function MyPostPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAdmin } = useApp();
  const [data, setData] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [photoState, setPhotoState] = useState("loading");
  const [photoError, setPhotoError] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let stop = () => {};
    getMyPost(id)
      .then((next) => {
        if (cancelled) return;
        setData(next);
        stop = watchPostMedia(
          id,
          mediaRevisionId(next.revision),
          (rows) => {
            const visible = rows.filter((photo) => photo.published || !photo.revision_id);
            setPhotos(visible);
            setPhotoError("");
            setPhotoState(visible.length ? "ready" : "empty");
          },
          (err) => {
            setPhotoError(err?.message || "사진을 불러오지 못했습니다.");
            setPhotoState((current) => (current === "ready" ? "ready" : "error"));
          },
        );
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || "게시글을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
      stop();
    };
  }, [id]);

  if (error) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-xl font-bold text-navy-950">게시글을 열 수 없습니다</h1>
        <p className="mt-3 text-slate-600">{error}</p>
        <Link to="/mypage" className="mt-6 inline-block text-accent-600">마이페이지</Link>
      </section>
    );
  }
  if (!data?.post) {
    return <section className="mx-auto max-w-3xl px-4 py-16 text-center text-slate-600">불러오는 중입니다.</section>;
  }
  const post = data.post;
  const reason = data.revision?.review_reason || post.review_reason;
  return (
    <article className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <Link to="/mypage" className="text-[15px] text-accent-600">← 마이페이지</Link>
      <header>
        <p className="text-sm text-slate-600">
          {post.review_status} · 제출 {formatDate(post.created_at)} · 최근 수정 {formatDate(post.updated_at)}
          {data.revision ? ` · 수정본 ${data.revision.status}` : ""}
        </p>
        <h1 className="mt-2 text-2xl font-bold text-navy-950">{post.title}</h1>
      </header>
      {reason && (post.review_status === "수정 요청" || post.review_status === "반려" || data.revision?.status === "수정 요청" || data.revision?.status === "반려") ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm leading-[1.65] text-amber-950">검토 사유: {reason}</p>
      ) : null}
      {post.review_status === "승인" && (data.revision?.status === "검토대기" || data.revision?.status === "수정 요청") ? (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm leading-[1.65] text-slate-700">
          이전에 제출한 수정본이 남아 있습니다. 지금 공개 중인 내용은 현재 승인본이며, 수정하면 재검토 없이 공개본에 반영됩니다. 이전 수정본은 그 내용을 덮어쓰지 않습니다.
        </p>
      ) : null}
      {photoState === "loading" ? <p className="text-sm text-slate-600">사진을 불러오는 중</p> : null}
      {photoState === "empty" ? <p className="text-sm text-slate-600">첨부된 사진이 없습니다.</p> : null}
      {photoState === "error" ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{photoError}</p> : null}
      {photoState === "ready" ? <PhotoGallery photos={photos} /> : null}
      <ContentSection title="본문"><PreWrap>{post.content}</PreWrap></ContentSection>
      <div className="flex flex-wrap gap-2">
        <Link to={`/mypage/posts/${post.id}/edit`} className="rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] text-white">
          {post.review_status === "수정 요청" ? "수정 후 재제출" : "수정하기"}
        </Link>
        <DeletePostButton
          title={post.title}
          requireReason={isAdmin}
          onConfirm={async (reason) => {
            const deleted = await deletePostRemote(post.id, post.edit_version, reason);
            navigate("/mypage", { state: { notice: deleted.cleanupPending ? CLEANUP_PENDING_MESSAGE : "게시글을 삭제했습니다." } });
          }}
        />
      </div>
    </article>
  );
}
