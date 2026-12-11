import { HashRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { useEffect } from "react";
import { AdminGuard, Layout } from "./components/Layout";
import { AdminPage } from "./pages/Admin";
import { AdminPostPage } from "./pages/AdminPost";
import { AdminTeamPage } from "./pages/AdminTeam";
import { AdminRevisionPage } from "./pages/AdminRevision";
import { MyPostPage } from "./pages/MyPost";
import { DashboardPage } from "./pages/Dashboard";
import { HomePage } from "./pages/Home";
import { InviteAcceptPage } from "./pages/InviteAccept";
import { LoginPage } from "./pages/Login";
import { acceptStoredInvite, peekInviteToken } from "./lib/adminTeam";
import { consumeAuthCallbackPending } from "./lib/authRepo";
import { useApp } from "./store";
import { MyPage } from "./pages/MyPage";
import { SavedPage } from "./pages/Saved";
import { PostDetailPage } from "./pages/PostDetail";
import { StatusPage } from "./pages/Status";
import { SubmitDonePage } from "./pages/SubmitDone";
import { WritePage } from "./pages/Write";
import { StoreProvider } from "./store";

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
    if (session?.role === "admin") navigate("/admin", { replace: true });
  }, [authReady, session, navigate]);

  return null;
}

export default function App() {
  return (
    <StoreProvider>
      <HashRouter>
        <InviteResume />
        <PostLoginRedirect />
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/posts/:id" element={<PostDetailPage />} />
            <Route path="/register" element={<WritePage />} />
            <Route path="/submit/:id" element={<SubmitDonePage />} />
            <Route path="/status" element={<StatusPage />} />
            <Route path="/login" element={<LoginPage />} />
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
              path="/admin/revisions/:id"
              element={
                <AdminGuard>
                  <AdminRevisionPage />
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
      </HashRouter>
    </StoreProvider>
  );
}
