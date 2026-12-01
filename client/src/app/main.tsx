// The shell's page: the design system's styles, then the root. The web build and the Mac app load the same file.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../design/tokens.css";
import "../design/look.css";
import "../kit/kit.css";
import "../kit/blocks.css";
import "./shell.css";
import { App } from "./app.tsx";
import { native } from "./native.ts";

// The Mac app draws its own title bar: the shell's bars move the window there (shell.css).
if (native) {
  document.documentElement.dataset.desktop = "mac";
}

const root = document.querySelector("#root");

if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
