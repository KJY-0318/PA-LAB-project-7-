import { NavLink, Outlet, Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { useApp } from "../store";

const navClass = ({ isActive }) =>
  `inline-flex items-center whitespace-nowrap rounded-md border border-[#d5e2f2] px-2 py-1.5 text-[13px] font-semibold leading-none text-[#0D2B55] transition sm:px-3 sm:py-2 sm:text-[15px] sm:leading-snug ${
    isActive ? "border-[#0D2B55] bg-[#559CFF]/15" : "hover:bg-slate-50"
  }`;

const adminNavClass = ({ isActive }) =>
  `inline-flex items-center whitespace-nowrap rounded-full bg-[#0D2B55] px-2.5 py-1.5 text-[13px] font-semibold leading-none text-white transition sm:px-3 sm:py-2 sm:text-[15px] sm:leading-snug ${
    isActive ? "ring-2 ring-[#559CFF] ring-offset-2" : "hover:bg-[#16386e]"
  }`;

const actionClass =
  "inline-flex items-center whitespace-nowrap rounded-md border border-[#d5e2f2] px-2 py-1.5 text-[13px] font-semibold leading-none text-[#0D2B55] hover:bg-slate-50 sm:px-3 sm:py-2 sm:text-[15px] sm:leading-snug";

function LineIcon({ children }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="mr-1 h-4 w-4 shrink-0 sm:mr-1.5">
      {children}
    </svg>
  );
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" };

function NavLabel({ icon, children }) {
  return (
    <span className="inline-flex items-center">
      <LineIcon>{icon}</LineIcon>
      {children}
    </span>
  );
}

const icons = {
  write: <path {...stroke} d="M4 20h4l10-10-4-4L4 16v4zM13 7l4 4" />,
  bookmark: <path {...stroke} d="M7 4h10a1 1 0 0 1 1 1v15l-6-3.5L6 20V5a1 1 0 0 1 1-1z" />,
  admin: <path {...stroke} d="M6 4.5h12v15H6zM9 9h6M9 13h6M9 17h4" />,
  person: (
    <>
      <circle {...stroke} cx="12" cy="8" r="3" />
      <path {...stroke} d="M6 19.5c1.2-2.6 3.3-4 6-4s4.8 1.4 6 4" />
    </>
  ),
  logout: <path {...stroke} d="M10 7V5h9v14h-9v-2M13 12H4m0 0 3-3M4 12l3 3" />,
  login: <path {...stroke} d="M14 7V5H5v14h9v-2M11 12h9m0 0-3-3m3 3-3 3" />,
};

export function Layout() {
  const { isAdmin, session, signOut, store, authReady } = useApp();
  const canUse = Boolean(session?.isCampusMember);
  const navigate = useNavigate();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto box-border flex max-w-[1400px] items-center justify-between gap-2 px-3 py-2 sm:min-h-[90px] sm:gap-3 sm:px-4 md:px-6 lg:px-12">
          <Link to="/" className="flex shrink-0 items-center" aria-label="잇고 메인페이지">
            <img src="/itgo-logo.png" alt="잇고 ITGO" className="h-auto w-[80px] sm:w-[96px] md:w-[116px]" />
          </Link>
          <nav className="flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-x-0.5 sm:gap-y-1">
            {canUse ? (
              <>
                <NavLink to="/register" className={navClass}>
                  <NavLabel icon={icons.write}>경험정보 등록하기</NavLabel>
                </NavLink>
                <NavLink to="/saved" className={navClass}>
                  <NavLabel icon={icons.bookmark}>북마크</NavLabel>
                </NavLink>
              </>
            ) : null}
            {!authReady ? (
              <span className="px-3 py-2 text-[15px] font-semibold text-[#0D2B55]">확인 중</span>
            ) : isAdmin ? (
              <>
                <NavLink to="/mypage" className={navClass}>
                  <NavLabel icon={icons.person}>마이페이지</NavLabel>
                </NavLink>
                <NavLink to="/admin" className={adminNavClass}>
                  <NavLabel icon={icons.admin}>관리자 페이지</NavLabel>
                </NavLink>
                <button
                  type="button"
                  className={actionClass}
                  onClick={async () => {
                    await signOut();
                    navigate("/");
                  }}
                >
                  <NavLabel icon={icons.logout}>로그아웃</NavLabel>
                </button>
              </>
            ) : session?.userId && canUse ? (
              <>
                <NavLink to="/mypage" className={navClass}>
                  <NavLabel icon={icons.person}>마이페이지</NavLabel>
                </NavLink>
                <button
                  type="button"
                  className={actionClass}
                  onClick={async () => {
                    await signOut();
                    navigate("/");
                  }}
                >
                  <NavLabel icon={icons.logout}>로그아웃</NavLabel>
                </button>
              </>
            ) : (
              <NavLink to="/login" className={navClass}>
                <NavLabel icon={icons.login}>로그인</NavLabel>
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
      <footer className="mt-auto border-t border-slate-200 bg-[#f6f7f9]">
        <div className="mx-auto box-border max-w-[1400px] px-4 py-5 md:px-6 lg:px-12">
          <p className="text-[11px] leading-5 text-slate-500">잇고(ITGO) · 가천대학교 행정학과 경험정보 통합 플랫폼 · P-실무프로젝트 7조</p>
          <p className="mt-1 max-w-5xl text-[11px] leading-5 text-slate-500">
            본 사이트는 수업 과제로 제작된 가천대학교 구성원 전용 서비스입니다. 가천대학교 공식 홈페이지나 공식 운영 서비스가 아닙니다. 관리자 승인 후 학내 구성원에게 공개된 글만 인증 사용자에게 보이며, 북마크는 이 브라우저에만 저장됩니다.
          </p>
          <div className="mt-3 flex flex-col gap-2 border-t border-slate-200 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] tracking-wide text-slate-400">
              © {new Date().getFullYear()} 가천대학교 행정학과 P-실무프로젝트 7조 · 개발 김제윤
              {" · "}
              <Link to="/privacy" className="underline">개인정보 처리방침</Link>
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {["학내 전용", "관리자 승인", "구성원 인증"].map((label) => (
                <li key={label} className="rounded-sm border border-slate-300 px-1.5 py-0.5 text-[10px] font-medium tracking-tight text-slate-500">
                  {label}
                </li>
              ))}
            </ul>
          </div>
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
