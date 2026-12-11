import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CAREER_FIELDS, EXPERIENCE_TYPES, PERIODS, TAG_PRESETS, VISIBILITY_OPTIONS } from "../data/constants";
import { buildSummary, subtypesFor } from "../domain/post";
import { displayAuthor } from "../lib/format";
import { PhotoField } from "../components/PhotoField";
import { resubmitSteps } from "../lib/mediaRules";
import { listPostMedia, mediaRevisionId, removePaths, syncPostPhotos } from "../lib/postMedia";
import { getMyPost, saveMyPost } from "../lib/postRepo";
import { useApp } from "../store";

const field = "mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-accent-500";

export function WritePage() {
  const { id: editId } = useParams();
  const { submitExperience, generateAi, refresh, session, authReady, canSubmit, runtimeConfig } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState(null);
  const [version, setVersion] = useState(1);
  const [revisionVersion, setRevisionVersion] = useState(null);
  const [reviewStatus, setReviewStatus] = useState("");
  const [photos, setPhotos] = useState([]);
  const [photosTouched, setPhotosTouched] = useState(false);
  const [bodySaved, setBodySaved] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [pendingCleanup, setPendingCleanup] = useState([]);
  const [uploadNote, setUploadNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editId) {
      setForm({
        title: "",
        experienceType: "합격수기",
        careerField: "공무원",
        experienceSubtype: "공무원 시험",
        preparationPeriod: "6개월~1년",
        content: "",
        preparationProcess: "",
        difficulties: "",
        adviceToJuniors: "",
        tags: [],
        visibility: "진로 분야 중심 공개",
        consent: "동의",
        aiConsent: "미동의",
        authorName: "",
      });
      return undefined;
    }
    let cancelled = false;
    getMyPost(editId)
      .then(async (data) => {
        if (cancelled) return;
        const source = data.post.review_status === "승인" ? data.post : (data.revision?.body || data.post);
        setReviewStatus(data.post.review_status);
        setVersion(data.post.edit_version || 1);
        setRevisionVersion(data.revision?.version ?? null);
        const media = await listPostMedia(editId, mediaRevisionId(data.revision));
        if (!cancelled) {
          setPhotos(media.map((row) => ({
            id: row.id,
            caption: row.caption || "",
            url: row.url,
            preview: row.url,
            published: row.published,
          })));
        }
        setForm({
          title: source.title || "",
          experienceType: source.experience_type || "합격수기",
          careerField: source.career_field || "기타",
          experienceSubtype: source.experience_subtype || "기타",
          preparationPeriod: source.preparation_period || "해당 없음",
          content: source.content || "",
          preparationProcess: source.preparation_process || "",
          difficulties: source.difficulties || "",
          adviceToJuniors: source.advice_to_juniors || "",
          tags: source.tags || [],
          visibility: source.visibility || "진로 분야 중심 공개",
          consent: source.consent === "동의" ? "동의" : "미동의",
          aiConsent: source.ai_consent === "동의" ? "동의" : "미동의",
          authorName: source.author_name && source.author_name !== "익명" ? source.author_name : "",
        });
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || "게시글을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [editId]);

  const subtypes = useMemo(() => subtypesFor(form?.experienceType), [form?.experienceType]);

  function set(k, v) {
    setForm((f) => ({ ...f, [k]: v }));
    setFormDirty(true);
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!form.title.trim() || !form.content.trim()) {
      setError("제목과 본문을 입력해 주세요.");
      return;
    }
    if (form.visibility === "실명 공개" && !form.authorName.trim()) {
      setError("입력한 이름으로 공개하려면 작성자 이름을 입력해 주세요.");
      return;
    }
    if (form.consent !== "동의") {
      setError("메인 공개를 위해서는 공개동의가 필요합니다. 미동의 글은 검토만 가능합니다.");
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
      if (steps.saveBody) {
        await saveMyPost(editId, { ...form, shortTip: "", relatedCourses: form.relatedCourses || [] }, nextVersion, nextRevision);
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
      if (steps.syncPhotos) {
        const synced = await syncPostPhotos(editId, photos, {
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
            throw new Error("사진이 게시글에 연결되지 않았습니다. 저장을 완료로 처리하지 않았습니다.");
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
      if (savedStatus === "승인" && form.aiConsent === "동의" && form.consent === "동의") {
        try {
          await generateAi(editId, { force: true });
        } catch (aiErr) {
          notice += ` AI 요약 갱신은 실패했습니다. ${aiErr?.message || ""}`;
        }
      }
      navigate(`/mypage/posts/${editId}`, { state: { notice } });
      return;
    }
    const result = await submitExperience({
        ...form,
        shortTip: "",
        relatedCourses: [],
        aiSummary: buildSummary(form),
      });
      let cleanupNote = "";
      if (photosTouched && result?.id) {
        const synced = await syncPostPhotos(result.id, photos, {
          version: 1,
          revisionVersion: null,
          onProgress: (item) => setUploadNote(`${item.name} ${item.status}`),
        });
        if (photos.length) {
          const linked = await listPostMedia(result.id, null);
          if (linked.length < photos.length) {
            throw new Error("사진이 게시글에 연결되지 않았습니다. 등록을 완료로 처리하지 않았습니다.");
          }
        }
        if (synced?.cleanupPending) cleanupNote = ` 빼낸 사진 파일은 아직 남아 있습니다. ${synced.cleanupError || ""}`.trim();
      }
      navigate("/mypage", { state: { notice: `등록했습니다. 검토 상태는 마이페이지에서 확인할 수 있습니다. ${cleanupNote}`.trim() } });
    } catch (err) {
      if (Number.isInteger(Number(err?.editVersion))) setVersion(Number(err.editVersion));
      if (err?.revisionVersion != null) setRevisionVersion(err.revisionVersion);
      setError(err?.message || "등록에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  if (authReady && !canSubmit) {
    return (
      <section className="mx-auto max-w-lg px-4 py-12">
        <h1 className="text-2xl font-bold text-navy-950">경험정보 등록</h1>
        <p className="mt-3 text-base leading-[1.65] text-slate-600">
          {session?.isGuest
            ? "테스트 모드가 꺼져 있어 게스트는 새 글을 등록할 수 없습니다. 가천대학교 계정으로 로그인해 주세요."
            : "경험정보를 등록하려면 가천대학교 계정으로 로그인해야 합니다."}
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <Link to="/login" state={{ from: "/register" }} className="rounded-lg bg-navy-900 px-4 py-2.5 text-center text-[15px] text-white">
            학교 계정으로 로그인
          </Link>
          {runtimeConfig?.testMode && !session?.userId ? (
            <Link to="/login" state={{ from: "/register" }} className="rounded-lg border border-slate-300 px-4 py-2.5 text-center text-[15px] text-navy-900">
              회원가입 없이 체험하기
            </Link>
          ) : null}
        </div>
      </section>
    );
  }

  if (!form) {
    return <section className="mx-auto max-w-3xl px-4 py-16 text-center text-slate-600">{error || "작성 화면을 준비하는 중입니다."}</section>;
  }

  return (
    <section className="mx-auto max-w-3xl px-4 py-8">
      <p className="text-sm leading-[1.6] text-slate-600">
        {session?.isGuest
          ? "게스트로 등록합니다. 로그아웃하거나 브라우저 데이터를 삭제하면 이 게스트 계정과 작성한 글에 다시 접근하지 못할 수 있습니다. 학번·연락처는 받지 않습니다."
          : editId
            ? "본인 글만 수정할 수 있습니다. 취소하면 저장되지 않습니다."
            : "가천대학교 인증 회원으로 등록합니다. 학번·연락처는 받지 않습니다. 검토 상태는 마이페이지에서 확인합니다."}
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
                setForm((f) => ({
                  ...f,
                  experienceType,
                  experienceSubtype: subtypesFor(experienceType)[0],
                }));
              }}
            >
              {EXPERIENCE_TYPES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-navy-900">
            경험 세부 유형
            <select className={field} value={form.experienceSubtype} onChange={(e) => set("experienceSubtype", e.target.value)}>
              {subtypes.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-navy-900">
            진로 분야
            <select className={field} value={form.careerField} onChange={(e) => set("careerField", e.target.value)}>
              {CAREER_FIELDS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-navy-900">
            준비기간
            <select className={field} value={form.preparationPeriod} onChange={(e) => set("preparationPeriod", e.target.value)}>
              {PERIODS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        <PhotoField items={photos} onChange={(next) => { setPhotosTouched(true); setPhotos(next); }} />
        {uploadNote ? <p className="text-sm text-slate-600">{uploadNote}</p> : null}
        <label className="block text-sm font-medium text-navy-900">
          본문
          <textarea className={field} rows={8} value={form.content} onChange={(e) => set("content", e.target.value)} />
        </label>
        <label className="block text-sm font-medium text-navy-900">
          준비 과정
          <textarea className={field} rows={3} value={form.preparationProcess} onChange={(e) => set("preparationProcess", e.target.value)} />
        </label>
        <label className="block text-sm font-medium text-navy-900">
          어려웠던 점
          <textarea className={field} rows={3} value={form.difficulties} onChange={(e) => set("difficulties", e.target.value)} />
        </label>
        <label className="block text-sm font-medium text-navy-900">
          후배에게 전하는 말
          <textarea className={field} rows={3} value={form.adviceToJuniors} onChange={(e) => set("adviceToJuniors", e.target.value)} />
        </label>
        <fieldset className="text-sm">
          <legend className="text-sm font-medium text-navy-900">태그</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {TAG_PRESETS.map((t) => (
              <label key={t} className="inline-flex items-center gap-1 text-slate-700">
                <input
                  type="checkbox"
                  checked={form.tags.includes(t)}
                  onChange={() =>
                    set(
                      "tags",
                      form.tags.includes(t) ? form.tags.filter((x) => x !== t) : [...form.tags, t]
                    )
                  }
                />
                {t}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block text-sm font-medium text-navy-900">
          공개 범위
          <select className={field} value={form.visibility} onChange={(e) => set("visibility", e.target.value)}>
            {VISIBILITY_OPTIONS.map((x) => (
              <option key={x.value} value={x.value}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-sm font-medium text-navy-900">공개 화면 미리보기</p>
          <p className="mt-1 text-base text-slate-800">작성자: {displayAuthor(form) || "(이름을 입력하면 여기에 표시됩니다)"}</p>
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
        <fieldset className="text-sm">
          <legend className="text-sm text-slate-600">공개동의</legend>
          {["동의", "미동의"].map((c) => (
            <label key={c} className="mr-4">
              <input type="radio" name="consent" checked={form.consent === c} onChange={() => set("consent", c)} /> {c}
            </label>
          ))}
        </fieldset>
        <fieldset className="text-sm">
          <legend className="text-sm text-slate-600">외부 AI 처리 동의</legend>
          <p className="mt-1 text-[13px] leading-[1.6] text-slate-500">
            승인 후 요약·태그 생성을 위해 제목과 본문이 OpenAI API로 전송될 수 있습니다. 전화번호·이메일·학번 등 개인정보는 적지 마세요.
          </p>
          {["동의", "미동의"].map((c) => (
            <label key={c} className="mr-4">
              <input type="radio" name="aiConsent" checked={form.aiConsent === c} onChange={() => set("aiConsent", c)} /> {c}
            </label>
          ))}
        </fieldset>
        {error && <p className="text-sm text-red-800">{error}</p>}
        <button type="submit" disabled={busy} className="rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] font-medium text-white disabled:opacity-50">
          {busy ? "저장 중" : "제출하기"}
        </button>
      </form>
    </section>
  );
}
