import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PostCard } from "../components/PostCard";
import { CAREER_FIELDS, EXPERIENCE_TYPES, SORTS, TAG_PRESETS } from "../data/constants";
import { isPublicPost, subtypesFor } from "../domain/post";
import { useApp } from "../store";

function matchesQuery(post, q) {
  const n = q.trim().toLowerCase();
  if (!n) return true;
  return [post.title, post.content, post.adviceToJuniors, post.preparationProcess, ...post.aiSummary, post.careerField, post.experienceSubtype, ...post.relatedCourses, ...post.tags]
    .join(" ")
    .toLowerCase()
    .includes(n);
}

function applyFilters(posts, f) {
  return posts.filter((p) => {
    if (f.tab !== "전체" && p.experienceType !== f.tab) return false;
    if (f.careerField && p.careerField !== f.careerField) return false;
    if (f.subtype && p.experienceSubtype !== f.subtype) return false;
    if (f.tag && !p.tags.includes(f.tag)) return false;
    return matchesQuery(p, f.query);
  });
}

function sortPosts(posts, sort, likesOf, viewsOf) {
  const copy = [...posts];
  copy.sort((a, b) => {
    if (sort === "oldest") {
      if (a.createdAt === b.createdAt) return a.id < b.id ? -1 : 1;
      return a.createdAt < b.createdAt ? -1 : 1;
    }
    if (sort === "views") {
      const d = viewsOf(b) - viewsOf(a);
      if (d !== 0) return d;
      return a.createdAt < b.createdAt ? 1 : -1;
    }
    if (sort === "likes") {
      const d = likesOf(b.id) - likesOf(a.id);
      if (d !== 0) return d;
      return a.createdAt < b.createdAt ? 1 : -1;
    }
    return a.createdAt < b.createdAt ? 1 : -1;
  });
  return copy;
}

function filtersFromParams(params) {
  const tab = EXPERIENCE_TYPES.includes(params.get("tab")) ? params.get("tab") : "전체";
  const subtypeOptions = subtypesFor(tab);
  const rawSubtype = params.get("subtype") ?? "";
  return {
    query: params.get("q") ?? "",
    tab,
    careerField: CAREER_FIELDS.includes(params.get("career")) ? params.get("career") : "",
    subtype: subtypeOptions.includes(rawSubtype) ? rawSubtype : "",
    tag: params.get("tag") ?? "",
    sort: SORTS.some((s) => s.id === params.get("sort")) ? params.get("sort") : "latest",
  };
}

export function HomePage() {
  const { store, likesOf, viewsOf } = useApp();
  const [params, setParams] = useSearchParams();
  const [qDraft, setQDraft] = useState(params.get("q") ?? "");
  const [heroReady, setHeroReady] = useState(true);

  const filters = filtersFromParams(params);

  function patch(next) {
    const merged = { ...filters, ...next };
    const p = new URLSearchParams();
    if (merged.query.trim()) p.set("q", merged.query.trim());
    if (merged.tab !== "전체") p.set("tab", merged.tab);
    if (merged.careerField) p.set("career", merged.careerField);
    if (merged.subtype) p.set("subtype", merged.subtype);
    if (merged.tag) p.set("tag", merged.tag);
    if (merged.sort && merged.sort !== "latest") p.set("sort", merged.sort);
    setParams(p, { replace: true });
  }

  function resetAll() {
    setQDraft("");
    setParams(new URLSearchParams(), { replace: true });
  }

  const subtypeOptions = subtypesFor(filters.tab);

  const publicPosts = useMemo(() => store.posts.filter(isPublicPost), [store.posts]);
  const results = useMemo(
    () => sortPosts(applyFilters(publicPosts, filters), filters.sort, likesOf, viewsOf),
    [publicPosts, filters.query, filters.tab, filters.careerField, filters.subtype, filters.tag, filters.sort, likesOf, viewsOf]
  );
  const dirty = Boolean(filters.query.trim() || filters.tab !== "전체" || filters.careerField || filters.subtype || filters.tag);

  const filterChips = [
    filters.query.trim() ? `검색어: ${filters.query.trim()}` : null,
    filters.tab !== "전체" ? `경험 유형: ${filters.tab}` : null,
    filters.careerField ? `진로 분야: ${filters.careerField}` : null,
    filters.subtype ? `경험 세부 유형: ${filters.subtype}` : null,
    filters.tag ? `태그: #${filters.tag}` : null,
  ].filter(Boolean);

  return (
    <>
      <section className="relative min-h-[34rem] overflow-hidden bg-navy-900 text-white sm:min-h-[38rem]">
        {heroReady ? (
          <img
            src="/images/law-college-hero.png"
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-[center_30%] sm:object-[center_40%]"
            onError={() => setHeroReady(false)}
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-b from-navy-950/50 via-navy-900/40 to-navy-950/75" aria-hidden="true" />
        <div className="relative mx-auto flex min-h-[34rem] max-w-6xl flex-col justify-end px-4 py-8 text-left sm:min-h-[38rem] sm:py-10">
          <p className="text-[13px] tracking-wide text-white/90">가천대학교 행정학과</p>
          <h1 className="mt-2 max-w-3xl text-[1.7rem] font-bold leading-snug text-white sm:text-[2.25rem]">행정학과 경험정보 통합 플랫폼</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-white sm:text-[17px]">
            선배들의 경험과 정보를 통해 나에게 필요한 진로와 학교생활의 길을 찾아보세요.
          </p>
          <div className="mt-6 rounded-xl border border-white/50 bg-white/85 p-4 text-slate-800 shadow-sm sm:p-5">
            <form
              className="flex flex-col gap-3 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                patch({ query: qDraft });
              }}
            >
              <label className="sr-only" htmlFor="experience-search">
                경험정보 검색
              </label>
              <div className="relative min-w-0 flex-1">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500">
                  <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
                  <path d="M16 16.5 20 20.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <input
                  id="experience-search"
                  value={qDraft}
                  onChange={(e) => setQDraft(e.target.value)}
                  className="h-11 w-full rounded-md border border-slate-300 bg-white pl-10 pr-3 text-base text-slate-900 outline-none focus:border-accent-500"
                  placeholder="제목, 본문, 키워드로 검색"
                />
              </div>
              <button type="submit" className="h-11 shrink-0 rounded-md bg-navy-900 px-4 text-base text-white">
                검색
              </button>
            </form>
            <p className="mt-3 text-[13px] leading-[1.6] text-slate-600 sm:text-sm">제목, 본문, 키워드로 경험정보를 찾을 수 있습니다.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {["전체", ...EXPERIENCE_TYPES].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    const list = subtypesFor(t);
                    patch({ tab: t, subtype: list.includes(filters.subtype) ? filters.subtype : "" });
                  }}
                  className={`rounded-full px-3 py-1.5 text-[15px] ${filters.tab === t ? "bg-navy-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-[14px] font-medium text-slate-600">
                진로 분야
                <select className="mt-1.5 h-11 w-full rounded-md border border-slate-300 bg-white px-2 text-[15px]" value={filters.careerField} onChange={(e) => patch({ careerField: e.target.value })}>
                  <option value="">전체</option>
                  {CAREER_FIELDS.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-[14px] font-medium text-slate-600">
                경험 세부 유형
                <select className="mt-1.5 h-11 w-full rounded-md border border-slate-300 bg-white px-2 text-[15px]" value={filters.subtype} onChange={(e) => patch({ subtype: e.target.value })}>
                  <option value="">전체</option>
                  {subtypeOptions.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-end sm:col-span-2 lg:col-span-1">
                <button
                  type="button"
                  disabled={!dirty}
                  onClick={resetAll}
                  className="h-11 w-full rounded-md border border-slate-300 bg-white text-[15px] text-navy-900 disabled:opacity-40"
                >
                  검색어·필터 초기화
                </button>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {filters.tag && !TAG_PRESETS.includes(filters.tag) ? (
                <button type="button" onClick={() => patch({ tag: "" })} className="rounded-full bg-accent-500 px-3 py-1.5 text-[13px] text-white">
                  #{filters.tag}
                </button>
              ) : null}
              {TAG_PRESETS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => patch({ tag: filters.tag === t ? "" : t })}
                  className={`rounded-full px-3 py-1.5 text-[13px] ${filters.tag === t ? "bg-accent-500 text-white" : "bg-slate-100 text-slate-700"}`}
                >
                  #{t}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl space-y-5 px-4 py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-navy-900">경험정보 통합 게시판</h2>
            <p className="mt-1 text-sm text-slate-600">작성자 동의 및 관리자 검토를 마친 게시물입니다.</p>
          </div>
          <label className="text-sm text-slate-600">
            정렬
            <select className="ml-2 h-10 rounded-md border border-slate-300 bg-white px-2 text-[15px]" value={filters.sort} onChange={(e) => patch({ sort: e.target.value })}>
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <p className="text-base font-semibold text-navy-900">검색 결과 {results.length}건</p>
          <p className="mt-1 text-sm leading-[1.65] text-slate-600">
            {filterChips.length ? filterChips.join(" · ") : "검색어와 필터 없이 전체 공개 게시글을 보여 줍니다."}
          </p>
        </div>
        {results.length === 0 ? (
          <div role="status" className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center text-base leading-[1.65] text-slate-600">
            {publicPosts.length === 0 && !dirty ? (
              "아직 등록된 경험정보가 없습니다."
            ) : (
              <>
                <p>선택한 검색어와 필터에 맞는 게시글이 없습니다.</p>
                <p className="mt-2 text-sm">조건을 바꾸거나 검색어·필터를 초기화해 보세요.</p>
                {dirty ? (
                  <button type="button" onClick={resetAll} className="mt-4 rounded-md bg-navy-900 px-4 py-2 text-[15px] text-white">
                    검색어·필터 초기화
                  </button>
                ) : null}
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {results.map((p) => (
              <PostCard key={p.id} post={p} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
