import { PageShell } from "@altmachine/ui";
import { Workspace } from "./workspace/Workspace";
import { DiagnosticsPanel } from "./diagnostics/DiagnosticsPanel";

/** S-01 Workspace: the one screen that owns the full flow (docs/ux/SCREENS.md). */
export default function App() {
  return (
    <PageShell
      title="AltMachine"
      sidebar={<DiagnosticsPanel />}
      statusBar={<span>No file loaded</span>}
    >
      <Workspace />
    </PageShell>
  );
}
