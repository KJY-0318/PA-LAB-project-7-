import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

const adminPath = window.location.pathname;
if (adminPath === "/admin" || adminPath.startsWith("/admin/")) {
  const rest = adminPath === "/admin" ? "" : adminPath.slice("/admin".length);
  window.location.replace(`${window.location.origin}/#/admin${rest}${window.location.search}`);
} else if (adminPath === "/login" || adminPath.startsWith("/login/")) {
  window.location.replace(`${window.location.origin}/#${adminPath}${window.location.search}`);
}

const root = document.getElementById("root");
if (!root) {
  document.body.textContent = "화면을 그릴 영역을 찾지 못했습니다.";
} else {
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
