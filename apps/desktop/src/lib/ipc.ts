import { invoke } from "@tauri-apps/api/core";

/** Typed wrappers for Tauri commands (C-01 -> Rust backend). The UI never runs a shell. */

export interface HealthCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface Health {
  status: "ok" | "degraded";
  version: string;
  runId: string;
  checks: HealthCheck[];
}

export function getHealth(): Promise<Health> {
  return invoke<Health>("health");
}

/** Forward a UI error to the backend log (C-09). Never include file contents or personal data. */
export function logFrontendError(message: string): Promise<void> {
  return invoke<void>("log_frontend_error", { message: message.slice(0, 2000) });
}
