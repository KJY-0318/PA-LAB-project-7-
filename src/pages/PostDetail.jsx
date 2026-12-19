import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { CommentSection } from "../components/CommentSection";
import { ContentSection, PreWrap } from "../components/ContentSection";
import { PostOutline } from "../components/PostOutline";
import { RichDocView } from "../components/RichDocView";
import { PhotoGallery } from "../components/PhotoGallery";
import { watchPostMedia } from "../lib/postMedia";
import { EngagementBar } from "../components/EngagementBar";
import { TagList } from "../components/TagList";
import { REPORT_TYPES } from "../data/constants";
import { isPublicPost, relatedPosts } from "../domain/post";
import { searchableAiTags } from "../domain/search";
import { beginPageViewAttempt } from "../domain/pageView";
import { galleryWithoutPlacedPhotos, sectionVisible, storedSection } from "../domain/sectionBody";
import { parseSummaryItem } from "../domain/aiSummary";
import { formatDate, publicDisplayAuthor } from "../lib/format";
import { useApp } from "../store";
import { MemberPrompt } from "../components/MemberPrompt";

const SUMMARY_ICON_PATHS = {
  "book-open": ["M12 7v14", "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"],
  "pen-line": ["M13 21h8", "M15 5l4 4", "M12.5 7.5l-8.1 8.1a2 2 0 0 0-.5.9L3 21l4.5-.9a2 2 0 0 0 .9-.5l8.1-8.1"],
  briefcase: ["M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16", "M2 8h20v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"],
  award: ["M12 15a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M8.21 13.89 7 23l5-3 5 3-1.21-9.12"],
  "graduation-cap": ["M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z", "M22 10v6", "M6 12v4c0 2 2.7 4 6 4s6-2 6-4v-4"],
  globe: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M2 12h20", "M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z"],
  users: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M16 3.128a4 4 0 0 1 0 7.744", "M22 21v-2a4 4 0 0 0-3-3.87", "M9 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"],
  lightbulb: ["M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5", "M9 18h6", "M10 22h4"],
  target: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z", "M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"],
  wrench: ["M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"],
  calendar: ["M8 2v4", "M16 2v4", "M3 10h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"],
  headphones: ["M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"],
  flag: ["M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z", "M4 22v-7"],
  "message-circle": ["M7.9 20A9 9 0 1 0 4 16.1L2 22z"],
};

function SummaryIcon({ name }) {
  const paths = SUMMARY_ICON_PATHS[name] || SUMMARY_ICON_PATHS.lightbulb;
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-[#EDF3FC] text-[#0D2B55]" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </span>
  );
}

function SummaryList({ items }) {
  if (items.every((item) => item.kind === "plain")) {
    return (
      <ol className="list-decimal space-y-2 pl-5 text-base leading-[1.8] text-slate-800">
        {items.map((item) => (
          <li key={item.text}>{item.text}</li>
        ))}
      </ol>
    );
  }
  return (
    <div className="space-y-[18px]">
      {items.map((item) =>
        item.kind === "plain" ? (
          <p key={item.text} className="text-base leading-[1.8] text-slate-800">{item.text}</p>
        ) : (
          <article key={`${item.icon}-${item.headline}`} className="grid grid-cols-[36px_minmax(0,1fr)] items-start gap-x-3">
            <SummaryIcon name={item.icon} />
            <div className="min-w-0">
              <p className="text-[17px] font-bold leading-snug text-[#0D2B55] sm:text-[18px]">{item.headline}</p>
              <p className="mt-1.5 whitespace-pre-wrap text-[14px] font-normal leading-7 text-[#475569] sm:text-[15px]">{item.detail}</p>
            </div>
          </article>
        ),
      )}
    </div>
  );
}

export function PostDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const app = useApp();
  const post = app.store.posts.find((p) => p.id === id);
  const related = useMemo(() => relatedPosts(post, app.store.posts, 3), [post, app.store.posts]);
  const back = "/" + (location.state?.fromSearch ?? "");
  const reportedCommentId = new URLSearchParams(location.search).get("comment") || "";
  const [reportType, setReportType] = useState("오류 신고");
  const [reportBody, setReportBody] = useState("");
  const [reportMsg, setReportMsg] = useState("");
  const [photos, setPhotos] = useState([]);
  const [photoState, setPhotoState] = useState("loading");
  const [photoError, setPhotoError] = useState("");
  const lastViewAttempt = useRef(null);

  const toComments = new URLSearchParams(location.search).get("view") === "comments";
  useLayoutEffect(() => {
    if (!toComments) return undefined;
    const node = document.getElementById("comments");
    if (!node) return undefined;
    const top = node.getBoundingClientRect().top + window.scrollY - 16;
    window.scrollTo(0, Math.max(0, top));
    return undefined;
  }, [toComments, post?.id, photoState]);

  useEffect(() => {
    if (!app.session?.isCampusMember || !post || !isPublicPost(post)) return undefined;
    return watchPostMedia(
      post.id,
      null,
      (rows) => {
        const visible = rows.filter((row) => row.published && !row.revision_id);
        setPhotos(visible);
        setPhotoError("");
        setPhotoState(visible.length && visible.some((row) => row.url) ? "ready" : visible.length ? "error" : "empty");
        if (visible.length && visible.every((row) => !row.url)) setPhotoError("사진 주소를 발급하지 못했습니다.");
      },
      (err) => {
        setPhotoError(err?.message || "사진을 불러오지 못했습니다.");
        setPhotoState((current) => (current === "ready" ? "ready" : "error"));
      },
    );
  }, [post?.id, app.session?.isCampusMember]);

  useEffect(() => {
    if (lastViewAttempt.current?.postId !== id) lastViewAttempt.current = { postId: id, requestId: "" };
    if (!app.session?.isCampusMember || lastViewAttempt.current.requestId || !post) return;
    const attempt = beginPageViewAttempt(post, null);
    if (!attempt) return;
    lastViewAttempt.current = attempt;
    app.recordView(post, { requestId: attempt.requestId });
  }, [id, post?.id, post?.consent, post?.reviewStatus, app.session?.isCampusMember]);

  if (!app.authReady) {
    return <section className="mx-auto max-w-3xl px-4 py-16 text-center text-base text-slate-600">로그인 상태를 확인하는 중입니다.</section>;
  }
  if (!app.session?.isCampusMember) {
    return <MemberPrompt returnPath={`/posts/${id}`} />;
  }

  if (!post || !isPublicPost(post)) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-xl font-bold text-navy-950">게시글을 찾을 수 없습니다</h1>
        <p className="mt-3 text-base leading-[1.65] text-slate-600">
          {reportedCommentId
            ? "신고된 댓글의 게시글을 열 수 없습니다. 글이 삭제되었거나 공개 상태가 아닙니다."
            : "비공개·미승인 글이거나 주소가 올바르지 않습니다."}
        </p>
        <Link to="/" className="mt-6 inline-block text-accent-600">
          메인으로
        </Link>
      </section>
    );
  }

  const contentDoc = storedSection(post.contentDoc);
  const preparationDoc = storedSection(post.preparationDoc);
  const difficultiesDoc = storedSection(post.difficultiesDoc);
  const adviceDoc = storedSection(post.adviceDoc);
  const gallery = galleryWithoutPlacedPhotos(photos, [contentDoc, preparationDoc, difficultiesDoc, adviceDoc]);
  const outline = [
    { id: "section-content", label: "경험 내용" },
    sectionVisible(post.preparationProcess, preparationDoc) ? { id: "section-preparation", label: "준비 과정" } : null,
    sectionVisible(post.difficulties, difficultiesDoc) ? { id: "section-difficulties", label: "어려웠던 점" } : null,
    sectionVisible(post.adviceToJuniors, adviceDoc) ? { id: "section-advice", label: "후배에게 전하는 말" } : null,
  ].filter(Boolean);

  return (
    <>
    <article className="mx-auto max-w-3xl space-y-8 px-4 pb-24 pt-8 xl:pb-8">
      <Link to={back} className="text-[15px] text-accent-600">
        ← 목록으로
      </Link>
      <header className="border-b border-slate-200 pb-6">
        <div className="flex flex-wrap gap-2">
          <span className="rounded bg-navy-900 px-2 py-0.5 text-[13px] font-medium text-white">{post.experienceType}</span>
          {post.careerField ? (
            <span className="rounded bg-blue-50 px-2 py-0.5 text-[13px] font-medium text-accent-600">{post.careerField}</span>
          ) : null}
        </div>
        <h1 className="mt-4 text-[1.75rem] font-bold leading-snug text-navy-950 sm:text-[2rem]">{post.title}</h1>
        <p className="mt-3 text-[13px] leading-snug text-slate-600 sm:text-sm">
          {publicDisplayAuthor(post)} · {formatDate(post.createdAt)}
        </p>
        <div className="mt-4">
          <EngagementBar
            views={app.viewsOf(post)}
            likes={app.likesOf(post.id)}
            comments={post.commentCount || 0}
            liked={app.liked(post.id)}
            bookmarked={app.bookmarked(post.id)}
            onLike={() => app.toggleLike(post.id)}
            onBookmark={() => app.toggleBookmark(post.id)}
            onOpenComments={() => {
              const node = document.getElementById("comments");
              if (!node) return;
              const top = node.getBoundingClientRect().top + window.scrollY - 16;
              window.scrollTo(0, Math.max(0, top));
            }}
          />
        </div>
      </header>

      {post.aiConsent === "동의" && post.aiStatus === "ready" && post.aiSummary.length === 3 ? (
        <ContentSection title="AI 핵심 3줄 요약" tone="ai">
          <SummaryList items={post.aiSummary.map(parseSummaryItem)} />
          <p className="mt-4 text-[13px] text-slate-500">AI가 원문을 기반으로 생성한 요약입니다.</p>
        </ContentSection>
      ) : null}

      {searchableAiTags(post).length ? (
        <ContentSection title="태그" tone="muted">
          <TagList tags={searchableAiTags(post)} />
        </ContentSection>
      ) : null}

      {photoState === "loading" ? <p className="text-sm text-slate-600">사진을 불러오는 중</p> : null}
      {photoState === "empty" ? <p className="text-sm text-slate-600">첨부된 사진이 없습니다.</p> : null}
      {photoState === "error" ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{photoError}</p> : null}
      {photoState === "ready" && gallery.length ? <PhotoGallery photos={gallery} /> : null}

      <ContentSection id="section-content" title="경험 내용">
        {contentDoc ? <RichDocView doc={contentDoc} photos={photos} photoState={photoState} photoReason={photoState === "error" ? "catalog" : ""} /> : <PreWrap>{post.content}</PreWrap>}
      </ContentSection>

      {sectionVisible(post.preparationProcess, preparationDoc) ? (
        <ContentSection id="section-preparation" title="준비 과정">
          {preparationDoc ? <RichDocView doc={preparationDoc} photos={photos} photoState={photoState} photoReason={photoState === "error" ? "catalog" : ""} /> : <PreWrap>{post.preparationProcess}</PreWrap>}
        </ContentSection>
      ) : null}

      {sectionVisible(post.difficulties, difficultiesDoc) ? (
        <ContentSection id="section-difficulties" title="어려웠던 점">
          {difficultiesDoc ? <RichDocView doc={difficultiesDoc} photos={photos} photoState={photoState} photoReason={photoState === "error" ? "catalog" : ""} /> : <PreWrap>{post.difficulties}</PreWrap>}
        </ContentSection>
      ) : null}

      {sectionVisible(post.adviceToJuniors, adviceDoc) ? (
        <ContentSection id="section-advice" title="후배에게 전하는 말">
          {adviceDoc ? <RichDocView doc={adviceDoc} photos={photos} photoState={photoState} photoReason={photoState === "error" ? "catalog" : ""} /> : <PreWrap>{post.adviceToJuniors}</PreWrap>}
        </ContentSection>
      ) : null}

      <ContentSection title="경험 정보" tone="muted" compact>
        <dl className="grid gap-x-4 gap-y-1 text-sm leading-snug text-slate-800 sm:grid-cols-3">
          <div>글 종류: {post.experienceType}</div>
          {post.careerField ? <div>진로 분야: {post.careerField}</div> : null}
          <div>준비기간: {post.preparationPeriod}</div>
        </dl>
      </ContentSection>

      {related.length > 0 ? (
        <ContentSection title="이런 경험도 참고해 보세요" tone="muted" compact>
          <ul className="space-y-1.5">
            {related.map((p) => (
              <li key={p.id}>
                <Link to={`/posts/${p.id}`} state={{ fromSearch: location.state?.fromSearch }} className="block rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 hover:border-[#0D2B55]">
                  <p className="font-semibold leading-snug text-navy-950">{p.title}</p>
                  <p className="text-sm text-slate-700">
                    {p.experienceType} · {p.careerField}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </ContentSection>
      ) : null}

      <CommentSection postId={post.id} highlightId={reportedCommentId} onCount={(count) => app.patchCommentCount(post.id, count)} />

      <form
        className="space-y-2 rounded-xl border border-slate-200 bg-white p-5"
        onSubmit={(e) => {
          e.preventDefault();
          app
            .addReport({ postId: post.id, type: reportType, body: reportBody })
            .then(() => {
              setReportMsg(reportType === "수정 요청" ? "수정 요청이 접수되었습니다." : "신고가 접수되었습니다.");
              setReportBody("");
            })
            .catch((err) => setReportMsg(err?.message || "접수에 실패했습니다."));
        }}
      >
        <h2 className="text-lg font-semibold text-navy-900">오류·신고·수정 요청</h2>
        <p className="text-sm text-slate-600">수정 요청은 관리자가 내용을 확인한 뒤 처리합니다. 게시글 상태가 바로 바뀌지는 않습니다.</p>
        <select className="h-11 w-full rounded-md border border-slate-300 px-2 text-[15px]" value={reportType} onChange={(e) => setReportType(e.target.value)}>
          {REPORT_TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <textarea className="w-full rounded-md border border-slate-300 p-3 text-base leading-[1.7]" rows={3} value={reportBody} onChange={(e) => setReportBody(e.target.value)} required />
        <button type="submit" className="rounded-md bg-navy-900 px-4 py-2.5 text-[15px] text-white">
          제출
        </button>
        {reportMsg && <p className="text-sm text-emerald-900">{reportMsg}</p>}
      </form>
    </article>
    <PostOutline items={outline} />
    </>
  );
}
