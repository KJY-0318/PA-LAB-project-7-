import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PostCard } from "../components/PostCard";
import { CAREER_FIELDS, EXPERIENCE_TYPES, SORTS, TAG_PRESETS } from "../data/constants";
import { isPublicPost, subtypesFor } from "../domain/post";
import { SEARCH_SCOPES, applyFilters, normalizeQuery, resolveSort, searchScope, sortPosts } from "../domain/search";
import { useApp } from "../store";
import { FeedbackLink } from "../components/FeedbackLink";

const SORT_IDS = SORTS.map((item) => item.id);

function filtersFromParams(params) {
  const tab = EXPERIENCE_TYPES.includes(params.get("tab")) ? params.get("tab") : "전체";
  const subtypeOptions = subtypesFor(tab);
  const rawSubtype = params.get("subtype") ?? "";
  const query = params.get("q") ?? "";
  return {
    query,
    scope: searchScope(params.get("scope")),
    tab,
    careerField: CAREER_FIELDS.includes(params.get("career")) ? params.get("career") : "",
    subtype: subtypeOptions.includes(rawSubtype) ? rawSubtype : "",
    tag: params.get("tag") ?? "",
    sort: resolveSort(query, params.get("sort"), SORT_IDS),
    sortChosen: SORT_IDS.includes(params.get("sort")),
  };
}

function paramsFromFilters(filters, sort, sortChosen) {
  const next = new URLSearchParams();
  const query = filters.query.trim();
  if (query) next.set("q", query);
  if (filters.scope === "title" || filters.scope === "body") next.set("scope", filters.scope);
  if (filters.tab !== "전체") next.set("tab", filters.tab);
  if (filters.careerField) next.set("career", filters.careerField);
  if (filters.subtype) next.set("subtype", filters.subtype);
  if (filters.tag) next.set("tag", filters.tag);
  if (sortChosen) next.set("sort", sort);
  return next;
}

export function HomePage() {
  const { store, likesOf, viewsOf } = useApp();
  const [params, setParams] = useSearchParams();
  const [heroReady, setHeroReady] = useState(true);
  const filters = filtersFromParams(params);
  const [draft, setDraft] = useState(() => filters);

  useEffect(() => {
    setDraft(filters);
  }, [filters.query, filters.scope, filters.tab, filters.careerField, filters.subtype, filters.tag]);

  function updateDraft(next) {
    setDraft((current) => {
      const merged = { ...current, ...next };
      if (next.tab && !subtypesFor(merged.tab).includes(merged.subtype)) merged.subtype = "";
      return merged;
    });
  }

  function commitSearch(event) {
    event?.preventDefault();
    const sort = filters.sortChosen ? filters.sort : resolveSort(draft.query, null, SORT_IDS);
    setParams(paramsFromFilters(draft, sort, filters.sortChosen), { replace: true });
    if (window.matchMedia("(max-width: 639px)").matches) {
      requestAnimationFrame(() => {
        document.getElementById("experience-results")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }

  function chooseSort(sort) {
    setParams(paramsFromFilters(filters, sort, true), { replace: true });
  }

  function resetAll() {
    const empty = { query: "", scope: "all", tab: "전체", careerField: "", subtype: "", tag: "" };
    setDraft(empty);
    setParams(new URLSearchParams(), { replace: true });
  }

  const subtypeOptions = subtypesFor(draft.tab);

  const publicPosts = useMemo(() => store.posts.filter(isPublicPost), [store.posts]);
  const results = useMemo(
    () => sortPosts(applyFilters(publicPosts, filters), filters.sort, likesOf, viewsOf, filters.query, filters.scope),
    [publicPosts, filters.query, filters.scope, filters.tab, filters.careerField, filters.subtype, filters.tag, filters.sort, likesOf, viewsOf]
  );
  const draftDirty = Boolean(
    normalizeQuery(draft.query) ||
      draft.scope !== "all" ||
      draft.tab !== "전체" ||
      draft.careerField ||
      draft.subtype ||
      draft.tag
  );
  const dirty = draftDirty || filters.sort !== "latest" || filters.sortChosen;
  const scopeLabel = SEARCH_SCOPES.find((item) => item.id === filters.scope)?.label;

  const filterChips = [
    filters.query.trim() ? `검색어: ${filters.query.trim()}` : null,
    filters.scope !== "all" ? `검색 범위: ${scopeLabel}` : null,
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
          <form className="mt-6 rounded-xl border border-white/50 bg-white/85 p-4 text-slate-800 shadow-sm sm:p-5" onSubmit={commitSearch}>
            <label className="sr-only" htmlFor="experience-search">
              경험정보 검색
            </label>
            <div className="relative min-w-0">
              <svg viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500">
                <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="M16 16.5 20 20.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              <input
                id="experience-search"
                value={draft.query}
                onChange={(e) => updateDraft({ query: e.target.value })}
                className="h-11 w-full rounded-md border border-slate-300 bg-white pl-10 pr-3 text-base text-slate-900 outline-none focus:border-accent-500"
                placeholder="검색어를 입력하세요"
              />
            </div>
            <fieldset className="mt-3">
              <legend className="text-[14px] font-medium text-slate-600">검색 범위</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {SEARCH_SCOPES.map((item) => (
                  <label
                    key={item.id}
                    className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-3 text-[15px] ${draft.scope === item.id ? "bg-navy-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}
                  >
                    <input
                      className="sr-only"
                      type="radio"
                      name="search-scope"
                      value={item.id}
                      checked={draft.scope === item.id}
                      onChange={() => updateDraft({ scope: item.id })}
                    />
                    {item.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="mt-3 text-[13px] leading-[1.6] text-slate-600 sm:text-sm">
              제목과 본문(경험 내용, 준비 과정, 어려웠던 점, 후배에게 전하는 말)에서 찾습니다. 영문 대소문자와 앞뒤 공백은 구분하지 않습니다.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {["전체", ...EXPERIENCE_TYPES].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => updateDraft({ tab: t })}
                  className={`rounded-full px-3 py-1.5 text-[15px] ${draft.tab === t ? "bg-navy-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="text-[14px] font-medium text-slate-600">
                진로 분야
                <select className="mt-1.5 h-11 w-full rounded-md border border-slate-300 bg-white px-2 text-[15px]" value={draft.careerField} onChange={(e) => updateDraft({ careerField: e.target.value })}>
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
                <select className="mt-1.5 h-11 w-full rounded-md border border-slate-300 bg-white px-2 text-[15px]" value={draft.subtype} onChange={(e) => updateDraft({ subtype: e.target.value })}>
                  <option value="">전체</option>
                  {subtypeOptions.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {draft.tag && !TAG_PRESETS.includes(draft.tag) ? (
                <button type="button" onClick={() => updateDraft({ tag: "" })} className="rounded-full bg-accent-500 px-3 py-1.5 text-[13px] text-white">
                  #{draft.tag}
                </button>
              ) : null}
              {TAG_PRESETS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => updateDraft({ tag: draft.tag === t ? "" : t })}
                  className={`rounded-full px-3 py-1.5 text-[13px] ${draft.tag === t ? "bg-accent-500 text-white" : "bg-slate-100 text-slate-700"}`}
                >
                  #{t}
                </button>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                disabled={!dirty}
                onClick={resetAll}
                className="h-11 flex-1 rounded-md border border-slate-300 bg-white text-[15px] text-navy-900 disabled:opacity-40"
              >
                초기화
              </button>
              <button type="submit" className="h-11 flex-[1.6] rounded-md bg-navy-900 text-base font-semibold text-white">
                검색하기
              </button>
            </div>
          </form>
          <FeedbackLink className="mt-3" />
        </div>
      </section>
      <section id="experience-results" className="mx-auto max-w-6xl scroll-mt-4 space-y-5 px-4 py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-navy-900">경험정보 통합 게시판</h2>
            <p className="mt-1 text-sm text-slate-600">작성자 동의 및 관리자 검토를 마친 게시물입니다.</p>
          </div>
          <FeedbackLink />
          <label className="text-sm text-slate-600">
            정렬
            <select className="ml-2 h-10 rounded-md border border-slate-300 bg-white px-2 text-[15px]" value={filters.sort} onChange={(e) => chooseSort(e.target.value)}>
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
