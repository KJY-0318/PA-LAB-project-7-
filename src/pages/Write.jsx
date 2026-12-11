import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CAREER_FIELDS, EXPERIENCE_TYPES, PERIODS, TAG_PRESETS, VISIBILITY } from "../data/constants";
import { buildSummary, subtypesFor } from "../domain/post";
import { useApp } from "../store";

const field = "mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-accent-500";

export function WritePage() {
  const { submitExperience } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    title: "",
    experienceType: "합격수기",
    careerField: "공무원",
    experienceSubtype: "공무원 시험",
    preparationPeriod: "6개월~1년",
    shortTip: "",
    content: "",
    preparationProcess: "",
    difficulties: "",
    adviceToJuniors: "",
    tags: [],
    visibility: "진로 분야 중심 공개",
    consent: "동의",
    aiConsent: "미동의",
    authorName: "익명",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const subtypes = useMemo(() => subtypesFor(form.experienceType), [form.experienceType]);

  function set(k, v) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!form.title.trim() || !form.shortTip.trim() || !form.content.trim()) {
      setError("제목, 한 줄 팁, 본문을 입력해 주세요.");
      return;
    }
    if (form.consent !== "동의") {
      setError("메인 공개를 위해서는 공개동의가 필요합니다. 미동의 글은 검토만 가능합니다.");
    }
    setBusy(true);
    try {
      const result = await submitExperience({
        ...form,
        relatedCourses: [],
        aiSummary: buildSummary(form),
      });
      navigate(`/submit/${result.id}`, {
        state: {
          lookupToken: result.lookup_token,
          submitterCode: result.submitter_code,
          title: form.title,
        },
      });
    } catch (err) {
      setError(err?.message || "등록에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl px-4 py-8">
      <p className="text-sm leading-[1.6] text-slate-600">로그인 없이 등록할 수 있습니다. 학번·연락처는 받지 않습니다. 제출 후 접수번호와 확인 토큰을 보관하세요.</p>
      <h1 className="mt-2 text-2xl font-bold text-navy-950">경험정보 등록</h1>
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
        <label className="block text-sm font-medium text-navy-900">
          한 줄 팁
          <input className={field} value={form.shortTip} onChange={(e) => set("shortTip", e.target.value)} />
        </label>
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
            {VISIBILITY.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-navy-900">
          표시 이름
          <input className={field} value={form.authorName} onChange={(e) => set("authorName", e.target.value)} />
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
          제출하기
        </button>
      </form>
    </section>
  );
}
