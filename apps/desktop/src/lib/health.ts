import type { StatusTone } from "@altmachine/ui";
import type { Health } from "./ipc";

export function summarizeHealth(health: Health): { tone: StatusTone; label: string } {
  const failed = health.checks.filter((c) => !c.ok);
  if (failed.length === 0) return { tone: "ok", label: "All checks passed" };
  return { tone: "warning", label: `${failed.length} check(s) need attention` };
}
