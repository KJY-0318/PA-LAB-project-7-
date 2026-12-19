import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CAREER_TO_PASS_SUBTYPE, EXPERIENCE_TYPES, PERIODS, VISIBILITY_OPTIONS } from "../data/constants";
import { AI_CONSENT_VERSION, acceptsAiTransfer, authorPublicFields, validNewConsentForm } from "../domain/consent";
import { AiTransferNotice } from "../components/AiTransferNotice";
import { PRIVACY_OPERATOR } from "../config/privacyOperator";
import { buildSummary } from "../domain/post";
import { deleteDraft, draftKey, readDraft, writeDraft } from "../lib/draftStore";
import { publicDisplayAuthor } from "../lib/format";
import { RichTextEditor } from "../components/RichTextEditor";
import { resubmitSteps } from "../lib/mediaRules";
import { listPostMedia, mediaRevisionId, removePaths, syncPostPhotos, uploadEditorFiles, watchPostMedia } from "../lib/postMedia";
import { catalogStatus, keepMediaForSave, photoSaveAllowed } from "../domain/photoCatalog";
import { catalogHttpReason } from "../domain/photoReason";
import { mediaPlan, storedDocs } from "../domain/richSave";
import { plainToRichDoc } from "../domain/tiptapDoc";
import { commitRichPost, getMyPost, saveMyPost } from "../lib/postRepo";
import { isSupabaseConfigured } from "../lib/supabaseClient";
import { useApp } from "../store";

const field = "mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-accent-500";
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

function withStoredChoice(choices, value) {
  if (!value || choices.some((item) => item.value === value)) return choices;
  return [{ label: value, value }, ...choices];
}

function ConsentItem({ index, title, required = false, detail, children }) {
  const [open, setOpen] = useState(false);
  return (
    <fieldset className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 sm:px-3 sm:py-1.5">
      <div className="flex flex-col items-start gap-0 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2 sm:gap-y-1">
        <div className="flex w-full min-w-0 flex-nowrap items-center gap-x-1 sm:contents">
          <legend className="min-w-0 shrink whitespace-nowrap px-0.5 text-[clamp(10.5px,2.7vw,14px)] font-semibold leading-none tracking-tight text-navy-900 sm:shrink-0 sm:text-sm sm:leading-snug sm:tracking-normal">
            {index} {title}
          </legend>
          <span className={`shrink-0 text-[11px] font-medium leading-none sm:text-xs ${required ? "text-[#0D2B55]" : "text-slate-500"}`}>{required ? "필수" : "선택"}</span>
          <div className="ml-auto flex shrink-0 flex-nowrap gap-x-1.5 sm:order-3 sm:gap-x-3">{children}</div>
        </div>
        <button
          type="button"
          className="inline-flex min-h-8 items-center self-start text-xs font-medium leading-none text-[#0D2B55] underline sm:order-2"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          자세히 보기 {open ? "▲" : "▼"}
        </button>
      </div>
      {open ? (
        <div className="mt-1 space-y-1 break-words pb-1 text-xs leading-relaxed text-slate-700">
          {detail.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ) : null}
    </fieldset>
  );
}

export function WritePage() {
  const { id: editId } = useParams();
  const { submitExperience, generateAi, refresh, session, authReady, canSubmit, runtimeConfig } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState(null);
  const [version, setVersion] = useState(1);
  const [revisionVersion, setRevisionVersion] = useState(null);
  const [reviewStatus, setReviewStatus] = useState("");
  const [photos, setPhotos] = useState([]);
  const [photoStatus, setPhotoStatus] = useState(editId ? "loading" : "empty");
  const [photoReason, setPhotoReason] = useState("");
  const [photosTouched, setPhotosTouched] = useState(false);
  const photoReload = useRef(null);
  const [bodySaved, setBodySaved] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [pendingCleanup, setPendingCleanup] = useState([]);
  const [uploadNote, setUploadNote] = useState("");
  const [error, setError] = useState("");
  const [draftId, setDraftId] = useState(editId || "");
  const [postVersion, setPostVersion] = useState(1);
  const [uploadedTmp, setUploadedTmp] = useState({});
  const partsRef = useRef(null);
  const editorApi = useRef(null);
  const [busy, setBusy] = useState(false);
  const [draftNotice, setDraftNotice] = useState("");
  const [toast, setToast] = useState(null);
  const [previewSignal, setPreviewSignal] = useState(0);
  const [draftSavedAt, setDraftSavedAt] = useState("");
  const [storedDraft, setStoredDraft] = useState(null);
  const [restoreFiles, setRestoreFiles] = useState([]);
  const [editorEpoch, setEditorEpoch] = useState(0);
  const [unsaved, setUnsaved] = useState(false);
  const [leavePrompt, setLeavePrompt] = useState(null);
  const allowLeave = useRef(false);
  const editorBoot = useRef(null);
  const userId = session?.userId || "";
  const draftStorageKey = draftKey(userId, editId);

  useEffect(() => {
    if (!editId) {
      setForm({
        title: "",
        experienceType: "",
        careerField: "",
        experienceSubtype: "",
        preparationPeriod: "6개월~1년",
        content: "",
        preparationProcess: "",
        difficulties: "",
        adviceToJuniors: "",
        tags: [],
        visibility: "완전 익명",
        consent: null,
        aiConsent: null,
        aiTransferConsent: false,
        authorConsent: null,
        privacyConsent: null,
        authorName: "",
      });
      return undefined;
    }
    let cancelled = false;
    let stopWatch = () => {};
    getMyPost(editId)
      .then(async (data) => {
        if (cancelled) return;
        const source = data.post.review_status === "승인" ? data.post : (data.revision?.body || data.post);
        setReviewStatus(data.post.review_status);
        setVersion(data.post.edit_version || 1);
        setPostVersion(data.post.edit_version || 1);
        setRevisionVersion(data.revision?.version ?? null);
        setForm({
          title: source.title || "",
          experienceType: source.experience_type || "합격수기",
          careerField: source.career_field || "",
          experienceSubtype: source.experience_subtype || "기타",
          preparationPeriod: source.preparation_period || "해당 없음",
          content: source.content || "",
          preparationProcess: source.preparation_process || "",
          difficulties: source.difficulties || "",
          adviceToJuniors: source.advice_to_juniors || "",
          jobDetail: source.job_detail || "",
          relatedCourses: source.related_courses || [],
          contentDoc: source.content_doc || null,
          preparationDoc: source.preparation_doc || null,
          difficultiesDoc: source.difficulties_doc || null,
          adviceDoc: source.advice_doc || null,
          tags: source.tags || [],
          visibility: source.visibility || "완전 익명",
          consent: source.consent === "동의" ? "동의" : "미동의",
          aiConsent: source.ai_consent_version === AI_CONSENT_VERSION ? (source.ai_consent === "동의" ? "동의" : "미동의") : null,
          aiTransferConsent: source.ai_consent_version === AI_CONSENT_VERSION && source.ai_consent === "동의",
          authorConsent: source.author_profile_consent === "동의" || source.author_profile_consent === "미동의" ? source.author_profile_consent : null,
          privacyConsent: null,
          authorName: source.author_name && source.author_name !== "익명" ? source.author_name : "",
        });
        stopWatch = watchPostMedia(
          editId,
          mediaRevisionId(data.revision),
          (rows) => {
            if (cancelled) return;
            const items = (rows || []).map((row) => ({
              id: row.id,
              caption: row.caption || "",
              url: row.url,
              preview: row.url,
              published: row.published,
            }));
            setPhotos(items);
            setPhotoStatus(catalogStatus(items));
            setPhotoReason(items.length ? "" : "empty");
            setUploadNote("");
            if (import.meta.env.DEV) {
              console.info("[photo]", { step: "catalog", count: items.length, withUrl: items.filter((row) => row.url).length, postId: editId });
            }
          },
          (mediaErr) => {
            if (cancelled) return;
            setPhotoStatus("error");
            setPhotoReason(catalogHttpReason(mediaErr?.httpStatus, mediaErr?.code, mediaErr?.message));
            setUploadNote(mediaErr?.message || "기존 사진을 불러오지 못했습니다.");
            if (import.meta.env.DEV) {
              console.info("[photo]", { step: "catalog-error", httpStatus: mediaErr?.httpStatus || 0, code: mediaErr?.code || "" });
            }
          },
        );
        photoReload.current = stopWatch.reload;
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || "게시글을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
      stopWatch();
    };
  }, [editId]);


  useEffect(() => {
    if (!draftStorageKey) {
      setStoredDraft(null);
      return undefined;
    }
    let cancelled = false;
    readDraft(draftStorageKey).then((row) => {
      if (!cancelled) setStoredDraft(row);
    });
    return () => {
      cancelled = true;
    };
  }, [draftStorageKey]);

  useEffect(() => {
    if (!unsaved) return undefined;
    const onHide = (event) => {
      if (allowLeave.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event) => {
      if (allowLeave.current) return;
      const anchor = event.target.closest?.("a[href]");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const next = `${url.pathname}${url.search}${url.hash}`;
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (next === current) return;
      event.preventDefault();
      event.stopPropagation();
      setLeavePrompt({ href: anchor.href });
    };
    window.history.pushState({ paDraftGuard: true }, "");
    const onPop = () => {
      if (allowLeave.current) return;
      window.history.pushState({ paDraftGuard: true }, "");
      setLeavePrompt({ back: true });
    };
    window.addEventListener("beforeunload", onHide);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("beforeunload", onHide);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
    };
  }, [unsaved]);

  function set(k, v) {
    setForm((f) => ({ ...f, ...(k === "aiConsent" ? { aiTransferConsent: false } : {}), [k]: v }));
    setFormDirty(true);
    setUnsaved(true);
  }

  function formatSavedAt(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function applyDraft(row) {
    if (!row?.form) return;
    editorBoot.current = null;
    setForm({ ...row.form, aiConsent: null, aiTransferConsent: false });
    setRestoreFiles(Array.isArray(row.photos) ? row.photos : []);
    setEditorEpoch((n) => n + 1);
    setDraftSavedAt(row.savedAt || "");
    setUnsaved(false);
    setFormDirty(false);
    setDraftNotice(row.photosSaved === false ? "임시저장한 글을 불러왔습니다. 사진은 복구되지 않아 다시 첨부해야 합니다." : "임시저장한 글을 불러왔습니다.");
  }

  async function saveDraft() {
    if (!form || busy) return;
    if (!draftStorageKey) {
      setDraftNotice("로그인한 계정에서만 임시저장할 수 있습니다.");
      return;
    }
    setError("");
    const files = editorApi.current?.files?.current;
    const photos = [];
    if (files) {
      for (const item of files.values()) {
        if (item?.blob) photos.push({ id: item.id, blob: item.blob, name: item.name || "photo", type: item.blob.type || "" });
      }
    }
    const savedAt = new Date().toISOString();
    const record = {
      savedAt,
      form: {
        ...form,
        ...(partsRef.current
          ? {
              content: partsRef.current.content,
              preparationProcess: partsRef.current.preparationProcess,
              difficulties: partsRef.current.difficulties,
              adviceToJuniors: partsRef.current.adviceToJuniors,
              contentDoc: partsRef.current.docs.contentDoc,
              preparationDoc: partsRef.current.docs.preparationDoc,
              difficultiesDoc: partsRef.current.docs.difficultiesDoc,
              adviceDoc: partsRef.current.docs.adviceDoc,
            }
          : {}),
      },
      photos,
    };
    const result = await writeDraft(draftStorageKey, record);
    if (!result.ok) {
      setDraftNotice("임시저장에 실패했습니다. 작성 내용은 이 화면에 남아 있습니다.");
      setToast({ kind: "error", text: "임시저장에 실패했습니다." });
      return;
    }
    const stored = { ...record, photos: result.photosSaved ? photos : [], photosSaved: result.photosSaved };
    setStoredDraft(stored);
    setDraftSavedAt(savedAt);
    editorBoot.current = JSON.stringify(partsRef.current?.docs || null);
    setUnsaved(false);
    setToast({ kind: "ok", text: "임시저장이 완료되었습니다." });
    if (photos.length && !result.photosSaved) {
      setDraftNotice("글과 서식은 임시저장했습니다. 사진은 이 브라우저에 안전하게 담을 수 없어 복구되지 않습니다. 페이지를 나가면 사진을 다시 첨부해야 합니다.");
    } else if (photos.length) {
      setDraftNotice("임시저장했습니다. 글, 서식, 사진을 이 브라우저에 저장했습니다.");
    } else {
      setDraftNotice("임시저장했습니다.");
    }
  }

  function loadDraft() {
    if (!storedDraft?.form) {
      setToast({ kind: "error", text: "불러올 임시저장이 없습니다." });
      return;
    }
    const hasInput = Boolean(unsaved || form?.title?.trim() || form?.content?.trim() || form?.experienceType);
    if (hasInput && !window.confirm("지금 입력한 내용을 임시저장한 내용으로 바꿀까요?")) return;
    applyDraft(storedDraft);
  }

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  async function clearDraft() {
    if (!storedDraft && !draftSavedAt) return;
    if (!window.confirm("임시저장된 내용을 삭제할까요? 지금 화면에 입력한 내용은 지우지 않습니다.")) return;
    await deleteDraft(draftStorageKey);
    setStoredDraft(null);
    setDraftSavedAt("");
    setDraftNotice("임시저장을 삭제했습니다.");
  }

  function confirmLeave() {
    const prompt = leavePrompt;
    allowLeave.current = true;
    setUnsaved(false);
    setLeavePrompt(null);
    if (prompt?.href) window.location.assign(prompt.href);
    else window.history.go(-2);
  }

  async function richForm(base, version, revision, postId) {
    const docs = partsRef.current?.docs || {
      contentDoc: plainToRichDoc(base.content),
      preparationDoc: plainToRichDoc(base.preparationProcess),
      difficultiesDoc: plainToRichDoc(base.difficulties),
      adviceDoc: plainToRichDoc(base.adviceToJuniors),
    };
    const plan = mediaPlan(docs, uploadedTmp);
    if (plan.invalid.length) throw new Error("사진 정보를 확인할 수 없습니다. 작성 내용은 이 화면에 남아 있습니다.");
    let map = uploadedTmp;
    let nextVersion = version;
    let nextRevision = revision;
    if (plan.pending.length) {
      const uploaded = await uploadEditorFiles(postId, plan.pending, editorApi.current?.files?.current || new Map(), map, {
        version,
        revisionVersion: revision,
        onUploaded: (tmpId, mediaId) => setUploadedTmp((current) => ({ ...current, [tmpId]: mediaId })),
      });
      map = uploaded.uploaded;
      setUploadedTmp(map);
      nextVersion = uploaded.version;
      nextRevision = uploaded.revisionVersion;
    }
    const stored = storedDocs(docs, map);
    if (!stored.ok) throw new Error(stored.errors?.[0] || "문서를 확인하지 못했습니다. 작성 내용은 이 화면에 남아 있습니다.");
    return {
      form: {
        ...base,
        content: stored.docs.content,
        preparationProcess: stored.docs.preparationProcess,
        difficulties: stored.docs.difficulties,
        adviceToJuniors: stored.docs.adviceToJuniors,
        contentDoc: stored.docs.contentDoc,
        preparationDoc: stored.docs.preparationDoc,
        difficultiesDoc: stored.docs.difficultiesDoc,
        adviceDoc: stored.docs.adviceDoc,
      },
      photos: keepMediaForSave(stored.docs, photos),
      version: nextVersion,
      revision: nextRevision,
    };
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!form.title.trim() || !form.content.trim()) {
      setError("제목과 본문을 입력해 주세요.");
      return;
    }
    if (!EXPERIENCE_TYPES.includes(form.experienceType)) {
      setError("경험 유형을 선택해 주세요.");
      return;
    }
    if (form.experienceType === "합격수기" && !CAREER_CHOICES.some((item) => item.value === form.careerField)) {
      setError("진로 분야를 선택해 주세요.");
      return;
    }
    if (form.experienceType === "학교생활경험" && !form.experienceSubtype) {
      setError("활동 분야를 선택해 주세요.");
      return;
    }
    const allowedCareer = CAREER_CHOICES.some((item) => item.value === form.careerField) ? form.careerField : "기타";
    const savingForm = {
      ...form,
      careerField: allowedCareer,
      experienceSubtype: form.experienceType === "합격수기"
        ? (CAREER_TO_PASS_SUBTYPE[allowedCareer] || "기타")
        : (form.experienceSubtype === "봉사활동" ? "대외활동" : form.experienceSubtype),
    };
    if (form.authorConsent !== "미동의" && form.visibility === "실명 공개" && !form.authorName.trim()) {
      setError("입력한 이름으로 공개하려면 작성자 이름을 입력해 주세요.");
      return;
    }
    if (!editId) {
      if (!validNewConsentForm(form)) {
        setError(!form.privacyConsent ? "필수 개인정보 수집·이용 동의를 확인해 주세요." : "경험정보 공개 동의가 필요합니다.");
        return;
      }
    } else if (!form.privacyConsent) {
      setError("필수 개인정보 수집·이용 동의를 확인해 주세요.");
      return;
    } else if (!["동의", "미동의"].includes(form.consent)) {
      setError("공개 여부를 직접 선택해 주세요.");
      return;
    } else if (!["동의", "미동의"].includes(form.aiConsent)) {
      setError("AI 활용 여부를 선택해 주세요.");
      return;
    } else if (!["동의", "미동의"].includes(form.authorConsent)) {
      setError("작성자 정보 공개 여부를 선택해 주세요.");
      return;
    }
    if (!editId && !["동의", "미동의"].includes(form.authorConsent)) {
      setError("작성자 정보 공개 여부를 선택해 주세요.");
      return;
    }
    if (editId && !photoSaveAllowed(photoStatus)) {
      setError("기존 사진을 확인한 뒤에 저장해 주세요. 불러오기에 실패하면 사진이 지워질 수 있어 저장하지 않았습니다.");
      return;
    }
    setBusy(true);
    try {
      if (editId) {
      const resubmit = reviewStatus === "수정 요청" || reviewStatus === "반려" || reviewStatus === "승인";
      const message = reviewStatus === "승인"
        ? "수정 내용이 바로 공개 페이지에 반영됩니다. 공개 동의를 미동의로 바꾸면 글은 즉시 비공개가 됩니다."
        : resubmit
          ? "수정한 내용을 다시 검토에 제출합니다."
          : "수정 내용을 저장합니다.";
      const steps = resubmitSteps({ bodySaved, formDirty, photosTouched, pendingCleanup });
      const retryMessage = "본문은 이미 저장되었습니다. 실패한 사진 파일 정리만 다시 시도합니다.";
      if (!window.confirm(steps.saveBody || steps.syncPhotos ? message : retryMessage)) {
        setBusy(false);
        return;
      }
      let nextVersion = version;
      let nextRevision = revisionVersion;
      let savedStatus = reviewStatus;
      let photoPayload = photos;
      if (steps.saveBody || partsRef.current?.blocksSave) {
        const ready = await richForm(savingForm, nextVersion, nextRevision, editId);
        nextVersion = ready.version;
        nextRevision = ready.revision;
        photoPayload = ready.photos;
        if (partsRef.current?.blocksSave) {
          const committed = await commitRichPost(editId, nextVersion, ready.form, photoPayload, nextRevision);
          nextVersion = Number(committed.edit_version) || nextVersion;
          savedStatus = committed.review_status || savedStatus;
          setVersion(nextVersion);
          setReviewStatus(savedStatus);
          setBodySaved(true);
          setFormDirty(false);
          setPhotosTouched(false);
        } else {
          await saveMyPost(editId, { ...ready.form, shortTip: "", relatedCourses: form.relatedCourses || [] }, nextVersion, nextRevision);
          const fresh = await getMyPost(editId);
          nextVersion = Number(fresh.post.edit_version);
          nextRevision = fresh.revision?.version ?? null;
          savedStatus = fresh.post.review_status;
          setVersion(nextVersion);
          setRevisionVersion(nextRevision);
          setReviewStatus(savedStatus);
          setBodySaved(true);
          setFormDirty(false);
        }
      }
      if (!partsRef.current?.blocksSave && (steps.syncPhotos || photoPayload.length !== photos.length)) {
        const synced = await syncPostPhotos(editId, photoPayload, {
          version: nextVersion,
          revisionVersion: nextRevision,
          onProgress: (item) => setUploadNote(`${item.name} ${item.status}`),
        });
        if (Number.isInteger(Number(synced?.edit_version))) setVersion(Number(synced.edit_version));
        setRevisionVersion(synced?.revision_version ?? nextRevision);
        setPhotosTouched(false);
        if (photos.length) {
          const fresh = await getMyPost(editId);
          const linked = await listPostMedia(editId, mediaRevisionId(fresh.revision));
          if (linked.length < photos.length) {
            throw new Error("사진을 글에 연결하지 못했습니다. 저장을 완료로 처리하지 않았으니 다시 시도해 주세요.");
          }
        }
        if (synced?.cleanupPending) {
          setPendingCleanup(synced.paths || []);
          await refresh();
          setError(`본문과 사진 목록은 저장되었습니다. 빼낸 사진 파일은 아직 남아 있습니다. ${synced.cleanupError || ""}`.trim());
          return;
        }
        setPendingCleanup([]);
      } else if (steps.retryCleanup) {
        try {
          await removePaths(pendingCleanup);
          setPendingCleanup([]);
        } catch (cleanupErr) {
          setError(`본문과 사진 목록은 저장되어 있습니다. 사진 파일 정리만 다시 시도해 주세요. ${cleanupErr?.message || ""}`.trim());
          return;
        }
      }
      let notice = savedStatus === "승인"
        ? "저장했습니다. 수정 내용이 공개 페이지에 반영되었습니다."
        : savedStatus === "검토대기"
          ? "저장했습니다. 검토 상태는 검토대기입니다."
          : savedStatus === "비공개"
            ? "저장했습니다. 공개 동의를 철회해 글을 비공개로 바꿨습니다."
            : "저장했습니다.";
      await refresh();
      await deleteDraft(draftStorageKey);
      allowLeave.current = true;
      setUnsaved(false);
      if (savedStatus === "승인" && acceptsAiTransfer(form) && form.consent === "동의") {
        try {
          await generateAi(editId, { force: true });
        } catch (aiErr) {
          notice += ` AI 요약 갱신은 실패했습니다. ${aiErr?.message || ""}`;
        }
      }
      navigate(`/mypage/posts/${editId}`, { state: { notice } });
      return;
    }
    let photoList = photos;
    let result = { id: draftId };
    if (!draftId) {
      const { contentDoc, preparationDoc, difficultiesDoc, adviceDoc, ...textForm } = savingForm;
      result = await submitExperience({
        ...textForm,
        shortTip: "",
        relatedCourses: [],
        aiSummary: buildSummary(savingForm),
      });
      setDraftId(result.id);
    }
    const ready = await richForm(savingForm, postVersion, null, result.id);
    let syncVersion = postVersion;
    if (partsRef.current?.blocksSave) {
      const committed = await commitRichPost(result.id, ready.version, ready.form, ready.photos);
      syncVersion = Number(committed.edit_version) || ready.version;
      setPostVersion(syncVersion);
    }
    photoList = ready.photos;
      let cleanupNote = "";
      if (!partsRef.current?.blocksSave && (photosTouched || photoList.length !== photos.length) && result?.id) {
        const synced = await syncPostPhotos(result.id, photoList, {
          version: syncVersion,
          revisionVersion: null,
          onProgress: (item) => setUploadNote(`${item.name} ${item.status}`),
        });
        if (photos.length) {
          const linked = await listPostMedia(result.id, null);
          if (linked.length < photos.length) {
            throw new Error("사진을 글에 연결하지 못했습니다. 등록을 완료로 처리하지 않았으니 다시 시도해 주세요.");
          }
        }
        if (synced?.cleanupPending) cleanupNote = ` 빼낸 사진 파일은 아직 남아 있습니다. ${synced.cleanupError || ""}`.trim();
      }
      await deleteDraft(draftStorageKey);
      allowLeave.current = true;
      setUnsaved(false);
      navigate("/mypage", { state: { notice: `등록했습니다. 검토 상태는 마이페이지에서 확인할 수 있습니다. ${cleanupNote}`.trim() } });
    } catch (err) {
      if (Number.isInteger(Number(err?.editVersion))) setVersion(Number(err.editVersion));
      if (err?.revisionVersion != null) setRevisionVersion(err.revisionVersion);
      const text = String(err?.message || "");
      setError(text.includes("posts_career_field_check")
        ? "선택한 진로 분야를 저장하지 못했습니다. Supabase에서 supabase/career-field-check.sql 을 한 번 실행한 뒤 다시 제출해 주세요."
        : text.includes("posts_subtype_pass_chk")
          ? "합격수기 세부 유형이 진로 분야와 맞지 않아 저장하지 못했습니다. 진로 분야를 다시 고른 뒤 제출해 주세요."
          : text || "등록에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  if (authReady && !editId && !canSubmit) {
    return (
      <section className="mx-auto max-w-lg px-4 py-12">
        <h1 className="text-2xl font-bold text-navy-950">경험정보 등록</h1>
        <p className="mt-3 text-base leading-[1.65] text-slate-600">
          경험정보를 등록하려면 가천대학교 구성원 인증이 필요합니다.
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <Link to="/login" state={{ from: "/register" }} className="rounded-lg bg-navy-900 px-4 py-2.5 text-center text-[15px] text-white">
            학교 계정으로 로그인
          </Link>
        </div>
      </section>
    );
  }

  if (!form) {
    return <section className="mx-auto max-w-3xl px-4 py-16 text-center text-slate-600">{error || "작성 화면을 준비하는 중입니다."}</section>;
  }

  return (
    <section className="mx-auto max-w-3xl px-4 py-8">
      {toast ? (
        <p role="status" className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-sm font-medium text-white shadow-lg ${toast.kind === "error" ? "bg-red-700" : "bg-[#0D2B55]"}`}>
          {toast.text}
        </p>
      ) : null}
      <p className="text-sm leading-[1.6] text-slate-600">
        {editId
          ? "본인 글만 수정할 수 있습니다. 취소하면 저장되지 않습니다."
          : "가천대학교 인증 구성원에게 공개될 글을 등록합니다. 관리자 승인 후 학내 구성원에게 공개되며, 검토 상태는 마이페이지에서 확인할 수 있습니다."}
      </p>
      <h1 className="mt-2 text-2xl font-bold text-navy-950">{editId ? "경험정보 수정" : "경험정보 등록"}</h1>
      <form className="mt-6 space-y-5" onSubmit={submit}>
        <label className="block text-sm font-medium text-navy-900">
          제목
          <input className={field} value={form.title} onChange={(e) => set("title", e.target.value)} />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-navy-900">
            경험 유형
            <select
              className={field}
              value={form.experienceType}
              onChange={(e) => {
                const experienceType = e.target.value;
                setForm((current) => ({
                  ...current,
                  experienceType,
                  careerField: experienceType === "합격수기" ? "" : current.careerField,
                  experienceSubtype: experienceType === "합격수기" || experienceType === "학교생활경험" ? "" : current.experienceSubtype,
                }));
                setFormDirty(true);
                setUnsaved(true);
              }}
            >
              <option value="">경험 유형을 선택해 주세요</option>
              {EXPERIENCE_TYPES.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </label>
          {form.experienceType === "학교생활경험" ? (
            <label className="block text-sm font-medium text-navy-900">
              활동 분야
              <select className={field} value={form.experienceSubtype} onChange={(e) => set("experienceSubtype", e.target.value)}>
                <option value="">활동 분야를 선택해 주세요</option>
                {withStoredChoice(ACTIVITY_CHOICES, form.experienceSubtype).map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
          ) : (
            <label className="block text-sm font-medium text-navy-900">
              진로 분야
              <select
                className={`${field} disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400`}
                value={form.experienceType === "합격수기" ? form.careerField : ""}
                disabled={form.experienceType !== "합격수기"}
                onChange={(e) => set("careerField", e.target.value)}
              >
                <option value="">{form.experienceType === "합격수기" ? "진로 분야를 선택해 주세요" : "경험 유형을 먼저 선택해 주세요"}</option>
                {form.experienceType === "합격수기" ? withStoredChoice(CAREER_CHOICES, form.careerField).map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                )) : null}
              </select>
            </label>
          )}
          <label className="block text-sm font-medium text-navy-900">
            준비기간
            <select className={field} value={form.preparationPeriod} onChange={(e) => set("preparationPeriod", e.target.value)}>
              {PERIODS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        {uploadNote ? <p className="text-sm text-slate-600">{uploadNote}</p> : null}
        {photoStatus === "loading" ? <p className="text-sm text-slate-600">기존 사진을 불러오는 중입니다.</p> : null}
        <div>
          <p className="text-sm font-medium text-navy-900">경험정보 작성</p>
          {editId && photoStatus === "loading" ? (
            <p className="mt-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-6 text-sm text-slate-600">사진을 확인한 뒤 편집기를 엽니다. 기존 사진이 빠지지 않게 하기 위함입니다.</p>
          ) : (
          <RichTextEditor
            key={`${editId || "new"}-${editorEpoch}`}
            restoreFiles={restoreFiles}
            initialFields={{
              content: form.content,
              preparationProcess: form.preparationProcess,
              difficulties: form.difficulties,
              adviceToJuniors: form.adviceToJuniors,
            }}
            takenSlots={0}
            initialDocs={form}
            existingPhotos={photos}
            photoStatus={photoStatus}
            photoReason={photoReason}
            photoLocked={!photoSaveAllowed(photoStatus)}
            onSaveDraft={saveDraft}
            onLoadDraft={loadDraft}
            canLoadDraft={Boolean(storedDraft?.form)}
            onDeleteDraft={clearDraft}
            canDeleteDraft={Boolean(storedDraft)}
            previewSignal={previewSignal}
            onRetryPhotos={() => {
              setPhotoStatus("loading");
              photoReload.current?.();
            }}
            onReady={(api) => {
              editorApi.current = api;
            }}
            onChange={(parts) => {
              partsRef.current = parts;
              const boot = JSON.stringify(parts.docs || null);
              const sameText = ["content", "preparationProcess", "difficulties", "adviceToJuniors"].every(
                (key) => (parts[key] || "") === (form[key] || ""),
              );
              if (editorBoot.current == null) {
                editorBoot.current = boot;
                if (!sameText) setUnsaved(true);
              } else if (boot !== editorBoot.current) setUnsaved(true);
              setForm((current) => ({
                ...current,
                content: parts.content,
                preparationProcess: parts.preparationProcess,
                difficulties: parts.difficulties,
                adviceToJuniors: parts.adviceToJuniors,
                contentDoc: parts.docs.contentDoc,
                preparationDoc: parts.docs.preparationDoc,
                difficultiesDoc: parts.docs.difficultiesDoc,
                adviceDoc: parts.docs.adviceDoc,
              }));
              setFormDirty(true);
            }}
          />
          )}
        </div>
        <label className="block text-sm font-medium text-navy-900">
          공개 범위
          <select className={field} value={form.visibility} onChange={(e) => set("visibility", e.target.value)}>
            {VISIBILITY_OPTIONS.filter((x) => x.value !== "진로 분야 중심 공개" || form.visibility === x.value).map((x) => (
              <option key={x.value} value={x.value}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-sm font-medium text-navy-900">공개 화면 미리보기</p>
          <p className="mt-1 text-base text-slate-800">작성자: {publicDisplayAuthor({ ...form, ...authorPublicFields(form), authorProfileConsent: form.authorConsent }) || "(이름을 입력하면 여기에 표시됩니다)"}</p>
        </div>
        {form.visibility === "실명 공개" ? (
          <p className="text-sm leading-[1.6] text-orange-800">입력한 이름이 메인 페이지와 게시글에 그대로 공개됩니다.</p>
        ) : null}
        <label className="block text-sm font-medium text-navy-900">
          표시 이름
          <input
            className={field}
            value={form.authorName}
            onChange={(e) => set("authorName", e.target.value)}
            placeholder={form.visibility === "실명 공개" ? "예: 홍길동(행정학과)" : "비공개 시 입력하지 않아도 됩니다"}
          />
        </label>
        <div className="space-y-1.5">
          <ConsentItem
            index="①"
            title="개인정보 수집·이용 동의"
            required
            detail={[
              "잇고(ITGO)는 회원 계정 관리, 가천대학교 구성원 확인, 경험정보 등록 및 게시물 관리, 서비스 이용 관련 안내와 문의 응대를 위해 개인정보를 수집·이용합니다.",
              "수집 항목: 계정 식별정보, 로그인 이메일, 구성원 확인용 학교 이메일, 닉네임, 게시물 작성 및 수정 이력 등 서비스 운영에 필요한 최소 정보. 학교 이메일은 다른 사용자에게 공개하지 않습니다.",
              PRIVACY_OPERATOR.retention || "보관 기간은 운영자가 아직 확정하지 않았습니다.",
              "※ 동의를 거부할 수 있습니다. 동의하지 않으면 경험정보를 등록하거나 수정할 수 없습니다. 로그인과 열람은 가능합니다.",
            ]}
          >
            {[true, false].map((accepted) => (
              <label key={String(accepted)} className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap text-[12px] text-slate-700 sm:gap-1.5 sm:text-sm">
                <input type="radio" name="privacyConsent" checked={form.privacyConsent === accepted} onChange={() => set("privacyConsent", accepted)} />
                {accepted ? "동의" : "미동의"}
              </label>
            ))}
          </ConsentItem>
          <ConsentItem
            index="②"
            title="경험정보 게시·공개 및 이용 동의"
            required={!editId}
            detail={[
              "작성자가 등록한 경험정보, 사진 및 첨부파일을 관리자 검토·승인 후 가천대학교 인증 구성원에게 공개하는 것에 동의합니다.",
              "공개 항목: 경험정보 제목, 본문, 사진, 첨부파일 및 게시물에 포함된 정보",
              "공개 범위: 가천대학교 인증 사용자만 열람 가능합니다.",
              "이용 목적: 경험정보의 게시, 저장, 검색, 분류, 열람 및 서비스 운영",
              "게시물의 저작권은 작성자에게 있으며, 잇고는 서비스 제공 및 운영에 필요한 범위에서 게시물을 이용합니다. 서비스 외부 홍보 등에 활용할 경우 별도의 동의를 받습니다.",
              "※ 동의를 거부할 경우 경험정보를 공개 게시물로 등록할 수 없습니다. 단, 기본적인 서비스 열람에는 불이익이 없습니다.",
            ]}
          >
            {["동의", "미동의"].map((choice) => (
              <label key={choice} className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap text-[12px] text-slate-700 sm:gap-1.5 sm:text-sm">
                <input type="radio" name="consent" checked={form.consent === choice} onChange={() => set("consent", choice)} /> {choice}
              </label>
            ))}
          </ConsentItem>
          <ConsentItem
            index="③"
            title="AI 활용 및 처리 동의"
            detail={[
              "이 글의 AI 활용과 국외 이전에 모두 동의하면 관리자 승인 후 또는 승인된 글을 수정할 때 아래 내용을 OpenAI API로 전송해 요약과 검색용 태그를 자동 생성합니다.",
              "활용 목적: 경험정보 자동 요약, 검색용 태그 생성 및 정보 탐색 편의 제공",
              "전송 항목: 제목, 경험 내용, 준비 과정, 어려웠던 점, 후배에게 전하는 말. 작성자 이름과 계정 정보, 사진은 별도로 전송하지 않습니다.",
              "생성된 요약과 태그는 저장되며, 동의한 글에 한해 학내 화면에 표시됩니다.",
              "본문에 다른 사람의 이름, 연락처 등 개인정보를 적지 마세요.",
              "※ AI 활용에 동의하지 않아도 경험정보 등록, 게시 및 열람 등 기본적인 서비스 이용에는 제한이 없습니다. 수정 화면에서 미동의로 바꾸면 철회되며, 이후 요약과 태그는 학내 화면에 표시되지 않습니다.",
            ]}
          >
            {["동의", "미동의"].map((choice) => (
              <label key={choice} className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap text-[12px] text-slate-700 sm:gap-1.5 sm:text-sm">
                <input type="radio" name="aiConsent" checked={form.aiConsent === choice} onChange={() => set("aiConsent", choice)} /> {choice}
              </label>
            ))}
          </ConsentItem>
          {form.aiConsent === "동의" && (
            <fieldset className="min-w-0 space-y-2 rounded-lg border border-slate-200 p-3 text-sm leading-relaxed text-slate-700">
              <legend className="px-1 font-semibold text-navy-900">AI 요약을 위한 개인정보 국외 이전 (선택)</legend>
              <AiTransferNotice />
              <label className="flex min-h-11 items-center gap-2 font-semibold text-navy-900">
                <input type="checkbox" name="aiTransferConsent" className="size-4 shrink-0" checked={form.aiTransferConsent === true} onChange={(event) => set("aiTransferConsent", event.target.checked)} />
                이 글의 개인정보 국외 이전에 동의합니다.
              </label>
              {!form.aiTransferConsent && <p role="status">체크하지 않고 저장하면 AI 미동의로 처리됩니다.</p>}
            </fieldset>
          )}
          <ConsentItem
            index="④"
            title="작성자 정보 공개 동의"
            detail={[
              "경험정보의 출처 확인과 이용자의 정보 탐색을 돕기 위해 작성자 프로필 정보를 게시물과 함께 공개하는 것에 동의합니다.",
              "공개 항목: 닉네임, 소속 대학, 전공, 학년 등 이용자가 공개를 선택한 정보",
              "공개 목적: 작성자 식별, 경험정보의 출처 확인 및 관심 분야별 정보 탐색 지원",
              "※ 동의를 거부하셔도 경험정보 등록 및 열람에는 불이익이 없으며, 동의하지 않은 작성자 정보는 다른 이용자에게 공개되지 않습니다.",
            ]}
          >
            {["동의", "미동의"].map((choice) => (
              <label key={choice} className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap text-[12px] text-slate-700 sm:gap-1.5 sm:text-sm">
                <input type="radio" name="authorConsent" checked={form.authorConsent === choice} onChange={() => set("authorConsent", choice)} /> {choice}
              </label>
            ))}
          </ConsentItem>
        </div>
        {error && <p className="text-sm text-red-800">{error}</p>}
        {!isSupabaseConfigured() ? (
          <p className="text-sm leading-[1.6] text-orange-800">지금은 글을 저장할 수 없습니다. 연결을 확인한 뒤 다시 시도해 주세요.</p>
        ) : (
          <p className="text-sm leading-[1.6] text-slate-600">
            작성한 글의 서식과 사진이 함께 저장됩니다. 저장에 실패하더라도 이 화면에서 작성한 내용을 유지하므로 다시 시도할 수 있습니다.
          </p>
        )}
        {storedDraft && !draftSavedAt ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-[1.6] text-slate-700">
            <p>이 계정에 임시저장된 글이 있습니다. {storedDraft.savedAt ? `마지막 저장 ${formatSavedAt(storedDraft.savedAt)}` : ""}</p>
            {storedDraft.photosSaved === false ? <p className="mt-1">사진은 복구되지 않습니다. 불러온 뒤 다시 첨부해야 합니다.</p> : null}
            <div className="mt-2 flex gap-2">
              <button type="button" className="rounded-md bg-navy-900 px-3 py-2 text-white" onClick={() => applyDraft(storedDraft)}>불러오기</button>
              <button type="button" className="rounded-md border border-slate-300 bg-white px-3 py-2" onClick={clearDraft}>임시저장 삭제</button>
            </div>
          </div>
        ) : null}
        {draftNotice ? <p className="text-sm leading-[1.6] text-slate-700">{draftNotice}</p> : null}
        {draftSavedAt ? <p className="text-sm text-slate-600">마지막 임시저장 {formatSavedAt(draftSavedAt)}</p> : null}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy || !isSupabaseConfigured() || (Boolean(editId) && !photoSaveAllowed(photoStatus))} className="rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] font-medium text-white disabled:opacity-50">
            {busy ? "저장 중" : "제출하기"}
          </button>
          <button type="button" onClick={() => setPreviewSignal((value) => value + 1)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-[15px] font-medium text-navy-900">
            미리보기
          </button>
        </div>
      </form>
      {leavePrompt ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 px-4 py-6 sm:items-center" role="presentation">
          <div role="dialog" aria-modal="true" aria-labelledby="leave-title" className="w-full max-w-md rounded-xl bg-white p-5 shadow-lg">
            <h2 id="leave-title" className="text-lg font-bold text-navy-950">작성 중인 내용이 있습니다.</h2>
            <p className="mt-2 text-sm leading-[1.65] text-slate-700">저장하지 않은 내용이 사라질 수 있습니다. 페이지를 나가시겠습니까?</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="h-11 flex-1 rounded-md bg-navy-900 text-[15px] text-white" onClick={() => setLeavePrompt(null)}>계속 작성하기</button>
              <button type="button" className="h-11 flex-1 rounded-md border border-slate-300 text-[15px] text-navy-900" onClick={confirmLeave}>나가기</button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
