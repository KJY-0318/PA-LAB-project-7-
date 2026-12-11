import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AdminGuard, Layout } from "./components/Layout";
import { AdminPage } from "./pages/Admin";
import { AdminPostPage } from "./pages/AdminPost";
import { DashboardPage } from "./pages/Dashboard";
import { HomePage } from "./pages/Home";
import { AdminLoginPage } from "./pages/AdminLogin";
import { LoginPage } from "./pages/Login";
import { MyPage } from "./pages/MyPage";
import { SavedPage } from "./pages/Saved";
import { PostDetailPage } from "./pages/PostDetail";
import { StatusPage } from "./pages/Status";
import { SubmitDonePage } from "./pages/SubmitDone";
import { WritePage } from "./pages/Write";
import { StoreProvider } from "./store";

export default function App() {
  return (
    <StoreProvider>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/posts/:id" element={<PostDetailPage />} />
            <Route path="/register" element={<WritePage />} />
            <Route path="/submit/:id" element={<SubmitDonePage />} />
            <Route path="/status" element={<StatusPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/login/admin" element={<AdminLoginPage />} />
            <Route path="/saved" element={<SavedPage />} />
            <Route path="/mypage" element={<MyPage />} />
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
