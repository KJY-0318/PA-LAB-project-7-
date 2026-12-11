import { Link } from "react-router-dom";
import { useApp } from "../store";

export function StatusPage() {
  const { session } = useApp();
  return (
    <section className="mx-auto max-w-lg px-4 py-16 text-center">
      <h1 className="text-2xl font-bold text-navy-950">제출 조회는 마이페이지로 옮겼습니다</h1>
      <p className="mt-3 text-base leading-[1.65] text-slate-600">
        접수번호로 비로그인 조회하는 기능은 더 이상 안내하지 않습니다. 본인이 등록한 글의 검토 상태는 마이페이지에서 확인할 수 있습니다.
      </p>
      <Link to={session?.userId ? "/mypage" : "/login"} state={{ from: "/mypage" }} className="mt-6 inline-block rounded-lg bg-navy-900 px-4 py-2.5 text-[15px] text-white">
        {session?.userId ? "마이페이지로 이동" : "로그인하고 마이페이지 보기"}
      </Link>
    </section>
  );
}
