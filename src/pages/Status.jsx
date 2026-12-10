import { useState } from "react";
import { Link } from "react-router-dom";
import { isPublicPost } from "../domain/post";
import { sha256Hex } from "../lib/crypto";
import { formatDate } from "../lib/format";
import { useApp } from "../store";

export function StatusPage() {
  const { store } = useApp();
  const [code, setCode] = useState("");
  const [token, setToken] = useState("");
  const [row, setRow] = useState(null);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);

  async function search(e) {
    e.preventDefault();
    setSearched(true);
    setRow(null);
    setError("");
    const c = code.trim();
    const t = token.trim();
    if (!c || !t) {
      setError("접수번호와 확인 토큰을 모두 입력해 주세요.");
      return;
    }
    const hash = await sha256Hex(t);
    const found = store.posts.find((p) => p.submitterCode === c && p.lookupTokenHash && p.lookupTokenHash === hash);
    if (!found) {
      setError("일치하는 제출 내역이 없습니다. 접수번호만으로는 조회할 수 없습니다.");
      return;
    }
    setRow(found);
  }

  return (
    <section className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold text-navy-950">제출 조회</h1>
      <p className="mt-2 text-base leading-[1.65] text-slate-600">
        접수번호와 제출 시 받은 확인 토큰이 모두 있어야 검토 상태를 확인할 수 있습니다. 접수번호만으로는 비공개 글에 접근할 수 없습니다.
      </p>
      <form className="mt-4 space-y-3" onSubmit={search}>
        <input className="h-11 w-full rounded-md border border-slate-300 px-3 text-base" value={code} onChange={(e) => setCode(e.target.value)} placeholder="접수번호 (예: GC-P-...)" />
        <input className="h-11 w-full rounded-md border border-slate-300 px-3 text-base" value={token} onChange={(e) => setToken(e.target.value)} placeholder="확인 토큰" />
        <button className="rounded-md bg-navy-900 px-4 py-2.5 text-[15px] text-white">조회</button>
      </form>
      {error && <p className="mt-4 text-base text-red-800">{error}</p>}
      {searched && !error && !row && <p className="mt-4 text-base text-slate-600">조회 결과가 없습니다.</p>}
      {row && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 text-base leading-[1.65]">
          <p className="text-lg font-semibold text-navy-900">{row.title}</p>
          <p className="mt-2 text-sm text-slate-600">
            {row.reviewStatus} · {row.submitterCode} · {formatDate(row.createdAt)}
          </p>
          {row.reviewReason && <p className="mt-2 text-slate-700">사유: {row.reviewReason}</p>}
          {isPublicPost(row) ? (
            <Link to={`/posts/${row.id}`} className="mt-2 inline-block text-[15px] text-accent-600">
              공개 글 보기
            </Link>
          ) : (
            <p className="mt-2 text-sm text-slate-600">아직 공개되지 않아 상세 본문은 열 수 없습니다.</p>
          )}
        </div>
      )}
    </section>
  );
}
