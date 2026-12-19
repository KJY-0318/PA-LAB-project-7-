import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PostCard } from "../components/PostCard";
import { EXPERIENCE_TYPES, SORTS } from "../data/constants";
import { isPublicPost } from "../domain/post";
import { applyFilters, normalizeQuery, popularTags, resolveSort, searchScope, selectedTags, sortPosts } from "../domain/search";
import { useApp } from "../store";
const SORT_IDS = SORTS.map((item) => item.id);
const PAGE_SIZE = 10;
const CAREER_FILTERS = [
  { label: "전체", value: "" },
  { label: "공무원", value: "공무원" },
  { label: "공기업", value: "공기업" },
  { label: "사기업", value: "사기업" },
  { label: "전문직", value: "전문직" },
  { label: "대학원", value: "대학원 진학" },
  { label: "기타", value: "기타" },
];
const ACTIVITY_FILTERS = [
  { label: "전체", value: "" },
  { label: "인턴", value: "인턴십" },
  { label: "공모전", value: "공모전" },
  { label: "대외활동", value: "대외활동" },
  { label: "교환학생", value: "교환학생" },
  { label: "현장실습", value: "현장실습" },
  { label: "동아리·학회", value: "동아리 및 학회" },
  { label: "봉사활동", value: "봉사활동" },
  { label: "기타", value: "기타" },
];
const CAREER_VALUES = new Set(CAREER_FILTERS.map((item) => item.value));
const ACTIVITY_VALUES = new Set(ACTIVITY_FILTERS.map((item) => item.value));
const TAG_CACHE = "itgo-popular-tags";

function readCachedTags() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(TAG_CACHE) || "[]");
    return Array.isArray(parsed) ? parsed.filter((tag) => typeof tag === "string" && tag).slice(0, 10) : [];
  } catch {
    return [];
  }
}

function filtersFromParams(params) {
  const requested = params.get("tab");
  const tab = requested === "합격수기" || requested === "학교생활경험" ? requested : "전체";
  const query = params.get("q") ?? "";
  const requestedField = params.get("field") || "";
  const requestedSubtype = params.get("subtype") || "";
  const careerField = tab === "합격수기" && CAREER_VALUES.has(requestedField) ? requestedField : "";
  const subtype = tab === "학교생활경험" && ACTIVITY_VALUES.has(requestedSubtype) ? requestedSubtype : "";
  const tags = selectedTags(params.getAll("tag"));
  return {
    query,
    scope: searchScope(params.get("scope")),
    tab,
    careerField,
    subtype,
    tags,
    sort: resolveSort(query, params.get("sort"), SORT_IDS, tags),
    sortChosen: SORT_IDS.includes(params.get("sort")),
  };
}

function paramsFromFilters(filters, sort, sortChosen) {
  const next = new URLSearchParams();
  const query = filters.query.trim();
  if (query) next.set("q", query);
  if (filters.scope && filters.scope !== "all") next.set("scope", filters.scope);
  if (filters.tab && filters.tab !== "전체") next.set("tab", filters.tab);
  if (filters.tab === "합격수기" && filters.careerField) next.set("field", filters.careerField);
  if (filters.tab === "학교생활경험" && filters.subtype) next.set("subtype", filters.subtype);
  for (const tag of selectedTags(filters.tags)) next.append("tag", tag);
  if (sortChosen) next.set("sort", sort);
  return next;
}

export function HomePage() {
  const { store, likesOf, viewsOf, authReady, session } = useApp();
  const member = Boolean(authReady && session?.isCampusMember);
  const [params, setParams] = useSearchParams();
  const [heroReady, setHeroReady] = useState(true);
  const filters = filtersFromParams(params);
  const tagKey = filters.tags.join("\n");
  const [draft, setDraft] = useState(() => filters);

  useEffect(() => {
    setDraft(filters);
  }, [filters.query, filters.scope, filters.tab, filters.careerField, filters.subtype, tagKey]);

  function updateDraft(next) {
    setDraft((current) => ({ ...current, ...next }));
  }

  function applyNow(next) {
    const merged = { ...draft, ...next };
    if (next.tab && next.tab !== draft.tab) {
      merged.careerField = "";
      merged.subtype = "";
    }
    if (merged.tab !== "합격수기") merged.careerField = "";
    if (merged.tab !== "학교생활경험") merged.subtype = "";
    setDraft(merged);
    const sort = filters.sortChosen ? filters.sort : resolveSort(merged.query, null, SORT_IDS, merged.tags);
    setParams(paramsFromFilters(merged, sort, filters.sortChosen), { replace: true });
  }

  function toggleTag(tag) {
    const tags = selectedTags(draft.tags);
    applyNow({ tags: tags.includes(tag) ? tags.filter((item) => item !== tag) : [...tags, tag] });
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
  const tagPool = useMemo(() => popularTags(publicPosts).slice(0, 10), [publicPosts]);
  const [shownTags, setShownTags] = useState(readCachedTags);
  useEffect(() => {
    if (!tagPool.length) return;
    setShownTags(tagPool);
    try {
      sessionStorage.setItem(TAG_CACHE, JSON.stringify(tagPool));
    } catch {
      /* 저장 실패해도 화면의 태그 칸은 유지 */
    }
  }, [tagPool]);
  const results = useMemo(
    () => sortPosts(applyFilters(publicPosts, filters), filters.sort, likesOf, viewsOf, filters.query, filters.scope, filters.tags),
    [publicPosts, filters.query, filters.scope, filters.tab, filters.careerField, filters.subtype, tagKey, filters.sort, likesOf, viewsOf]
  );
  const pageCount = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const page = Math.min(pageCount, Math.max(1, Number(params.get("page")) || 1));
  const pageItems = results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function goPage(next) {
    const nextParams = new URLSearchParams(params);
    if (next <= 1) nextParams.delete("page");
    else nextParams.set("page", String(next));
    setParams(nextParams, { replace: true });
    document.getElementById("experience-results")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const draftDirty = Boolean(
    normalizeQuery(draft.query) ||
      draft.scope !== "all" ||
      draft.scope !== "all" ||
      draft.tab !== "전체" ||
      draft.careerField ||
      draft.subtype ||
      draft.tags.length
  );
  const dirty = draftDirty || filters.sort !== "latest" || filters.sortChosen;
  const filterChips = [
    filters.query.trim() ? `검색어: ${filters.query.trim()}` : null,
    filters.careerField ? `진로: ${CAREER_FILTERS.find((item) => item.value === filters.careerField)?.label || filters.careerField}` : null,
    filters.subtype ? `활동: ${ACTIVITY_FILTERS.find((item) => item.value === filters.subtype)?.label || filters.subtype}` : null,
    filters.tab !== "전체" ? `글 종류: ${filters.tab}` : null,
    filters.tags.length ? `태그: ${filters.tags.map((tag) => `#${tag}`).join(" ")}` : null,
  ].filter(Boolean);

  return (
    <>
      <section className="home-hero relative overflow-hidden bg-[#14386e] text-white">
        {heroReady ? (
          <img
            src="/images/law-college-hero.png"
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-center"
            onError={() => setHeroReady(false)}
          />
        ) : null}
        <div
          className="absolute inset-0 bg-[linear-gradient(180deg,rgba(12,58,128,0.55)_0%,rgba(18,82,168,0.42)_46%,rgba(10,48,112,0.58)_100%)]"
          aria-hidden="true"
        />
        <div className="relative mx-auto box-border max-w-[1400px] px-4 py-8 text-left md:px-6 sm:py-10 lg:px-12">
          <p className="hero-copy inline-flex max-w-full rounded-full border border-white/45 bg-[#3d7fe8]/35 px-4 py-1.5 text-[13px] font-medium leading-snug tracking-wide text-white sm:text-sm">
            가천대학교 행정학과 경험정보 통합 플랫폼
          </p>
          <h1 className="mt-4 max-w-full text-left text-[1.45rem] font-bold leading-[1.32] tracking-[-0.02em] text-white min-[400px]:text-[1.55rem] sm:text-[2.05rem] sm:leading-tight sm:tracking-normal min-[1100px]:whitespace-nowrap min-[1100px]:text-[2.35rem]">
            <span className="block sm:inline">경험을 잇고,</span>{" "}
            <span className="block whitespace-nowrap sm:inline">사람을 잇고, 기회를 잇는다.</span>
          </h1>
          <div className="hero-copy mt-2.5 text-left sm:mt-3">
            <p className="whitespace-nowrap text-[16px] font-semibold leading-snug text-white sm:whitespace-normal sm:text-[17px] sm:font-medium">
              선배의 경험이 후배의 길이 되는 곳, 잇고.
            </p>
            <p className="mt-[5px] text-[14px] font-normal leading-snug text-white/95 sm:mt-0.5 sm:text-[16px]">
              <span className="block sm:inline">합격수기부터 학교생활 경험까지,</span>{" "}
              <span className="block sm:inline">나에게 필요한 정보를 찾고 나만의 경험을 공유해 보세요.</span>
            </p>
          </div>
          <form className="mt-4 rounded-2xl border border-white/80 bg-white/86 p-2.5 text-[#183153] shadow-sm sm:p-3" onSubmit={commitSearch}>
            <label className="sr-only" htmlFor="experience-search">
              경험정보 검색
            </label>
            <div className="flex h-10 min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white pl-2 pr-1">
              <label className="sr-only" htmlFor="search-scope">검색 범위</label>
              <select
                id="search-scope"
                className="h-7 max-w-[6.4rem] shrink-0 rounded-lg bg-[#eef4fc] px-1 text-[11px] font-medium text-[#0D2B55] sm:h-8 sm:max-w-[9.5rem] sm:px-2 sm:text-[13px]"
                value={draft.scope}
                onChange={(e) => applyNow({ scope: e.target.value })}
              >
                <option value="all">게시물+제목</option>
                <option value="body">게시물</option>
                <option value="title">제목</option>
              </select>
              <input
                id="experience-search"
                value={draft.query}
                onChange={(e) => updateDraft({ query: e.target.value })}
                className="h-full min-w-0 flex-1 border-0 bg-transparent text-[14px] text-[#183153] outline-none placeholder:text-slate-400 sm:text-[15px]"
                placeholder="경험, 합격수기, 키워드를 검색해 보세요."
              />
              <button type="submit" aria-label="검색하기" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#0D2B55] text-white">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
                  <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
                  <path d="M16 16.5 20 20.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="relative block min-w-0">
                <span className="sr-only">정보 유형</span>
                <svg viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#0D2B55]">
                  <path fill="none" stroke="currentColor" strokeWidth="1.8" d="M4 7h16M4 12h16M4 17h10" />
                </svg>
                <select
                  className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white pl-9 pr-8 text-[14px] font-medium text-[#0D2B55] sm:text-[15px]"
                  value={draft.tab}
                  onChange={(e) => applyNow({ tab: e.target.value })}
                >
                  <option value="전체">전체</option>
                  {EXPERIENCE_TYPES.map((type) => (
                    <option key={type} value={type}>{type}</option>
                  ))}
                </select>
                <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#0D2B55]">▼</span>
              </label>
              <label className="relative block min-w-0">
                <span className="sr-only">{draft.tab === "학교생활경험" ? "활동 유형" : "진로 분야"}</span>
                <select
                  className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3 pr-8 text-[14px] font-medium text-[#0D2B55] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 sm:text-[15px]"
                  value={draft.tab === "학교생활경험" ? draft.subtype : draft.tab === "합격수기" ? draft.careerField : ""}
                  disabled={draft.tab === "전체"}
                  onChange={(e) => applyNow(draft.tab === "학교생활경험" ? { subtype: e.target.value } : { careerField: e.target.value })}
                >
                  <option value="">{draft.tab === "전체" ? "유형을 먼저 고르세요" : draft.tab === "학교생활경험" ? "어떤 활동인지 골라 보세요" : "진로를 골라보세요"}</option>
                  {(draft.tab === "학교생활경험" ? ACTIVITY_FILTERS : CAREER_FILTERS).filter((item) => item.value).map((item) => (
                    <option key={item.label} value={item.value}>{item.label}</option>
                  ))}
                </select>
                <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#0D2B55]">▼</span>
              </label>
            </div>
            {member && shownTags.length ? (
              <div className="mt-2 border-t border-[#d5e2f2] pt-2">
                <p className="text-[13px] font-semibold text-[#0D2B55]">인기 태그</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {shownTags.map((tag) => {
                    const selected = draft.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleTag(tag)}
                        className={`rounded-full px-2.5 py-px text-[13px] leading-5 ${selected ? "bg-[#0D2B55] text-white" : "bg-slate-100 text-slate-700"}`}
                      >
                        #{tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
            <div className="mt-2 text-right">
              <button type="button" disabled={!dirty} onClick={resetAll} className="rounded-lg border border-[#0D2B55] bg-white px-3 py-1 text-[14px] font-medium text-[#0D2B55] disabled:opacity-100">
                초기화
              </button>
            </div>
          </form>
        </div>
      </section>
      <section id="experience-results" className="mx-auto box-border max-w-[1400px] scroll-mt-4 space-y-5 border-t border-slate-200 px-4 py-6 md:px-6 lg:px-12">
        {!member ? (
          <div role="status" className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center text-base leading-[1.65] text-slate-600">
            <p>가천대학교 Google 계정으로 로그인하면 경험정보를 볼 수 있어요.</p>
            <a href="#/login" className="mt-4 inline-flex min-h-11 items-center rounded-lg bg-[#0D2B55] px-4 text-[15px] font-medium text-white">로그인</a>
          </div>
        ) : (
        <>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-navy-900">경험정보 통합 게시판</h2>
            <p className="mt-1 text-sm text-slate-600">작성자 동의 및 관리자 검토를 마친 게시물입니다.</p>
          </div>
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
            {filterChips.length ? filterChips.join(" · ") : "검색어와 필터 없이 가천대학교 인증 구성원에게 공개된 게시글을 보여 줍니다."}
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
            {pageItems.map((p) => (
              <PostCard key={p.id} post={p} />
            ))}
          </div>
        )}
        </>
        )}
        {member && results.length > PAGE_SIZE ? (
          <nav aria-label="게시글 페이지" className="flex flex-wrap items-center justify-center gap-2">
            <button type="button" disabled={page <= 1} onClick={() => goPage(page - 1)} className="h-10 rounded-lg border border-[#0D2B55] bg-white px-3 text-[15px] font-medium text-[#0D2B55] disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400">
              이전
            </button>
            {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
              <button key={number} type="button" aria-current={number === page ? "page" : undefined} onClick={() => goPage(number)} className={number === page ? "h-10 min-w-10 rounded-lg bg-[#0D2B55] px-3 text-[15px] font-medium text-white" : "h-10 min-w-10 rounded-lg border border-slate-200 bg-white px-3 text-[15px] font-medium text-[#0D2B55]"}>
                {number}
              </button>
            ))}
            <button type="button" disabled={page >= pageCount} onClick={() => goPage(page + 1)} className="h-10 rounded-lg border border-[#0D2B55] bg-white px-3 text-[15px] font-medium text-[#0D2B55] disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400">
              다음
            </button>
          </nav>
        ) : null}
      </section>
    </>
  );
}
