import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PhotoGallery } from "../components/PhotoGallery";
import { watchPostMedia } from "../lib/postMedia";
import { changedFields } from "../lib/revisionRules";
import { useApp } from "../store";

const LABELS = {
  title: "제목",
  content: "본문",
  experienceType: "경험 유형",
  careerField: "진로 분야",
  consent: "공개 동의",
  visibility: "공개 범위",
};

function asDraft(body) {
  return {
    title: body?.title,
    content: body?.content,
    experienceType: body?.experience_type,
    careerField: body?.career_field,
    consent: body?.consent,
    visibility: body?.visibility,
  };
}

export function AdminRevisionPage() {
  const { id } = useParams();
  const { store, decideRevision, generateAi, refresh } = useApp();
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const revision = (store.revisions || []).find((item) => item.id === id);
  const post = store.posts.find((item) => item.id === revision?.post_id);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [publishedPhotos, setPublishedPhotos] = useState([]);
  const [draftPhotos, setDraftPhotos] = useState([]);
  const [photoState, setPhotoState] = useState("loading");
  const [photoError, setPhotoError] = useState("");

  useEffect(() => {
    refreshRef.current(true);
  }, [id]);

  useEffect(() => {
    if (!revision?.post_id) return undefined;
    return watchPostMedia(revision.post_id, revision.id, (rows) => {
      const published = rows.filter((row) => row.published && !row.revision_id);
      const draft = rows.filter((row) => row.revision_id === revision.id);
      setPublishedPhotos(published);
      setDraftPhotos(draft);
      setPhotoError("");
      setPhotoState(published.length || draft.length ? "ready" : "empty");
    }, (err) => {
      setPhotoError(err?.message || "사진을 불러오지 못했습니다.");
      setPhotoState((current) => (current === "ready" ? "ready" : "error"));
    });
  }, [revision?.id, revision?.post_id]);

  if (!revision || !post) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p>수정본을 찾을 수 없습니다. 목록을 새로고침한 뒤 다시 열어 주세요.</p>
        <Link to="/admin" className="text-accent-600">검토 목록</Link>
      </section>
    );
  }

  const draft = asDraft(revision.body);
  const published = {
    title: post.title,
    content: post.content,
    experienceType: post.experienceType,
    careerField: post.careerField,
    consent: post.consent,
    visibility: post.visibility,
  };
  const changed = new Set(changedFields(published, draft));

  async function decide(status) {
    setBusy(true);
    setMsg("");
    try {
      const result = await decideRevision(revision.id, status, reason, revision.version);
      if (status === "승인") {
        try {
          const ai = await generateAi(post.id, { force: false });
          setMsg(ai.skipped ? `승인했습니다. ${ai.reason}` : "승인했고 AI 요약·태그를 갱신했습니다.");
        } catch (err) {
          setMsg(`승인했습니다. AI 갱신은 실패했습니다: ${err?.message || err}`);
        }
        await refresh(true);
      } else {
        setMsg("검토 결과를 저장했습니다. 기존 공개본은 그대로입니다.");
      }
      if (result?.ai_consent === "미동의" && status === "승인") {
        setMsg("승인했습니다. AI 활용에 동의하지 않아 요약은 만들지 않습니다.");
      }
    } catch (err) {
      if (err?.code === "conflict") await refresh(true);
      setMsg(err?.message || "저장하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl px-4 py-8">
      <Link to="/admin" className="text-[15px] text-accent-600">← 검토 목록</Link>
      <h1 className="mt-3 text-2xl font-bold text-navy-950">수정본 검토</h1>
      <p className="mt-2 text-sm leading-[1.65] text-slate-600">신규 글 검토와 별개입니다. 승인하기 전까지 공개본은 바뀌지 않습니다.</p>
      {photoState === "loading" ? <p className="mt-4 text-sm text-slate-600">사진을 불러오는 중</p> : null}
      {photoState === "empty" ? <p className="mt-4 text-sm text-slate-600">첨부된 사진이 없습니다.</p> : null}
      {photoState === "error" ? <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{photoError}</p> : null}
      {photoState === "ready" && publishedPhotos.length ? (
        <div className="mt-4">
          <h2 className="mb-2 text-sm font-medium text-navy-900">현재 공개 사진</h2>
          <PhotoGallery photos={publishedPhotos} />
        </div>
      ) : null}
      {draftPhotos.length ? (
        <div className="mt-4">
          <h2 className="mb-2 text-sm font-medium text-navy-900">수정본 사진</h2>
          <PhotoGallery photos={draftPhotos} />
        </div>
      ) : null}
      {msg ? <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-navy-900">{msg}</p> : null}
      <div className="mt-5 space-y-3">
        {[...changed].concat(["title", "content"].filter((key) => !changed.has(key))).map((key) => (
          <div key={key} className={`rounded-xl border p-4 ${changed.has(key) ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-white"}`}>
            <p className="text-sm font-medium text-navy-900">{LABELS[key]} {changed.has(key) ? "· 변경됨" : ""}</p>
            <p className="mt-2 text-sm text-slate-500">공개본</p>
            <p className="whitespace-pre-wrap text-sm leading-[1.65]">{published[key]}</p>
            <p className="mt-2 text-sm text-slate-500">수정본</p>
            <p className="whitespace-pre-wrap text-sm leading-[1.65]">{draft[key]}</p>
          </div>
        ))}
      </div>
      <label className="mt-5 block text-sm font-medium text-navy-900">
        수정 요청·반려 사유
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1.5 min-h-24 w-full rounded-md border border-slate-300 px-3 py-2.5" />
      </label>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => decide("승인")} className="rounded-md bg-navy-900 px-3 py-2 text-[15px] text-white disabled:opacity-40">승인</button>
        <button type="button" disabled={busy} onClick={() => decide("수정 요청")} className="rounded-md border border-slate-300 px-3 py-2 text-[15px] disabled:opacity-40">수정 요청</button>
        <button type="button" disabled={busy} onClick={() => decide("반려")} className="rounded-md border border-slate-300 px-3 py-2 text-[15px] disabled:opacity-40">반려</button>
      </div>
    </section>
  );
}
