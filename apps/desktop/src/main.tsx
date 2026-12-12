import React from "react";
import ReactDOM from "react-dom/client";
import "@altmachine/ui/src/tokens.css";
import App from "./App";
import { logFrontendError } from "./lib/ipc";

async function start() {
  if (import.meta.env.VITE_MOCK_IPC === "true") {
    const { installMocks } = await import("./mocks");
    installMocks();
  }

  window.addEventListener("error", (e) => void logFrontendError(String(e.message)).catch(() => {}));
  window.addEventListener(
    "unhandledrejection",
    (e) => void logFrontendError(String(e.reason)).catch(() => {}),
  );

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

void start();
