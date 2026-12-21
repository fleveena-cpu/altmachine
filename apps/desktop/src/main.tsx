import React from "react";
import ReactDOM from "react-dom/client";
import "@altmachine/ui/src/tokens.css";
import App from "./App";
import { logFrontendError } from "./lib/ipc";

// Dev-only component gallery (docs/ux/DESIGN_SYSTEM.md, T-02). Reachable only when Vite
// runs in dev mode (`pnpm dev:mock`, `pnpm dev:web`); `import.meta.env.DEV` is false in a
// production build, so this branch and the Gallery module are dropped from the bundle.
async function renderRoot(): Promise<React.ReactElement> {
  if (import.meta.env.DEV && window.location.pathname === "/gallery") {
    const { default: Gallery } = await import("./gallery/Gallery");
    return <Gallery />;
  }
  if (import.meta.env.DEV && window.location.pathname === "/profiles") {
    const { PageShell } = await import("@altmachine/ui");
    const { ProfilesDevHarness } = await import("./profiles/ProfilesDevHarness");
    return (
      <PageShell title="AltMachine — Profiles" statusBar={<span>Profiles</span>}>
        <ProfilesDevHarness />
      </PageShell>
    );
  }
  if (import.meta.env.DEV && window.location.pathname === "/gcode") {
    const { PageShell } = await import("@altmachine/ui");
    const { GcodeDevHarness } = await import("./gcode/GcodeDevHarness");
    return (
      <PageShell title="AltMachine — G-code" statusBar={<span>G-code</span>}>
        <GcodeDevHarness />
      </PageShell>
    );
  }
  if (import.meta.env.DEV && window.location.pathname === "/send") {
    const { PageShell } = await import("@altmachine/ui");
    const { SendDevHarness } = await import("./send/SendDevHarness");
    return (
      <PageShell title="AltMachine — Send" statusBar={<span>Send</span>}>
        <SendDevHarness />
      </PageShell>
    );
  }
  return <App />;
}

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

  const root = await renderRoot();
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>{root}</React.StrictMode>,
  );
}

void start();
