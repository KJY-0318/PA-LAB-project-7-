import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ContentSection } from "../components/ContentSection";
import { PostOutline } from "../components/PostOutline";
import { RichDocView } from "../components/RichDocView";
import { RichTextEditor } from "../components/RichTextEditor";
import { editorToSummary, summaryToEditor } from "../domain/aiSummary";
import { galleryWithoutPlacedPhotos, storedSection } from "../domain/sectionBody";
import { DeletePostButton } from "../components/DeletePostButton";
import { PhotoGallery } from "../components/PhotoGallery";
import { CLEANUP_PENDING_MESSAGE, deletePostRemote, watchPostMedia } from "../lib/postMedia";
import { catalogHttpReason } from "../domain/photoReason";
import { CAREER_FIELDS, EXPERIENCE_TYPES, REVIEW_STATUSES } from "../data/constants";
import { displayAuthor, visibilityLabel } from "../lib/format";
import { useApp } from "../store";

const input = "mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base leading-[1.65]";
const CAREER_CHOICES = [
  { label: "공무원", value: "공무원" },
  { label: "공기업", value: "공기업" },
  { label: "사기업", value: "사기업" },
  { label: "전문직", value: "전문직" },
  { label: "대학원", value: "대학원 진학" },
  { label: "기타", value: "기타" },
];
const ACTIVITY_CHOICES = [
  { label: "인턴", value: "인턴십" },
  { label: "공모전", value: "공모전" },
  { label: "대외활동", value: "대외활동" },
  { label: "교환학생", value: "교환학생" },
  { label: "현장실습", value: "현장실습" },
  { label: "동아리·학회", value: "동아리 및 학회" },
  { label: "봉사활동", value: "봉사활동" },
  { label: "기타", value: "기타" },
];

function withStoredChoice(choices, stored) {
  if (!stored || choices.some((item) => item.value === stored)) return choices;
  return [{ label: stored, value: stored }, ...choices];
}
const readingInput = "mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-3 text-[17px] leading-[1.8] text-slate-900 sm:text-[18px]";

export function AdminPostPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { store, savePost, generateAi, saveAi, refresh } = useApp();
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const post = store.posts.find((p) => p.id === id);
  const relatedReports = (store.reports || []).filter((r) => r.postId === id);
  const [status, setStatus] = useState(post?.reviewStatus ?? "검토대기");
  const [reason, setReason] = useState(post?.reviewReason ?? "");
  const [title, setTitle] = useState(post?.title ?? "");
  const [experienceType, setExperienceType] = useState(post?.experienceType ?? "");
  const [careerField, setCareerField] = useState(post?.careerField ?? "");
  const [experienceSubtype, setExperienceSubtype] = useState(post?.experienceSubtype ?? "");
  const [content, setContent] = useState(post?.content ?? "");
  const [preparationProcess, setPreparationProcess] = useState(post?.preparationProcess ?? "");
  const [difficulties, setDifficulties] = useState(post?.difficulties ?? "");
  const [adviceToJuniors, setAdviceToJuniors] = useState(post?.adviceToJuniors ?? "");
  const [docs, setDocs] = useState({
    contentDoc: post?.contentDoc || null,
    preparationDoc: post?.preparationDoc || null,
    difficultiesDoc: post?.difficultiesDoc || null,
    adviceDoc: post?.adviceDoc || null,
  });
  const [summaryText, setSummaryText] = useState(summaryToEditor(post?.aiSummary));
  const [tagsText, setTagsText] = useState((post?.aiTags || []).join(", "));
  const [msg, setMsg] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [photos, setPhotos] = useState([]);
  const [photoState, setPhotoState] = useState("loading");
  const [photoError, setPhotoError] = useState("");
  const [photoReason, setPhotoReason] = useState("");
  const photoReload = useRef(null);

  useEffect(() => {
    refreshRef.current(true);
  }, [id]);

  useEffect(() => {
    if (!post) return;
    setStatus(post.reviewStatus);
    setReason(post.reviewReason ?? "");
    setTitle(post.title);
    setExperienceType(post.experienceType || "");
    setCareerField(post.careerField || "");
    setExperienceSubtype(post.experienceSubtype || "");
    setContent(post.content);
    setPreparationProcess(post.preparationProcess ?? "");
    setDifficulties(post.difficulties ?? "");
    setAdviceToJuniors(post.adviceToJuniors ?? "");
    setDocs({
      contentDoc: post.contentDoc || null,
      preparationDoc: post.preparationDoc || null,
      difficultiesDoc: post.difficultiesDoc || null,
      adviceDoc: post.adviceDoc || null,
    });
    setSummaryText(summaryToEditor(post.aiSummary));
    setTagsText((post.aiTags || []).join(", "));
  }, [post?.id, JSON.stringify(post?.aiSummary || []), JSON.stringify(post?.aiTags || [])]);

  useEffect(() => {
    if (!id) return undefined;
    const stop = watchPostMedia(
      id,
      null,
      (rows) => {
        const visible = rows.filter((row) => !row.revision_id);
        setPhotos(visible);
        setPhotoError("");
        setPhotoReason("");
        setPhotoState(visible.length && visible.some((row) => row.url) ? "ready" : visible.length ? "error" : "empty");
        if (visible.length && visible.every((row) => !row.url)) setPhotoReason("sign");
      },
      (err) => {
        setPhotoError(err?.message || "사진을 불러오지 못했습니다.");
        setPhotoReason(catalogHttpReason(err?.httpStatus, err?.code, err?.message));
        setPhotoState((current) => (current === "ready" ? "ready" : "error"));
      },
    );
    photoReload.current = stop.reload;
    return stop;
  }, [id]);

  if (!post) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p>게시글을 찾을 수 없습니다.</p>
        <Link to="/admin" className="text-accent-600">
          목록
        </Link>
      </section>
    );
  }

  async function save(nextStatus) {
    const err =
      post.isVirtual
        ? "가상 예시 글은 데이터베이스에서 검토할 수 없습니다."
        : nextStatus === "승인" && post.consent !== "동의"
          ? "공개동의가 없는 게시글은 승인할 수 없습니다."
          : (nextStatus === "반려" || nextStatus === "수정 요청") && !reason.trim()
            ? `${nextStatus} 처리할 때는 사유를 입력해야 합니다.`
            : !EXPERIENCE_TYPES.includes(experienceType)
              ? "경험 유형을 선택해 주세요."
              : experienceType === "합격수기" && !CAREER_FIELDS.includes(careerField)
                ? "진로 분야를 선택해 주세요."
                : experienceType === "학교생활경험" && !experienceSubtype
                  ? "활동 분야를 선택해 주세요."
                  : null;
    if (err) {
      setMsg(err);
      return;
    }
    try {
      await savePost(post, {
        title,
        experienceType,
        careerField: experienceType === "학교생활경험" && !CAREER_FIELDS.includes(careerField) ? "기타" : careerField,
        experienceSubtype: experienceType === "합격수기" && !experienceSubtype ? "기타" : experienceSubtype,
        content,
        preparationProcess,
        difficulties,
        adviceToJuniors,
        ...docs,
        reviewStatus: nextStatus,
        reviewReason: reason,
      });
      setStatus(nextStatus);
      setMsg("저장되었습니다.");
      if (nextStatus === "승인") {
        setAiBusy(true);
        try {
          const result = await generateAi(post.id, { force: false });
          setMsg(result.skipped ? `저장되었습니다. ${result.reason}` : "저장되었습니다. AI 요약·태그를 생성했습니다.");
          await refresh(true);
        } catch (aiErr) {
          setMsg(`저장되었습니다. AI 생성은 실패했습니다: ${aiErr?.message || aiErr}`);
        } finally {
          setAiBusy(false);
        }
      }
    } catch (e) {
      if (e?.code === "conflict") await refresh(true);
      setMsg(e?.message || "저장에 실패했습니다.");
    }
  }

  async function regenerate(force) {
    setAiBusy(true);
    setMsg("");
    try {
      const result = await generateAi(post.id, { force });
      setMsg(result.skipped ? result.reason : "AI 요약을 다시 생성했습니다. 기존 태그는 유지됩니다.");
      await refresh(true);
    } catch (e) {
      setMsg(e?.message || "AI 생성에 실패했습니다.");
    } finally {
      setAiBusy(false);
    }
  }

  async function saveAiFields() {
    const summary = editorToSummary(summaryText);
    const tags = tagsText.split(/[,#\n]/).map((s) => s.trim()).filter(Boolean);
    setAiBusy(true);
    try {
      await saveAi(post.id, { summary, tags });
      setMsg("AI 요약·태그를 저장했습니다.");
      await refresh(true);
    } catch (e) {
      setMsg(e?.message || "저장에 실패했습니다.");
    } finally {
      setAiBusy(false);
    }
  }

  const contentDoc = storedSection(post.contentDoc);
  const preparationDoc = storedSection(post.preparationDoc);
  const difficultiesDoc = storedSection(post.difficultiesDoc);
  const adviceDoc = storedSection(post.adviceDoc);
  const gallery = galleryWithoutPlacedPhotos(photos, [contentDoc, preparationDoc, difficultiesDoc, adviceDoc]);
  const outline = [
    { id: "section-content", label: "경험 내용" },
    preparationProcess.trim() ? { id: "section-preparation", label: "준비 과정" } : null,
    difficulties.trim() ? { id: "section-difficulties", label: "어려웠던 점" } : null,
    adviceToJuniors.trim() ? { id: "section-advice", label: "후배에게 전하는 말" } : null,
  ].filter(Boolean);

  return (
    <>
    <section className="mx-auto max-w-3xl space-y-8 px-4 pb-24 pt-8 xl:pb-8">
      <Link to="/admin" className="text-[15px] text-accent-600">
        ← 검토 목록
      </Link>
      <h1 className="text-2xl font-bold leading-snug text-navy-950">검토: {post.title}</h1>
      <p className="text-sm leading-[1.6] text-slate-600">
        관리자 처리 상태: {post.reviewStatus} · 조회수 {post.viewCount || 0} (관리자 열람은 집계하지 않음)
      </p>
      {photoState === "loading" ? <p className="text-sm text-slate-600">사진을 불러오는 중</p> : null}
      {photoState === "empty" ? <p className="text-sm text-slate-600">첨부된 사진이 없습니다.</p> : null}
      {photoState === "error" ? (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {photoError}
          <button type="button" className="ml-2 min-h-11 rounded-md border border-slate-300 px-3 text-navy-900" onClick={() => { setPhotoState("loading"); photoReload.current?.(); }}>사진 다시 불러오기</button>
        </p>
      ) : null}
      {photoState === "ready" && gallery.length ? <PhotoGallery photos={gallery} /> : null}
      <DeletePostButton
        title={post.title}
        requireReason
        onConfirm={async (deleteReason) => {
          const deleted = await deletePostRemote(post.id, post.editVersion, deleteReason);
          await refresh(true);
          navigate("/admin", { state: { notice: deleted.cleanupPending ? CLEANUP_PENDING_MESSAGE : "게시글을 삭제했습니다." } });
        }}
      />

      {relatedReports.length > 0 ? (
        <ContentSection title="이 글에 대한 이용자 신고·수정 요청" tone="muted">
          <ul className="space-y-2 text-sm text-slate-700">
            {relatedReports.map((r) => (
              <li key={r.id}>
                {r.type} · {r.status} · {r.body}
              </li>
            ))}
          </ul>
          <Link to="/admin?view=inbox" className="mt-3 inline-block text-[15px] text-accent-600">
            신고·요청 목록 보기
          </Link>
        </ContentSection>
      ) : null}

      <ContentSection title="기본 경험정보" tone="muted">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-navy-900">
            경험 유형
            <select
              className={input}
              value={experienceType}
              onChange={(e) => {
                const next = e.target.value;
                setExperienceType(next);
                if (next === "합격수기") setCareerField("");
                if (next === "학교생활경험") setExperienceSubtype("");
              }}
            >
              <option value="">경험 유형을 선택해 주세요</option>
              {EXPERIENCE_TYPES.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </label>
          {experienceType === "합격수기" ? (
            <label className="block text-sm font-medium text-navy-900">
              진로 분야
              <select className={input} value={careerField} onChange={(e) => setCareerField(e.target.value)}>
                <option value="">진로 분야를 선택해 주세요</option>
                {withStoredChoice(CAREER_CHOICES, careerField).map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
          ) : experienceType === "학교생활경험" ? (
            <label className="block text-sm font-medium text-navy-900">
              활동 분야
              <select className={input} value={experienceSubtype} onChange={(e) => setExperienceSubtype(e.target.value)}>
                <option value="">활동 분야를 선택해 주세요</option>
                {withStoredChoice(ACTIVITY_CHOICES, experienceSubtype).map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        <dl className="mt-4 grid gap-2 text-sm leading-[1.65] text-slate-700 sm:grid-cols-2">
          <div>준비기간: {post.preparationPeriod || "미입력"}</div>
          <div>작성자가 입력한 이름: {post.authorName || "미입력"}</div>
          <div>작성자 정보 공개 동의: {post.authorProfileConsent || "기록 없음"}</div>
          <div>공개 범위: {visibilityLabel(post.visibility)} ({post.visibility || "미입력"})</div>
          <div className="sm:col-span-2">공개 화면 표시 이름: {displayAuthor(post)}</div>
        </dl>
        <label className="mt-4 block text-sm font-medium text-navy-900">
          제목
          <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
      </ContentSection>

      <ContentSection id="section-content" title="경험 내용 및 본문">
        {contentDoc ? <RichDocView doc={contentDoc} photos={photos} photoState={photoState} photoReason={photoReason} onRetryPhotos={() => { setPhotoState("loading"); photoReload.current?.(); }} /> : null}
        <RichTextEditor
          key={post.id}
          initialFields={{ content, preparationProcess, difficulties, adviceToJuniors }}
          initialDocs={docs}
          existingPhotos={photos}
          photoStatus={photoState}
          photoReason={photoReason}
          photoLocked={photoState === "loading" || photoState === "error"}
          onRetryPhotos={() => { setPhotoState("loading"); photoReload.current?.(); }}
          onChange={(parts) => {
            setContent(parts.content);
            setPreparationProcess(parts.preparationProcess);
            setDifficulties(parts.difficulties);
            setAdviceToJuniors(parts.adviceToJuniors);
            setDocs(parts.docs);
          }}
        />
      </ContentSection>

      <ContentSection title="관련 전공과목 및 기타 정보" tone="muted">
        <p className="text-sm leading-[1.65] text-slate-700">
          관련 전공과목: {post.relatedCourses?.length ? post.relatedCourses.join(", ") : "미입력"}
        </p>
        {post.jobDetail ? <p className="mt-2 whitespace-pre-wrap text-sm leading-[1.65] text-slate-700">직무 상세: {post.jobDetail}</p> : <p className="mt-2 text-sm text-slate-500">직무 상세: 미입력</p>}
      </ContentSection>

      <ContentSection title="AI 3줄 요약 및 자동 태그" tone="ai">
        <p className="text-sm text-slate-600">
          상태: {post.aiStatus || "none"} · AI 동의: {post.aiConsent || "미동의"} · AI 태그 {post.aiTags?.length || 0}개 · 요약 {post.aiSummary?.length === 3 ? "있음" : "없음"}
        </p>
        <p className="mt-2 text-[13px] text-slate-500">작성자 원문과 별도로, AI가 생성하거나 관리자가 수정한 내용입니다.</p>
        <label className="mt-4 block text-sm font-medium">
          AI 요약 (항목 사이는 빈 줄, 핵심 다음 줄에 부연 설명)
          <textarea className={input} rows={8} value={summaryText} onChange={(e) => setSummaryText(e.target.value)} />
        </label>
        <label className="mt-4 block text-sm font-medium">
          AI 태그 (쉼표로 구분, 최대 5개)
          <input className={input} value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={aiBusy} onClick={saveAiFields} className="rounded-md bg-navy-900 px-3 py-2 text-[15px] text-white disabled:opacity-40">
            요약·태그 저장
          </button>
          <button type="button" disabled={aiBusy} onClick={() => regenerate(true)} className="rounded-md border border-slate-300 px-3 py-2 text-[15px] disabled:opacity-40">
            다시 생성
          </button>
          {post.aiStatus === "failed" || post.aiStatus === "none" ? (
            <button type="button" disabled={aiBusy} onClick={() => regenerate(false)} className="rounded-md border border-slate-300 px-3 py-2 text-[15px] disabled:opacity-40">
              실패 재시도 / 생성
            </button>
          ) : null}
        </div>
      </ContentSection>

      <ContentSection title="공개 동의 및 외부 AI 처리 동의" tone="muted">
        <p className="text-sm leading-[1.65] text-slate-700">공개동의: {post.consent || "미입력"}</p>
        <p className="mt-2 text-sm leading-[1.65] text-slate-700">외부 AI 처리 동의: {post.aiConsent || "미입력"}</p>
      </ContentSection>

      <ContentSection title="관리자 처리">
        <p className="text-sm text-slate-600">아래 「수정 요청」은 게시글 검토 상태를 바꾸는 관리자 처리입니다. 이용자가 제출한 수정 요청은 위 목록과 신고함에서 처리하세요.</p>
        <label className="mt-3 block text-sm font-medium">
          처리 사유
          <textarea className={input} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        <div className="mt-4 flex flex-wrap gap-2">
          {REVIEW_STATUSES.map((s) => (
            <button key={s} type="button" onClick={() => save(s)} className={`rounded-md px-3 py-2 text-[15px] ${s === status ? "bg-navy-900 text-white" : "border border-slate-300"}`}>
              {s}
            </button>
          ))}
        </div>
        {msg && <p className="mt-3 text-sm text-navy-800">{msg}</p>}
      </ContentSection>
    </section>
    <PostOutline items={outline} />
    </>
  );
}
