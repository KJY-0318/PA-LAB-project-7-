import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ContentSection, PreWrap } from "../components/ContentSection";
import { PostOutline } from "../components/PostOutline";
import { RichDocView } from "../components/RichDocView";
import { galleryWithoutPlacedPhotos, sectionVisible, storedSection } from "../domain/sectionBody";
import { DeletePostButton } from "../components/DeletePostButton";
import { PhotoGallery } from "../components/PhotoGallery";
import { formatDate } from "../lib/format";
import { CLEANUP_PENDING_MESSAGE, deletePostRemote, mediaRevisionId, watchPostMedia } from "../lib/postMedia";
import { catalogHttpReason } from "../domain/photoReason";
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
            setPhotoState(visible.length && visible.some((row) => row.url) ? "ready" : visible.length ? "error" : "empty");
            if (visible.length && visible.every((row) => !row.url)) setPhotoError("사진 주소를 발급하지 못했습니다.");
          },
          (err) => {
            setPhotoError(err?.message || "사진을 불러오지 못했습니다.");
            setPhotoState((current) => (current === "ready" ? "ready" : "error"));
            if (import.meta.env.DEV) console.info("[photo]", { step: "mypost-error", code: err?.code || "", httpStatus: err?.httpStatus || 0 });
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
  const source = post.review_status === "승인" ? post : data.revision?.body || post;
  const sections = [
    { id: "section-content", label: "경험 내용", text: source.content || "", doc: storedSection(source.content_doc) },
    { id: "section-preparation", label: "준비 과정", text: source.preparation_process || "", doc: storedSection(source.preparation_doc) },
    { id: "section-difficulties", label: "어려웠던 점", text: source.difficulties || "", doc: storedSection(source.difficulties_doc) },
    { id: "section-advice", label: "후배에게 전하는 말", text: source.advice_to_juniors || "", doc: storedSection(source.advice_doc) },
  ].filter((item) => item.id === "section-content" || sectionVisible(item.text, item.doc));
  const gallery = galleryWithoutPlacedPhotos(photos, sections.map((item) => item.doc));
  const approved = post.review_status === "승인";
  const reason = approved ? "" : post.review_reason;
  return (
    <>
    <article className="mx-auto max-w-3xl space-y-8 px-4 pb-24 pt-8 xl:pb-8">
      <Link to="/mypage" className="text-[15px] text-accent-600">← 마이페이지</Link>
      <header>
        <p className="text-sm text-slate-600">
          {post.review_status} · 제출 {formatDate(post.created_at)} · 최근 수정 {formatDate(post.updated_at)}
        </p>
        <h1 className="mt-2 text-2xl font-bold text-navy-950">{post.title}</h1>
      </header>
      {reason && (post.review_status === "수정 요청" || post.review_status === "반려") ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm leading-[1.65] text-amber-950">검토 사유: {reason}</p>
      ) : null}
      {photoState === "loading" ? <p className="text-sm text-slate-600">사진을 불러오는 중</p> : null}
      {photoState === "empty" ? <p className="text-sm text-slate-600">첨부된 사진이 없습니다.</p> : null}
      {photoState === "error" ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {photoError}
          <button type="button" className="ml-2 min-h-11 rounded-md border border-slate-300 px-3 text-navy-900" onClick={() => window.location.reload()}>사진 다시 불러오기</button>
        </p>
      ) : null}
      {photoState === "ready" && gallery.length ? <PhotoGallery photos={gallery} /> : null}
      {sections.map((item) => (
        <ContentSection key={item.id} id={item.id} title={item.label}>
          {item.doc ? <RichDocView doc={item.doc} photos={photos} photoState={photoState} photoReason={photoState === "error" ? catalogHttpReason(0, "", photoError) : ""} onRetryPhotos={() => window.location.reload()} /> : <PreWrap>{item.text}</PreWrap>}
        </ContentSection>
      ))}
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
    <PostOutline items={sections.map(({ id, label }) => ({ id, label }))} />
    </>
  );
}
