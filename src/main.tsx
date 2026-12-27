import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import App from "./App";

// Polyfill native <input type="checkbox" switch> only when unsupported (e.g. WebView2/Chromium).
if (!("switch" in HTMLInputElement.prototype)) {
  void import("input-switch-polyfill");
}

// Keep WebKit range progress fill in sync when accent-color is unsupported.
if (!CSS.supports("accent-color", "auto")) {
  document.addEventListener("input", (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.type === "range") {
      const min = Number(target.min || 0);
      const max = Number(target.max || 100);
      const val = Number(target.value || 0);
      const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
      target.style.setProperty("--progress", `${pct}%`);
    }
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
