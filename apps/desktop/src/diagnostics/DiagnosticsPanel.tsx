import { useEffect, useState } from "react";
import { Button, Panel, StatusBadge } from "@altmachine/ui";
import { getHealth, type Health } from "../lib/ipc";
import { summarizeHealth } from "../lib/health";

type State =
  { kind: "loading" } | { kind: "ready"; health: Health } | { kind: "error"; message: string };

/** S-05 Diagnostics: health check result, version and run ID. */
export function DiagnosticsPanel() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getHealth()
      .then((health) => active && setState({ kind: "ready", health }))
      .catch((e: unknown) => active && setState({ kind: "error", message: String(e) }));
    return () => {
      active = false;
    };
  }, [attempt]);

  const refresh = () => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  };

  return (
    <Panel title="Diagnostics">
      <p id="open-hint">File opening arrives in task T-06.</p>
      {state.kind === "loading" && <p>Checking health…</p>}
      {state.kind === "error" && (
        <StatusBadge tone="danger" label={`Health check failed: ${state.message}`} />
      )}
      {state.kind === "ready" && (
        <>
          <p data-testid="health-status">
            <StatusBadge {...summarizeHealth(state.health)} />
          </p>
          <ul aria-label="Health checks">
            {state.health.checks.map((c) => (
              <li key={c.name}>
                {c.ok ? "✓" : "✕"} {c.name}: {c.detail}
              </li>
            ))}
          </ul>
          <p>
            Version {state.health.version} · run {state.health.runId}
          </p>
        </>
      )}
      <Button onPress={refresh}>Re-run checks</Button>
    </Panel>
  );
}
