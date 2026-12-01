// The shell's page: the design system's styles, then the root. The web build and the Mac app load the same file.
// On `/quick-ask` in the Mac app, mounts the compact floating Quick-Ask panel instead of the full window.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../design/tokens.css";
import "../design/look.css";
import "../kit/kit.css";
import "../kit/blocks.css";
import "./shell.css";
import { QuickAsk } from "../features/mac/quick-ask.tsx";
import { App } from "./app.tsx";
import { restartStreams } from "./live.ts";
import { native } from "./native.ts";

// The Mac app draws its own title bar and syncs fullscreen, swipe navigation, and wake-from-sleep events.
if (native) {
  document.documentElement.dataset.desktop = "mac";
  native.onFullscreen((full) => {
    if (full) {
      document.documentElement.dataset.fullscreen = "true";
    } else {
      delete document.documentElement.dataset.fullscreen;
    }
  });
  native.onNav((dir) => {
    globalThis.history[dir === "back" ? "back" : "forward"]();
  });
  native.onResume(() => {
    restartStreams();
  });
}

const isQuickAsk =
  native !== undefined && globalThis.location.pathname === "/quick-ask";

const root = document.querySelector("#root");

if (root) {
  createRoot(root).render(
    <StrictMode>{isQuickAsk ? <QuickAsk /> : <App />}</StrictMode>
  );
}
