import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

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
