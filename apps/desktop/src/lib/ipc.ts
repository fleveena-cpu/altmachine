import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";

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

// ---------------------------------------------------------------------------
// Machine link (C-08): serial/TCP transports, G-code streaming, save for SD.
// ---------------------------------------------------------------------------

/** A discovered serial port with a human-friendly driver hint. */
export interface PortInfo {
  name: string;
  driverHint: string;
}

/** How to open a connection. Mirrors a profile's `connection` shape. */
export type ConnectionConfig =
  { type: "serial"; port: string; baudRate?: number } | { type: "tcp"; host: string; port: number };

/** List available serial ports, each with a driver hint. Empty on a machine with none attached. */
export function listPorts(): Promise<PortInfo[]> {
  return invoke<PortInfo[]>("list_ports");
}

/** Open a connection and return its id. */
export function connect(config: ConnectionConfig): Promise<string> {
  return invoke<string>("connect", { config });
}

/** Close a connection. Stops any job running on it first (Rust side, best-effort). */
export function disconnect(id: string): Promise<void> {
  return invoke<void>("disconnect", { id });
}

/** Write a .gcode/.nc file to a user-chosen path. */
export function saveGcode(path: string, contents: string): Promise<void> {
  return invoke<void>("save_gcode", { path, contents });
}

/**
 * Open the native "Save for SD" dialog (D-12) and write `contents` to the chosen path. Returns
 * the chosen path, or `null` if the user cancelled — nothing is written in that case.
 */
export async function saveGcodeAs(
  contents: string,
  defaultFileName = "job.gcode",
): Promise<string | null> {
  const path = await saveDialog({
    title: "Save for SD",
    defaultPath: defaultFileName,
    filters: [{ name: "G-code", extensions: ["gcode", "nc"] }],
  });
  if (!path) return null;
  await saveGcode(path, contents);
  return path;
}

/** Start streaming `lines` to an open connection. Returns a job id; progress arrives via events. */
export function startJob(connectionId: string, lines: string[]): Promise<string> {
  return invoke<string>("start_job", { connectionId, lines });
}

/** Send a feed hold (`!`) immediately. */
export function holdJob(jobId: string): Promise<void> {
  return invoke<void>("hold_job", { jobId });
}

/** Send a cycle start (`~`), resuming a held job. */
export function resumeJob(jobId: string): Promise<void> {
  return invoke<void>("resume_job", { jobId });
}

/** Send a soft reset and end the job. */
export function stopJob(jobId: string): Promise<void> {
  return invoke<void>("stop_job", { jobId });
}

/** Request a status report; the response arrives as a `status` event. */
export function queryJobStatus(jobId: string): Promise<void> {
  return invoke<void>("query_job_status", { jobId });
}

/**
 * Write a line to an open connection (no job involved) and return whatever reply arrives within
 * the backend's poll window. Used outside a streaming job: a GRBL status query (`?`), a jog
 * command (`$J=...`), or a manual MDI line (T-24).
 */
export function sendLine(connectionId: string, line: string): Promise<string> {
  return invoke<string>("send_line", { id: connectionId, line });
}

/** Mirrors the Rust `StreamEvent` enum (adjacently tagged: `{ type, data }`). */
export type StreamEvent =
  | { type: "sent"; data: { line: number } }
  | { type: "acked"; data: { line: number } }
  | { type: "held" }
  | { type: "resumed" }
  | { type: "status"; data: string }
  | { type: "done" }
  | { type: "stopped"; data: { line: number } }
  | { type: "error"; data: { line: number; message: string } }
  | { type: "alarm"; data: { line: number; message: string; recoverable: boolean } }
  | { type: "connectionLost"; data: { line: number } };

export interface JobEventPayload {
  jobId: string;
  event: StreamEvent;
}

/** Subscribe to job progress. Returns the unlisten function; call it on unmount. */
export function onJobEvent(handler: (payload: JobEventPayload) => void): Promise<() => void> {
  return listen<JobEventPayload>("grbl-job-event", (e) => handler(e.payload));
}
