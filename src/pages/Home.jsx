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
      <section className="bg-navy-900 text-white">
        <div className="mx-auto max-w-6xl px-4 py-10">
          <p className="text-[13px] tracking-wide text-white">가천대학교 행정학과 · P-실무프로젝트 7조</p>
          <h1 className="mt-2 text-[2rem] font-bold leading-snug text-white sm:text-[2.125rem]" style={{ color: "#FFFFFF" }}>
            선후배의 경험정보를 한곳에서 찾아보세요
          </h1>
          <p className="mt-3 max-w-2xl text-[17px] leading-[1.65] text-white" style={{ color: "#FFFFFF" }}>
            선배들은 어떻게 진로를 준비했을까요? 다양한 합격수기와 대학생활 이야기를 만나보세요.
          </p>
        </div>
      </section>
      <section className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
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
            <input
              id="experience-search"
              value={qDraft}
              onChange={(e) => setQDraft(e.target.value)}
              className="h-11 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 text-base outline-none focus:border-accent-500"
              placeholder="관심 있는 키워드를 입력해 보세요"
            />
            <button type="submit" className="h-11 shrink-0 rounded-md bg-navy-900 px-4 text-base text-white">
              검색
            </button>
          </form>
          <p className="mt-3 text-[13px] leading-[1.6] text-slate-600 sm:text-sm">관심 있는 키워드를 입력하거나 검색 조건을 선택해 보세요.</p>
        </div>
        <div className="flex flex-wrap gap-2">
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
        <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-3">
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
              className="h-11 w-full rounded-md border border-slate-300 text-[15px] disabled:opacity-40"
            >
              검색어·필터 초기화
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {filters.tag && !TAG_PRESETS.includes(filters.tag) ? (
            <button
              type="button"
              onClick={() => patch({ tag: "" })}
              className="rounded-full bg-accent-500 px-3 py-1.5 text-[13px] text-white"
            >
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
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {results.map((p) => (
              <PostCard key={p.id} post={p} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
