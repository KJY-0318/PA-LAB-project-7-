import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { prepareAuthCallback } from "./lib/authRepo";
import "./index.css";

function redirectPlainPathToHash() {
  const adminPath = window.location.pathname;
  if (adminPath === "/admin" || adminPath.startsWith("/admin/")) {
    const rest = adminPath === "/admin" ? "" : adminPath.slice("/admin".length);
    window.location.replace(`${window.location.origin}/#/admin${rest}${window.location.search}`);
    return true;
  }
  if (adminPath === "/login" || adminPath.startsWith("/login/")) {
    window.location.replace(`${window.location.origin}/#${adminPath}${window.location.search}`);
    return true;
  }
  return false;
}

function renderApp() {
  const root = document.getElementById("root");
  if (!root) {
    document.body.textContent = "화면을 그릴 영역을 찾지 못했습니다.";
    return;
  }
  try {
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>
    );
  } catch (err) {
    root.textContent = `화면을 열지 못했습니다. ${err?.message ?? err}`;
  }
}

prepareAuthCallback()
  .catch(() => {
    /* 콜백 처리 실패는 로그인 화면의 안내로 남긴다. */
  })
  .finally(() => {
    if (!redirectPlainPathToHash()) renderApp();
  });
