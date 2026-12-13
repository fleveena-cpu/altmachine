import { useState } from "react";
import { PageShell } from "@altmachine/ui";
import { Workspace } from "./workspace/Workspace";
import { DiagnosticsPanel } from "./diagnostics/DiagnosticsPanel";

/** S-01 Workspace: the one screen that owns the full flow (docs/ux/SCREENS.md). */
export default function App() {
  const [statusBarText, setStatusBarText] = useState("No file loaded");

  return (
    <PageShell
      title="AltMachine"
      sidebar={<DiagnosticsPanel />}
      statusBar={<span>{statusBarText}</span>}
    >
      <Workspace onStatusChange={setStatusBarText} />
    </PageShell>
  );
}
