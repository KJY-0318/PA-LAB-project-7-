import { NavLink, Outlet, Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { useApp } from "../store";

const navClass = ({ isActive }) =>
  `rounded-md px-3 py-2 text-[15px] font-medium leading-snug transition sm:text-base ${
    isActive ? "bg-white/15 text-white" : "text-slate-100 hover:bg-white/10 hover:text-white"
  }`;

export function Layout() {
  const { isAdmin, isGuest, session, signOut, store, authReady } = useApp();
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-navy-950 text-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[13px] tracking-wide text-white">가천대학교 행정학과</p>
            <Link to="/" className="mt-0.5 block text-lg font-semibold leading-snug text-white">
              행정학과 경험정보 통합 플랫폼
            </Link>
          </div>
          <nav className="flex flex-wrap items-center gap-1">
            <NavLink to="/" end className={navClass}>
              메인페이지
            </NavLink>
            <NavLink to="/register" className={navClass}>
              경험정보 등록하기
            </NavLink>
            <NavLink to="/status" className={navClass}>
              제출 조회
            </NavLink>
            <NavLink to="/saved" className={navClass}>
              저장한 글
            </NavLink>
            {!authReady ? (
              <span className="px-3 py-2 text-[15px] text-slate-200">확인 중</span>
            ) : isAdmin ? (
              <>
                <NavLink to="/admin" className={navClass}>
                  관리자 페이지
                </NavLink>
                <NavLink to="/mypage" className={navClass}>
                  마이페이지
                </NavLink>
                <span className="px-2 text-[13px] text-slate-200">관리자</span>
                <button
                  type="button"
                  className="rounded-md px-3 py-2 text-[15px] text-slate-100 hover:bg-white/10 sm:text-base"
                  onClick={async () => {
                    await signOut();
                    navigate("/");
                  }}
                >
                  로그아웃
                </button>
              </>
            ) : session?.userId ? (
              <>
                {isGuest ? <span className="px-2 text-[13px] text-slate-200">게스트</span> : null}
                <NavLink to="/mypage" className={navClass}>
                  마이페이지
                </NavLink>
                <button
                  type="button"
                  className="rounded-md px-3 py-2 text-[15px] text-slate-100 hover:bg-white/10 sm:text-base"
                  onClick={async () => {
                    await signOut();
                    navigate("/");
                  }}
                >
                  로그아웃
                </button>
              </>
            ) : (
              <NavLink to="/login" className={navClass}>
                로그인
              </NavLink>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1">
        {store?.dbError ? (
          <div className="border-b border-red-200 bg-red-50 px-4 py-3 text-center text-sm text-red-900">{store.dbError}</div>
        ) : null}
        {session?.profileWarning ? (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm text-amber-950">{session.profileWarning}</div>
        ) : null}
        <Outlet />
      </main>
      <footer className="mt-auto border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-8 text-[15px] leading-[1.65] text-slate-600">
          <p className="font-medium text-navy-900">가천대학교 행정학과 P-실무프로젝트 7조 프로토타입</p>
          <p className="mt-2 leading-[1.65]">
            본 사이트는 수업 과제로 제작된 경험정보 통합 플랫폼입니다. 가천대학교 공식 홈페이지가 아닙니다. 공개 승인 글은
            데이터베이스에서 불러오며, 좋아요와 북마크는 이 브라우저에만 저장됩니다.
          </p>
        </div>
      </footer>
    </div>
  );
}

export function AdminGuard({ children }) {
  const { isAdmin, authReady, session, verifyAdmin } = useApp();
  const location = useLocation();
  const [checked, setChecked] = useState(false);
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!authReady) return undefined;
    setChecked(false);
    verifyAdmin().then((ok) => {
      if (!cancelled) {
        setAllowed(ok);
        setChecked(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, location.pathname, verifyAdmin]);

  if (!authReady || !checked) {
    return (
      <section className="mx-auto max-w-lg px-4 py-16 text-center text-base text-slate-600">
        권한을 확인하는 중입니다.
      </section>
    );
  }
  if (!allowed || !isAdmin) {
    if (session?.profileWarning) {
      return (
        <section className="mx-auto max-w-lg px-4 py-16 text-center">
          <h1 className="text-2xl font-bold text-navy-950">관리자 페이지</h1>
          <p className="mt-3 text-base leading-[1.65] text-slate-600">{session.profileWarning}</p>
        </section>
      );
    }
    if (session?.userId) {
      return (
        <section className="mx-auto max-w-lg px-4 py-16 text-center">
          <h1 className="text-2xl font-bold text-navy-950">관리자 페이지</h1>
          <p className="mt-3 text-base leading-[1.65] text-slate-600">관리자 권한이 없습니다. 권한은 데이터베이스에 지정된 관리자만 사용할 수 있습니다.</p>
          <Link to="/" className="mt-6 inline-block rounded-lg border border-slate-300 px-4 py-2.5 text-[15px] text-navy-900">
            메인페이지로 돌아가기
          </Link>
        </section>
      );
    }
    return <Navigate to="/login" replace state={{ openPassword: true, from: `${location.pathname}${location.search}` }} />;
  }
  return children;
}
