import { Link, useLocation, useParams } from "react-router-dom";
import { useApp } from "../store";

export function SubmitDonePage() {
  const { id } = useParams();
  const location = useLocation();
  const post = useApp().store.posts.find((p) => p.id === id);
  const lookupToken = location.state?.lookupToken;
  const submitterCode = location.state?.submitterCode || post?.submitterCode;

  if (!post) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p>제출 정보를 찾을 수 없습니다.</p>
        <Link to="/register" className="text-accent-600">
          등록 페이지로
        </Link>
      </section>
    );
  }
  return (
    <section className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-2xl font-bold text-navy-950">제출이 완료되었습니다.</h1>
      <p className="mt-3 text-base leading-[1.65] text-slate-600">게시글은 검토대기 상태입니다. 공개동의와 관리자 승인이 모두 있어야 메인페이지에 표시됩니다.</p>
      <div className="mt-6 space-y-2 rounded-xl border border-slate-200 bg-white p-5 text-base leading-[1.65]">
        <p>접수번호: {submitterCode}</p>
        {lookupToken ? (
          <p>
            확인 토큰: <code className="break-all rounded bg-slate-100 px-1">{lookupToken}</code>
          </p>
        ) : (
          <p className="text-sm text-slate-600">확인 토큰은 제출 직후 한 번만 표시됩니다. 이 페이지를 새로고침하면 다시 볼 수 없습니다.</p>
        )}
        <p className="mt-1">제목: {post.title}</p>
        <p className="text-sm text-slate-600">접수번호와 확인 토큰을 함께 보관하세요. 접수번호만으로는 제출 내역을 조회할 수 없습니다.</p>
      </div>
      <Link to="/status" className="mt-6 inline-block text-accent-600">
        제출 조회
      </Link>
    </section>
  );
}
