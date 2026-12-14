import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PostCard } from "../components/PostCard";
import { EXPERIENCE_TYPES, SORTS } from "../data/constants";
import { isPublicPost } from "../domain/post";
import { POPULAR_TAG_DISPLAY_CAP, popularTagPool, visibleTagCount } from "../domain/mobileTags";
import { SEARCH_SCOPES, applyFilters, normalizeQuery, popularTags, resolveSort, searchScope, selectedTags, sortPosts } from "../domain/search";
import { useApp } from "../store";
import { FeedbackLink } from "../components/FeedbackLink";

const SORT_IDS = SORTS.map((item) => item.id);

function filtersFromParams(params) {
  const tab = EXPERIENCE_TYPES.includes(params.get("tab")) ? params.get("tab") : "전체";
  const query = params.get("q") ?? "";
  return {
    query,
    scope: searchScope(params.get("scope")),
    tab,
    careerField: "",
    subtype: "",
    tags: selectedTags(params.getAll("tag")).slice(0, 2),
    sort: resolveSort(query, params.get("sort"), SORT_IDS, selectedTags(params.getAll("tag")).slice(0, 2)),
    sortChosen: SORT_IDS.includes(params.get("sort")),
  };
}

function paramsFromFilters(filters, sort, sortChosen) {
  const next = new URLSearchParams();
  const query = filters.query.trim();
  if (query) next.set("q", query);
  if (filters.scope === "title" || filters.scope === "body") next.set("scope", filters.scope);
  if (filters.tab !== "전체") next.set("tab", filters.tab);
  for (const tag of selectedTags(filters.tags)) next.append("tag", tag);
  if (sortChosen) next.set("sort", sort);
  return next;
}

export function HomePage() {
  const { store, likesOf, viewsOf } = useApp();
  const [params, setParams] = useSearchParams();
  const [heroReady, setHeroReady] = useState(true);
  const [tagsExpanded, setTagsExpanded] = useState(false);
  const [tagsOverflow, setTagsOverflow] = useState(false);
  const [visibleTagSlots, setVisibleTagSlots] = useState(POPULAR_TAG_DISPLAY_CAP);
  const tagLineRef = useRef(null);
  const tagMeasureRef = useRef(null);
  const moreMeasureRef = useRef(null);
  const filters = filtersFromParams(params);
  const tagKey = filters.tags.join("\n");
  const [draft, setDraft] = useState(() => filters);

  useEffect(() => {
    setDraft(filters);
  }, [filters.query, filters.scope, filters.tab, filters.careerField, filters.subtype, tagKey]);

  function updateDraft(next) {
    setDraft((current) => {
      return { ...current, ...next, subtype: "" };
    });
  }

  function toggleTag(tag) {
    setDraft((current) => {
      const tags = selectedTags(current.tags);
      if (tags.includes(tag)) {
        return { ...current, subtype: "", tags: tags.filter((item) => item !== tag) };
      }
      if (tags.length >= 2) return current;
      return { ...current, subtype: "", tags: [...tags, tag] };
    });
  }

  function commitSearch(event) {
    event?.preventDefault();
    const sort = filters.sortChosen ? filters.sort : resolveSort(draft.query, null, SORT_IDS, draft.tags);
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
    const empty = { query: "", scope: "all", tab: "전체", careerField: "", subtype: "", tags: [] };
    setDraft(empty);
    setParams(new URLSearchParams(), { replace: true });
  }

  const publicPosts = useMemo(() => store.posts.filter(isPublicPost), [store.posts]);
  const listedTags = useMemo(() => popularTags(publicPosts), [publicPosts]);
  const tagPool = useMemo(() => popularTagPool(listedTags), [listedTags]);

  useLayoutEffect(() => {
    const line = tagLineRef.current;
    const measure = tagMeasureRef.current;
    if (!line || !measure) return undefined;
    const update = () => {
      const widths = [...measure.querySelectorAll("[data-home-tag-measure]")].map((el) => el.offsetWidth);
      const gap = 8;
      const full = line.clientWidth;
      const fitAll = visibleTagCount(widths, full, gap) >= widths.length;
      const moreWidth = moreMeasureRef.current?.offsetWidth || 0;
      const available = fitAll ? full : Math.max(0, full - moreWidth - gap);
      const count = fitAll ? widths.length : visibleTagCount(widths, available, gap);
      setVisibleTagSlots(count);
      setTagsOverflow(!fitAll);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [tagPool]);
  const results = useMemo(
    () => sortPosts(applyFilters(publicPosts, filters), filters.sort, likesOf, viewsOf, filters.query, filters.scope, filters.tags),
    [publicPosts, filters.query, filters.scope, filters.tab, filters.careerField, filters.subtype, tagKey, filters.sort, likesOf, viewsOf]
  );
  const draftDirty = Boolean(
    normalizeQuery(draft.query) ||
      draft.scope !== "all" ||
      draft.tab !== "전체" ||
      draft.careerField ||
      draft.tags.length
  );
  const dirty = draftDirty || filters.sort !== "latest" || filters.sortChosen;
  const scopeLabel = SEARCH_SCOPES.find((item) => item.id === filters.scope)?.label;

  const filterChips = [
    filters.query.trim() ? `검색어: ${filters.query.trim()}` : null,
    filters.scope !== "all" ? `검색 범위: ${scopeLabel}` : null,
    filters.tab !== "전체" ? `글 종류: ${filters.tab}` : null,
    filters.tags.length ? `태그: ${filters.tags.map((tag) => `#${tag}`).join(" ")}` : null,
  ].filter(Boolean);

  return (
    <>
      <section className="relative overflow-hidden bg-navy-900 text-white sm:min-h-[38rem]">
        {heroReady ? (
          <img
            src="/images/law-college-hero.png"
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-[center_30%] sm:object-[center_40%]"
            onError={() => setHeroReady(false)}
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-b from-navy-950/50 via-navy-900/40 to-navy-950/75" aria-hidden="true" />
        <div className="relative mx-auto flex max-w-6xl flex-col justify-end px-4 py-4 text-left sm:min-h-[38rem] sm:py-10">
          <p className="text-[13px] tracking-wide text-white/90">가천대학교 행정학과</p>
          <h1 className="mt-2 max-w-3xl text-[1.7rem] font-bold leading-snug text-white sm:text-[2.25rem]">행정학과 경험정보 통합 플랫폼</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-white sm:text-[17px]">
            선배들의 경험과 정보를 통해 나에게 필요한 진로와 학교생활의 길을 찾아보세요.
          </p>
          <form className="mt-4 rounded-xl border border-white/50 bg-white/85 p-3 text-slate-800 shadow-sm sm:mt-6 sm:p-5" onSubmit={commitSearch}>
            <label className="sr-only" htmlFor="experience-search">
              경험정보 검색
            </label>
            <div className="flex h-11 min-w-0 items-stretch overflow-hidden rounded-md border border-slate-300 bg-white focus-within:border-accent-500">
              <div className="relative min-w-0 flex-1">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500">
                  <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
                  <path d="M16 16.5 20 20.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <input
                  id="experience-search"
                  value={draft.query}
                  onChange={(e) => updateDraft({ query: e.target.value })}
                  className="h-full w-full border-0 bg-transparent pl-10 pr-2 text-base text-slate-900 outline-none"
                  placeholder="검색어를 입력하세요"
                />
              </div>
              <div className="w-px shrink-0 self-stretch bg-slate-300" aria-hidden="true" />
              <label className="relative shrink-0">
                <span className="sr-only">검색 범위</span>
                <select
                  aria-label="검색 범위"
                  value={draft.scope}
                  onChange={(e) => updateDraft({ scope: e.target.value })}
                  className="h-full appearance-none bg-transparent pl-2 pr-7 text-[13px] font-medium text-navy-900 outline-none sm:pl-3 sm:text-[15px]"
                >
                  <option value="all">제목+본문</option>
                  <option value="body">본문만</option>
                  <option value="title">제목만</option>
                </select>
                <svg viewBox="0 0 20 20" aria-hidden="true" className="pointer-events-none absolute right-1.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500">
                  <path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </label>
            </div>
            <p className="mt-3 hidden text-sm leading-[1.6] text-slate-600 sm:block">
              제목과 본문(경험 내용, 준비 과정, 어려웠던 점, 후배에게 전하는 말)에서 찾습니다. 영문 대소문자와 앞뒤 공백은 구분하지 않습니다.
            </p>
            <div className="mt-2 flex flex-wrap gap-2 sm:mt-4">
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
            {tagPool.length ? (
            <div className="mt-2 sm:mt-4">
              <p className="flex flex-wrap items-baseline gap-x-2 text-[14px] font-medium text-slate-600">
                많이 등록된 태그
                <span className="text-[12px] font-normal text-slate-400">최대 2개 선택</span>
              </p>
              <div ref={tagLineRef} className="relative mt-1.5">
                <div ref={tagMeasureRef} className="pointer-events-none invisible absolute flex gap-2" aria-hidden="true">
                  {tagPool.map((t) => (
                    <span key={t} data-home-tag-measure className="shrink-0 rounded-full px-3 py-1.5 text-[13px]">
                      #{t}
                    </span>
                  ))}
                </div>
                <span ref={moreMeasureRef} className="pointer-events-none invisible absolute text-[13px] font-medium" aria-hidden="true">
                  더보기
                </span>
                <div className="flex items-start gap-2">
                  <div className={`flex min-w-0 flex-1 gap-2 ${tagsExpanded ? "flex-wrap" : "flex-nowrap"}`}>
                    {(tagsExpanded ? tagPool : tagPool.slice(0, visibleTagSlots)).map((t) => {
                      const selected = draft.tags.includes(t);
                      return (
                        <button
                          key={t}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => toggleTag(t)}
                          className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] ${selected ? "bg-accent-500 text-white ring-2 ring-navy-900" : "bg-slate-100 text-slate-700"}`}
                        >
                          #{t}
                        </button>
                      );
                    })}
                  </div>
                  {tagsExpanded || tagsOverflow ? (
                    <button
                      type="button"
                      className="shrink-0 py-1.5 text-[13px] font-medium text-navy-900 underline"
                      onClick={() => setTagsExpanded((open) => !open)}
                    >
                      {tagsExpanded ? "접기" : "더보기"}
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
            ) : null}
            <div className="mt-2 flex gap-2 sm:mt-4">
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
        </div>
      </section>
      <section id="experience-results" className="mx-auto max-w-6xl scroll-mt-4 space-y-5 border-t border-slate-200 px-4 py-6">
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
