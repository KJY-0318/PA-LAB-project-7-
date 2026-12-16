import { NavLink, Outlet, Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { useApp } from "../store";

const navClass = ({ isActive }) =>
  `rounded-md px-2.5 py-2 text-[14px] font-semibold leading-snug text-[#0D2B55] transition sm:px-3 sm:text-[15px] ${
    isActive ? "bg-[#559CFF]/15" : "hover:bg-slate-100"
  }`;

const adminNavClass = ({ isActive }) =>
  `rounded-full bg-[#0D2B55] px-3 py-2 text-[14px] font-semibold leading-snug text-white transition sm:text-[15px] ${
    isActive ? "ring-2 ring-[#559CFF] ring-offset-2" : "hover:bg-[#16386e]"
  }`;

function NavLabel({ emoji, children }) {
  return (
    <>
      <span aria-hidden="true">{emoji} </span>
      {children}
    </>
  );
}

export function Layout() {
  const { isAdmin, session, signOut, store, authReady } = useApp();
  const canUse = Boolean(session?.isCampusMember);
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto box-border flex min-h-[90px] max-w-[1400px] items-center justify-between gap-3 px-4 py-2 md:px-6 lg:px-12">
          <Link to="/" className="flex shrink-0 items-center" aria-label="잇고 메인페이지">
            <img src="/itgo-logo.png" alt="잇고 ITGO" className="h-auto w-[96px] md:w-[116px]" />
          </Link>
          <nav className="flex min-w-0 flex-wrap items-center justify-end gap-x-0.5 gap-y-1">
            {canUse ? (
              <>
                <NavLink to="/register" className={navClass}>
                  <NavLabel emoji="📝">경험정보 등록하기</NavLabel>
                </NavLink>
                <NavLink to="/saved" className={navClass}>
                  <NavLabel emoji="🔖">북마크</NavLabel>
                </NavLink>
              </>
            ) : null}
            {!authReady ? (
              <span className="px-3 py-2 text-[15px] font-semibold text-[#0D2B55]">확인 중</span>
            ) : isAdmin ? (
              <>
                <NavLink to="/admin" className={adminNavClass}>
                  <NavLabel emoji="📋">관리자 페이지</NavLabel>
                </NavLink>
                <NavLink to="/mypage" className={navClass}>
                  <NavLabel emoji="👤">마이페이지</NavLabel>
                </NavLink>
                <button
                  type="button"
                  className="rounded-md px-2.5 py-2 text-[14px] font-semibold text-[#0D2B55] hover:bg-slate-100 sm:px-3 sm:text-[15px]"
                  onClick={async () => {
                    await signOut();
                    navigate("/");
                  }}
                >
                  <NavLabel emoji="🚪">로그아웃</NavLabel>
                </button>
              </>
            ) : session?.userId && canUse ? (
              <>
                <NavLink to="/mypage" className={navClass}>
                  <NavLabel emoji="👤">마이페이지</NavLabel>
                </NavLink>
                <button
                  type="button"
                  className="rounded-md px-2.5 py-2 text-[14px] font-semibold text-[#0D2B55] hover:bg-slate-100 sm:px-3 sm:text-[15px]"
                  onClick={async () => {
                    await signOut();
                    navigate("/");
                  }}
                >
                  <NavLabel emoji="🚪">로그아웃</NavLabel>
                </button>
              </>
            ) : (
              <NavLink to="/login" className={navClass}>
                <NavLabel emoji="🔑">로그인</NavLabel>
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
        <div className="mx-auto box-border max-w-[1400px] px-4 py-8 text-[15px] leading-[1.65] text-slate-600 md:px-6 lg:px-12">
          <p className="font-medium text-navy-900">가천대학교 행정학과 P-실무프로젝트 7조 프로토타입</p>
          <p className="mt-2 leading-[1.65]">
            본 사이트는 수업 과제로 제작된 가천대학교 구성원 전용 경험정보 플랫폼입니다. 가천대학교 공식 홈페이지나 공식 운영
            서비스가 아닙니다. 관리자 승인 후 학내 구성원에게 공개된 글만 인증 사용자에게 보이며, 북마크는 이 브라우저에만 저장됩니다.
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
