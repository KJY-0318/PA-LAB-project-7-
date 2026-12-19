import { LoginConsentGate } from "./components/LoginPrivacyNotice";
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { AdminGuard, Layout } from "./components/Layout";
import { AdminPage } from "./pages/Admin";
import { AdminPostPage } from "./pages/AdminPost";
import { AdminTeamPage } from "./pages/AdminTeam";
import { MyPostPage } from "./pages/MyPost";
import { DashboardPage } from "./pages/Dashboard";
import { HomePage } from "./pages/Home";
import { InviteAcceptPage } from "./pages/InviteAccept";
import { LoginPage } from "./pages/Login";
import { acceptStoredInvite, peekInviteToken } from "./lib/adminTeam";
import { consumeAuthCallbackPending, consumeReturnPath } from "./lib/authRepo";
import { useApp } from "./store";
import { MyPage } from "./pages/MyPage";
import { SavedPage } from "./pages/Saved";
import { PostDetailPage } from "./pages/PostDetail";
import { StatusPage } from "./pages/Status";
import { SubmitDonePage } from "./pages/SubmitDone";
import { WritePage } from "./pages/Write";
import { PrivacyPage } from "./pages/Privacy";
import { StoreProvider } from "./store";

const EditorLabPage = import.meta.env.DEV ? lazy(() => import("./pages/EditorLab.jsx")) : null;

function InviteResume() {
  const { authReady, session } = useApp();
  const navigate = useNavigate();

  useEffect(() => {
    if (!authReady || !session?.userId || !peekInviteToken()) return undefined;
    let cancelled = false;
    acceptStoredInvite(peekInviteToken())
      .then((next) => {
        if (!cancelled && next?.role === "admin") navigate("/admin", { replace: true });
      })
      .catch((err) => {
        if (!cancelled) navigate("/invite", { replace: true, state: { inviteCode: err?.code || "missing" } });
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, session?.userId, navigate]);

  return null;
}

function PostLoginRedirect() {
  const { authReady, session } = useApp();
  const navigate = useNavigate();

  useEffect(() => {
    if (!authReady) return;
    if (peekInviteToken()) return;
    if (!consumeAuthCallbackPending()) return;
    const back = consumeReturnPath();
    if (session?.isCampusMember && back) {
      navigate(back, { replace: true });
      return;
    }
    if (session?.isCampusMember) navigate("/", { replace: true });
  }, [authReady, session, navigate]);

  return null;
}

const PUBLIC_POST = /^\/posts\/([^/]+)$/;

function scrollWindow(y) {
  window.scrollTo(0, y);
  document.documentElement.scrollTop = y;
  document.body.scrollTop = y;
}

function ScrollManager() {
  const location = useLocation();
  const positions = useRef(new Map());
  const prevPath = useRef("");

  useEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
  }, []);

  useLayoutEffect(() => {
    const path = location.pathname;
    const prev = prevPath.current;
    const postId = PUBLIC_POST.exec(path)?.[1];
    const prevPostId = PUBLIC_POST.exec(prev)?.[1];

    const toComments = new URLSearchParams(location.search).get("view") === "comments";
    if (postId) {
      if (postId !== prevPostId && !toComments) scrollWindow(0);
    } else if (prevPostId) {
      const saved = positions.current.get(path + location.search);
      if (typeof saved === "number") scrollWindow(saved);
    }

    return () => {
      if (!PUBLIC_POST.test(location.pathname)) {
        positions.current.set(location.pathname + location.search, window.scrollY || document.documentElement.scrollTop || 0);
      }
      prevPath.current = location.pathname;
    };
  }, [location.pathname, location.search, location.state]);

  return null;
}

export default function App() {
  return (
    <StoreProvider>
      <HashRouter>
        <LoginConsentGate>
        <ScrollManager />
        <InviteResume />
        <PostLoginRedirect />
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/posts/:id" element={<PostDetailPage />} />
            <Route path="/register" element={<WritePage />} />
            {EditorLabPage ? (
              <Route path="/dev/editor" element={<Suspense fallback={null}><EditorLabPage /></Suspense>} />
            ) : null}
            <Route path="/submit/:id" element={<SubmitDonePage />} />
            <Route path="/status" element={<StatusPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/invite" element={<InviteAcceptPage />} />
            <Route path="/login/admin" element={<Navigate to="/login" replace state={{ openPassword: true, from: "/admin" }} />} />
            <Route path="/saved" element={<SavedPage />} />
            <Route path="/mypage" element={<MyPage />} />
            <Route path="/mypage/posts/:id/edit" element={<WritePage />} />
            <Route path="/mypage/posts/:id" element={<MyPostPage />} />
            <Route
              path="/admin"
              element={
                <AdminGuard>
                  <AdminPage />
                </AdminGuard>
              }
            />
            <Route
              path="/admin/posts/:id"
              element={
                <AdminGuard>
                  <AdminPostPage />
                </AdminGuard>
              }
            />
            <Route
              path="/admin/team"
              element={
                <AdminGuard>
                  <AdminTeamPage />
                </AdminGuard>
              }
            />
            <Route
              path="/admin/dashboard"
              element={
                <AdminGuard>
                  <DashboardPage />
                </AdminGuard>
              }
            />
            <Route
              path="/admin/*"
              element={
                <AdminGuard>
                  <Navigate to="/admin" replace />
                </AdminGuard>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
        </LoginConsentGate>
      </HashRouter>
    </StoreProvider>
  );
}
