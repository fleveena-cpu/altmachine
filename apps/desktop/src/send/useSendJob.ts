import { useCallback, useEffect, useRef, useState } from "react";
import type { MachineProfile } from "@altmachine/core";
import {
  connect as ipcConnect,
  disconnect as ipcDisconnect,
  holdJob as ipcHoldJob,
  listPorts,
  onJobEvent,
  resumeJob as ipcResumeJob,
  startJob as ipcStartJob,
  stopJob as ipcStopJob,
  type ConnectionConfig,
  type PortInfo,
} from "../lib/ipc";

/** Connection lifecycle (S-04). `noPorts` only applies to a serial profile with none attached. */
export type ConnectionPhase = "disconnected" | "noPorts" | "connecting" | "connected";

/**
 * Job lifecycle (S-04). `alarm` has two triggers the backend distinguishes via `recoverable`:
 * the no-ok-for-30s timeout only holds the job (still alive — Resume/Stop both work), but a
 * device-originated `ALARM:N` response ends the job immediately, just like `error`. The other
 * terminal states (done/stopped/error/connectionLost/a non-recoverable alarm) mean the backend
 * job has already ended; only `connect`-level actions make sense from there.
 */
export type JobPhase =
  | { kind: "idle" }
  | { kind: "streaming" }
  | { kind: "held" }
  | { kind: "alarm"; line: number; message: string; recoverable: boolean }
  | { kind: "done" }
  | { kind: "stopped"; line: number }
  | { kind: "error"; line: number; message: string }
  | { kind: "connectionLost"; line: number };

export interface SendJobState {
  connectionPhase: ConnectionPhase;
  connectionError: string | null;
  ports: PortInfo[];
  job: JobPhase;
  progress: { total: number; acked: number };
  /** The open connection's id, for manual (non-job) sends like jog/DRO/MDI (T-24). Null unless
   * `connectionPhase === "connected"`. */
  connectionId: string | null;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  refreshPorts: () => Promise<void>;
  send: (gcode: string) => Promise<void>;
  hold: () => void;
  resume: () => void;
  stop: () => void;
}

/** Convert a profile's `connection` shape into the Rust-side ConnectionConfig. */
function toConnectionConfig(profile: MachineProfile): ConnectionConfig {
  if (profile.connection.type === "serial") {
    return {
      type: "serial",
      port: profile.connection.port ?? "",
      baudRate: profile.connection.baudRate,
    };
  }
  // TCP stores "host:port" as a single string (packages/core/src/profiles/schema.ts).
  const raw = profile.connection.port ?? "";
  const idx = raw.lastIndexOf(":");
  const host = idx >= 0 ? raw.slice(0, idx) : raw;
  const port = idx >= 0 ? parseInt(raw.slice(idx + 1), 10) : 0;
  return { type: "tcp", host, port };
}

/** Drives the S-04 Send panel: connection lifecycle, job lifecycle, and progress tracking. */
export function useSendJob(profile: MachineProfile): SendJobState {
  const [connectionPhase, setConnectionPhase] = useState<ConnectionPhase>("disconnected");
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [ports, setPorts] = useState<PortInfo[]>([]);
  const [job, setJob] = useState<JobPhase>({ kind: "idle" });
  const [progress, setProgress] = useState({ total: 0, acked: 0 });
  const [connectionId, setConnectionId] = useState<string | null>(null);

  const connectionIdRef = useRef<string | null>(null);
  const jobIdRef = useRef<string | null>(null);
  const unlistenRef = useRef<(() => void) | null>(null);

  const refreshPorts = useCallback(async () => {
    if (profile.connection.type !== "serial") return;
    try {
      const found = await listPorts();
      setPorts(found);
      // Move back out of "no ports" once a port reappears, but never clobber a connection
      // already in progress or established (only "noPorts" itself is safe to leave this way).
      setConnectionPhase((prev) => {
        if (found.length === 0) return "noPorts";
        return prev === "noPorts" ? "disconnected" : prev;
      });
    } catch {
      // Leave at the current phase; connect() surfaces the real error if attempted.
    }
  }, [profile.connection.type]);

  // Check for serial ports up front so "no ports" is a real pre-connect state.
  useEffect(() => {
    // Wrap async operation in an IIFE to avoid calling async useEffect directly.
    void (async () => {
      await refreshPorts();
    })();
  }, [refreshPorts]);

  useEffect(() => {
    return () => {
      unlistenRef.current?.();
    };
  }, []);

  const connectAction = useCallback(async () => {
    setConnectionPhase("connecting");
    setConnectionError(null);
    try {
      const id = await ipcConnect(toConnectionConfig(profile));
      connectionIdRef.current = id;
      setConnectionId(id);
      setConnectionPhase("connected");
    } catch (e) {
      setConnectionPhase(
        profile.connection.type === "serial" && ports.length === 0 ? "noPorts" : "disconnected",
      );
      setConnectionError(e instanceof Error ? e.message : String(e));
    }
  }, [profile, ports.length]);

  const disconnectAction = useCallback(async () => {
    const id = connectionIdRef.current;
    connectionIdRef.current = null;
    setConnectionId(null);
    jobIdRef.current = null;
    unlistenRef.current?.();
    unlistenRef.current = null;
    setJob({ kind: "idle" });
    setConnectionPhase("disconnected");
    if (id) {
      try {
        await ipcDisconnect(id);
      } catch {
        // Already gone; nothing more to do.
      }
    }
  }, []);

  // Finish a job: a terminal event means the backend thread has already ended and removed the
  // job from its registry, so there is nothing left to hold/resume/stop.
  const finishJob = useCallback((phase: JobPhase) => {
    setJob(phase);
    unlistenRef.current?.();
    unlistenRef.current = null;
    jobIdRef.current = null;
  }, []);

  const send = useCallback(
    async (gcode: string) => {
      const connectionId = connectionIdRef.current;
      if (!connectionId) return;
      const lines = gcode.split(/\r?\n/).filter((l) => l.trim() !== "");

      unlistenRef.current?.();
      unlistenRef.current = null;
      setProgress({ total: lines.length, acked: 0 });
      setJob({ kind: "streaming" });

      unlistenRef.current = await onJobEvent(({ jobId, event }) => {
        if (jobId !== jobIdRef.current) return;
        switch (event.type) {
          case "acked":
            setProgress((p) => ({ ...p, acked: p.acked + 1 }));
            break;
          case "held":
            setJob({ kind: "held" });
            break;
          case "resumed":
            setJob({ kind: "streaming" });
            break;
          case "alarm": {
            const { line, message, recoverable } = event.data;
            const phase: JobPhase = { kind: "alarm", line, message, recoverable };
            // A device-originated alarm ends the backend job immediately, like error/stopped;
            // only the ack-timeout alarm leaves it alive (and genuinely resumable).
            if (recoverable) setJob(phase);
            else finishJob(phase);
            break;
          }
          case "done":
            finishJob({ kind: "done" });
            break;
          case "stopped":
            finishJob({ kind: "stopped", line: event.data.line });
            break;
          case "error":
            finishJob({ kind: "error", line: event.data.line, message: event.data.message });
            break;
          case "connectionLost":
            finishJob({ kind: "connectionLost", line: event.data.line });
            break;
          case "sent":
          case "status":
            break; // Not surfaced in the progress UI.
        }
      });

      try {
        jobIdRef.current = await ipcStartJob(connectionId, lines);
      } catch (e) {
        finishJob({ kind: "error", line: 0, message: e instanceof Error ? e.message : String(e) });
      }
    },
    [finishJob],
  );

  const hold = useCallback(() => {
    if (jobIdRef.current) void ipcHoldJob(jobIdRef.current);
  }, []);
  const resume = useCallback(() => {
    if (jobIdRef.current) void ipcResumeJob(jobIdRef.current);
  }, []);
  const stop = useCallback(() => {
    if (jobIdRef.current) void ipcStopJob(jobIdRef.current);
  }, []);

  return {
    connectionPhase,
    connectionError,
    ports,
    job,
    progress,
    connectionId,
    connect: connectAction,
    disconnect: disconnectAction,
    refreshPorts,
    send,
    hold,
    resume,
    stop,
  };
}
