import { Link, useLocation } from "react-router-dom";

export function SubmitDonePage() {
  const location = useLocation();
  return (
    <section className="mx-auto max-w-lg px-4 py-16 text-center">
      <h1 className="text-2xl font-bold text-navy-950">등록이 완료되었습니다</h1>
      <p className="mt-3 text-base leading-[1.65] text-slate-600">
        {location.state?.title ? `「${location.state.title}」은 ` : "게시글은 "}검토대기 상태입니다. 진행 상황은 마이페이지에서 확인하세요.
      </p>
      <Link to="/mypage" className="mt-6 inline-block rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] text-white">
        마이페이지로 이동
      </Link>
    </section>
  );
}
