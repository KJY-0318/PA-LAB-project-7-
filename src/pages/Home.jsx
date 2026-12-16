import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PostCard } from "../components/PostCard";
import { EXPERIENCE_TYPES, SORTS } from "../data/constants";
import { isPublicPost } from "../domain/post";
import { applyFilters, normalizeQuery, popularTags, resolveSort, selectedTags, sortPosts } from "../domain/search";
import { useApp } from "../store";
import { FeedbackLink } from "../components/FeedbackLink";

const SORT_IDS = SORTS.map((item) => item.id);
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

function filtersFromParams(params) {
  const tab = params.get("tab") === "학교생활경험" ? "학교생활경험" : "합격수기";
  const query = params.get("q") ?? "";
  const requestedField = params.get("field") || "";
  const requestedSubtype = params.get("subtype") || "";
  const careerField = tab === "합격수기" && CAREER_VALUES.has(requestedField) ? requestedField : "";
  const subtype = tab === "학교생활경험" && ACTIVITY_VALUES.has(requestedSubtype) ? requestedSubtype : "";
  const tags = selectedTags(params.getAll("tag"));
  return {
    query,
    scope: "all",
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
  if (filters.tab) next.set("tab", filters.tab);
  if (filters.tab === "합격수기" && filters.careerField) next.set("field", filters.careerField);
  if (filters.tab === "학교생활경험" && filters.subtype) next.set("subtype", filters.subtype);
  for (const tag of selectedTags(filters.tags)) next.append("tag", tag);
  if (sortChosen) next.set("sort", sort);
  return next;
}

export function HomePage() {
  const { store, likesOf, viewsOf } = useApp();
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
    const empty = { query: "", scope: "all", tab: "합격수기", careerField: "", subtype: "", tags: [] };
    setDraft(empty);
    setParams(new URLSearchParams(), { replace: true });
  }

  const publicPosts = useMemo(() => store.posts.filter(isPublicPost), [store.posts]);
  const tagPool = useMemo(() => popularTags(publicPosts).slice(0, 10), [publicPosts]);
  const results = useMemo(
    () => sortPosts(applyFilters(publicPosts, filters), filters.sort, likesOf, viewsOf, filters.query, filters.scope, filters.tags),
    [publicPosts, filters.query, filters.scope, filters.tab, filters.careerField, filters.subtype, tagKey, filters.sort, likesOf, viewsOf]
  );
  const draftDirty = Boolean(
    normalizeQuery(draft.query) ||
      draft.scope !== "all" ||
      draft.tab !== "합격수기" ||
      draft.careerField ||
      draft.subtype ||
      draft.tags.length
  );
  const dirty = draftDirty || filters.sort !== "latest" || filters.sortChosen;
  const filterChips = [
    filters.query.trim() ? `검색어: ${filters.query.trim()}` : null,
    filters.careerField ? `진로: ${CAREER_FILTERS.find((item) => item.value === filters.careerField)?.label || filters.careerField}` : null,
    filters.subtype ? `활동: ${ACTIVITY_FILTERS.find((item) => item.value === filters.subtype)?.label || filters.subtype}` : null,
    `글 종류: ${filters.tab}`,
    filters.tags.length ? `태그: ${filters.tags.map((tag) => `#${tag}`).join(" ")}` : null,
  ].filter(Boolean);

  return (
    <>
      <section className="home-hero relative overflow-hidden bg-[#14386e] text-white">
        {heroReady ? (
          <img
            src="/images/law-college-hero.png"
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-[center_30%] sm:object-[center_40%]"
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
          <form className="mt-5 rounded-[18px] border border-white/80 bg-white p-3.5 text-[#183153] shadow-sm sm:p-4" onSubmit={commitSearch}>
            <label className="sr-only" htmlFor="experience-search">
              경험정보 검색
            </label>
            <div className="flex h-12 min-w-0 items-stretch overflow-hidden rounded-xl border border-[#0D2B55]/30 bg-white focus-within:border-[#0D2B55]">
              <div className="relative min-w-0 flex-1">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-[#0D2B55]">
                  <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
                  <path d="M16 16.5 20 20.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <input
                  id="experience-search"
                  value={draft.query}
                  onChange={(e) => updateDraft({ query: e.target.value })}
                  className="h-full w-full border-0 bg-transparent pl-10 pr-3 text-base text-[#183153] outline-none placeholder:text-[#475569]"
                  placeholder="어떤 진로와 경험이 궁금하신가요?"
                />
              </div>
            </div>
            {tagPool.length ? (
              <div className="mt-4 border-t border-[#d5e2f2] pt-4">
                <p className="text-[13px] font-semibold text-[#0D2B55]">인기 태그</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {tagPool.map((tag) => {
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
            <div className="mt-3 grid grid-cols-[minmax(0,38fr)_minmax(0,62fr)] gap-2.5">
              <button
                type="button"
                disabled={!dirty}
                onClick={resetAll}
                className="h-[55px] rounded-xl border border-[#c5d2e0] bg-white text-[15px] text-[#183153] enabled:hover:bg-slate-50 disabled:border-[#e2e8f0] disabled:bg-[#f1f5f9] disabled:text-[#94a3b8]"
              >
                초기화
              </button>
              <button type="submit" className="h-[55px] rounded-xl bg-[#0D2B55] text-[15px] font-semibold text-white">
                검색하기
              </button>
            </div>
          </form>
        </div>
      </section>
      <section className="mx-auto box-border max-w-[1400px] px-4 py-6 md:px-6 lg:px-12">
        <h2 className="text-xl font-semibold text-navy-900">둘러보기</h2>
        <div className="mt-3 flex gap-2" role="tablist" aria-label="둘러보기">
          {EXPERIENCE_TYPES.map((type) => {
            const selected = draft.tab === type;
            return (
              <button
                key={type}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => applyNow({ tab: type })}
                className={`h-9 rounded-lg px-4 text-[15px] ${selected ? "bg-[#0D2B55] text-white" : "bg-[#eef4fc] text-[#0D2B55]"}`}
              >
                {type}
              </button>
            );
          })}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(draft.tab === "학교생활경험" ? ACTIVITY_FILTERS : CAREER_FILTERS).map((item) => {
            const selected = draft.tab === "학교생활경험" ? draft.subtype === item.value : draft.careerField === item.value;
            return (
              <button
                key={item.label}
                type="button"
                aria-pressed={selected}
                onClick={() => applyNow(draft.tab === "학교생활경험" ? { subtype: item.value } : { careerField: item.value })}
                className={`flex items-center justify-between rounded-xl border bg-white px-4 py-3 text-left text-[15px] text-[#183153] transition hover:border-[#0D2B55] hover:bg-[#f4f8fd] ${selected ? "border-[#0D2B55] bg-[#eef4fc] font-semibold text-[#0D2B55]" : "border-slate-200"}`}
              >
                <span>{item.label}</span>
                <span aria-hidden="true" className="text-lg text-[#0D2B55]">›</span>
              </button>
            );
          })}
        </div>
      </section>
      <section id="experience-results" className="mx-auto box-border max-w-[1400px] scroll-mt-4 space-y-5 border-t border-slate-200 px-4 py-6 md:px-6 lg:px-12">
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
            {results.map((p) => (
              <PostCard key={p.id} post={p} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
