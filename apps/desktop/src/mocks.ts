import { mockIPC } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import type {
  CncProcessProfile,
  LaserProcessProfile,
  MachineProfile,
  PlotterProcessProfile,
} from "@altmachine/core";
import type { Health } from "./lib/ipc";

/**
 * Sentinel G-code lines the e2e suite uses to script a job's outcome, since a real GRBL device
 * can't be driven deterministically in a browser test. Never emitted as real G-code by the app —
 * recognised only by this mock.
 */
const SIMULATE_ALARM = "SIMULATE_ALARM";
const SIMULATE_TIMEOUT_ALARM = "SIMULATE_TIMEOUT_ALARM";
const SIMULATE_ERROR = "SIMULATE_ERROR";
const SIMULATE_CONNECTION_LOST = "SIMULATE_CONNECTION_LOST";

interface MockJob {
  lines: string[];
  index: number;
  held: boolean;
  done: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

/** Backend mocks for end-to-end tests in the browser (vite --mode e2e). Not bundled in production. */
export function installMocks(): void {
  // In-memory profile store so save/delete are reflected in subsequent lists.
  const machineProfiles: MachineProfile[] = [];
  const plotterProfiles: PlotterProcessProfile[] = [];
  const laserProfiles: LaserProcessProfile[] = [];
  const cncProfiles: CncProcessProfile[] = [];

  // Machine link (C-08) mock state: one fake serial port, and a tiny per-job state machine that
  // mirrors the real backend's events closely enough for the Send panel's e2e tests.
  let connectionCounter = 0;
  let jobCounter = 0;
  // T-24: simulated machine position, moved by jog commands and reported back on a status query.
  const position = { x: 0, y: 0, z: 0 };
  const jobs = new Map<string, MockJob>();

  // Generous enough that e2e tests have a comfortable window to click Hold/Stop mid-stream even
  // under parallel-worker CPU contention, while still finishing well inside test timeouts.
  const ACK_DELAY_MS = 60;

  function tick(jobId: string) {
    const job = jobs.get(jobId);
    if (!job || job.done || job.held) return;

    if (job.index >= job.lines.length) {
      job.done = true;
      void emit("grbl-job-event", { jobId, event: { type: "done" } });
      return;
    }

    const line = job.lines[job.index];
    void emit("grbl-job-event", { jobId, event: { type: "sent", data: { line: job.index } } });

    job.timer = setTimeout(() => {
      if (line === SIMULATE_ALARM) {
        // A device-originated ALARM ends the job immediately, like error (T-12 protocol.rs):
        // recoverable is false, so Resume/Stop would fail against a job the backend no longer
        // has. Matches the realistic "machine stopped itself" case this sentinel represents.
        job.done = true;
        void emit("grbl-job-event", {
          jobId,
          event: {
            type: "alarm",
            data: { line: job.index, message: "ALARM:9 (mock)", recoverable: false },
          },
        });
        return;
      }
      if (line === SIMULATE_TIMEOUT_ALARM) {
        // The no-ok-for-30s timeout only holds the job; it stays alive and is genuinely
        // resumable, unlike the device-ALARM case above. Advance past the sentinel now, so
        // resuming continues from the next real line instead of re-triggering this branch.
        const alarmLine = job.index;
        job.index += 1;
        job.held = true;
        void emit("grbl-job-event", {
          jobId,
          event: {
            type: "alarm",
            data: { line: alarmLine, message: "No response (mock)", recoverable: true },
          },
        });
        return;
      }
      if (line === SIMULATE_ERROR) {
        job.done = true;
        void emit("grbl-job-event", {
          jobId,
          event: { type: "error", data: { line: job.index, message: "error:20 (mock)" } },
        });
        return;
      }
      if (line === SIMULATE_CONNECTION_LOST) {
        job.done = true;
        void emit("grbl-job-event", {
          jobId,
          event: { type: "connectionLost", data: { line: job.index } },
        });
        return;
      }
      void emit("grbl-job-event", { jobId, event: { type: "acked", data: { line: job.index } } });
      job.index += 1;
      tick(jobId);
    }, ACK_DELAY_MS);
  }

  mockIPC(
    (cmd, args) => {
      const a = (args ?? {}) as Record<string, unknown>;

      if (cmd === "list_machine_profiles") return machineProfiles;
      if (cmd === "list_plotter_profiles") {
        return plotterProfiles.filter((p) => p.machineProfileId === a.machineId);
      }
      if (cmd === "save_machine_profile") {
        const profile = a.profile as MachineProfile;
        const i = machineProfiles.findIndex((p) => p.id === profile.id);
        if (i >= 0) machineProfiles[i] = profile;
        else machineProfiles.push(profile);
        return profile;
      }
      if (cmd === "save_plotter_profile") {
        const profile = a.profile as PlotterProcessProfile;
        const i = plotterProfiles.findIndex((p) => p.id === profile.id);
        if (i >= 0) plotterProfiles[i] = profile;
        else plotterProfiles.push(profile);
        return profile;
      }
      if (cmd === "delete_machine_profile") {
        const i = machineProfiles.findIndex((p) => p.id === a.profileId);
        if (i >= 0) machineProfiles.splice(i, 1);
        return null;
      }
      if (cmd === "delete_plotter_profile") {
        const i = plotterProfiles.findIndex((p) => p.id === a.profileId);
        if (i >= 0) plotterProfiles.splice(i, 1);
        return null;
      }
      if (cmd === "list_laser_profiles") {
        return laserProfiles.filter((p) => p.machineProfileId === a.machineId);
      }
      if (cmd === "save_laser_profile") {
        const profile = a.profile as LaserProcessProfile;
        const i = laserProfiles.findIndex((p) => p.id === profile.id);
        if (i >= 0) laserProfiles[i] = profile;
        else laserProfiles.push(profile);
        return profile;
      }
      if (cmd === "delete_laser_profile") {
        const i = laserProfiles.findIndex((p) => p.id === a.profileId);
        if (i >= 0) laserProfiles.splice(i, 1);
        return null;
      }
      if (cmd === "list_cnc_profiles") {
        return cncProfiles.filter((p) => p.machineProfileId === a.machineId);
      }
      if (cmd === "save_cnc_profile") {
        const profile = a.profile as CncProcessProfile;
        const i = cncProfiles.findIndex((p) => p.id === profile.id);
        if (i >= 0) cncProfiles[i] = profile;
        else cncProfiles.push(profile);
        return profile;
      }
      if (cmd === "delete_cnc_profile") {
        const i = cncProfiles.findIndex((p) => p.id === a.profileId);
        if (i >= 0) cncProfiles.splice(i, 1);
        return null;
      }
      if (
        cmd === "validate_machine_profile" ||
        cmd === "validate_plotter_profile" ||
        cmd === "validate_laser_profile" ||
        cmd === "validate_cnc_profile"
      ) {
        // The real backend returns an error string on failure; the mock accepts.
        return null;
      }

      if (cmd === "health") {
        const health: Health = {
          status: "ok",
          version: "0.1.0",
          runId: "e2e",
          checks: [
            { name: "log_dir_writable", ok: true, detail: "mock" },
            { name: "serial_enumeration", ok: true, detail: "0 ports (mock)" },
          ],
        };
        return health;
      }
      if (cmd === "log_frontend_error") return null;

      // Machine link (T-11/T-12/T-13). `?ports=none` lets the e2e suite exercise the "no ports
      // found" state without a real absent device.
      if (cmd === "list_ports") {
        const noPorts = new URLSearchParams(window.location.search).get("ports") === "none";
        return noPorts ? [] : [{ name: "COM3", driverHint: "USB: Mock Plotter" }];
      }
      if (cmd === "connect") {
        connectionCounter += 1;
        const id = `mock-conn-${connectionCounter}`;
        // A short delay makes the "connecting" state observable in e2e, as a real serial/TCP
        // open would be.
        return new Promise((resolve) => setTimeout(() => resolve(id), 80));
      }
      if (cmd === "disconnect") return null;
      if (cmd === "save_gcode") return null;
      if (cmd === "plugin:dialog|save") {
        // Simulate choosing a destination; a null path would mean the user cancelled.
        return "C:\\mock\\job.gcode";
      }
      if (cmd === "start_job") {
        jobCounter += 1;
        const jobId = `mock-job-${jobCounter}`;
        jobs.set(jobId, {
          lines: (a.lines as string[]) ?? [],
          index: 0,
          held: false,
          done: false,
          timer: null,
        });
        tick(jobId);
        return jobId;
      }
      if (cmd === "hold_job") {
        const job = jobs.get(a.jobId as string);
        if (job) {
          job.held = true;
          if (job.timer) clearTimeout(job.timer);
          void emit("grbl-job-event", { jobId: a.jobId, event: { type: "held" } });
        }
        return null;
      }
      if (cmd === "resume_job") {
        const job = jobs.get(a.jobId as string);
        if (job) {
          job.held = false;
          void emit("grbl-job-event", { jobId: a.jobId, event: { type: "resumed" } });
          tick(a.jobId as string);
        }
        return null;
      }
      if (cmd === "stop_job") {
        const job = jobs.get(a.jobId as string);
        if (job) {
          job.done = true;
          if (job.timer) clearTimeout(job.timer);
          void emit("grbl-job-event", {
            jobId: a.jobId,
            event: { type: "stopped", data: { line: job.index } },
          });
          jobs.delete(a.jobId as string);
        }
        return null;
      }
      if (cmd === "query_job_status") return null;

      if (cmd === "send_line") {
        const line = String(a.line ?? "").trim();
        if (line === "?") {
          return `<Idle|WPos:${position.x.toFixed(3)},${position.y.toFixed(3)},${position.z.toFixed(3)}|FS:0,0>`;
        }
        const relJog = /^\$J=G91 G21 ([XYZ])(-?[\d.]+) F[\d.]+$/.exec(line);
        if (relJog) {
          const axis = relJog[1].toLowerCase() as "x" | "y" | "z";
          position[axis] += Number(relJog[2]);
          return "ok";
        }
        // Absolute jog (T-26 Frame Box): `$J=G90 G21 <axis words> F<feed>` moves to absolute
        // positions on whichever of X/Y/Z are present (the Z retract is Z-only; corners are XY).
        const absJog = /^\$J=G90 G21 ((?:[XYZ]-?[\d.]+ )+)F[\d.]+$/.exec(line);
        if (absJog) {
          // `?frameError` makes the machine reject the frame moves, to exercise Frame Box's error
          // path (its XY frame and Z retract are the only absolute jogs the app sends).
          if (new URLSearchParams(window.location.search).get("frameError") !== null) {
            return "error:9";
          }
          for (const m of absJog[1].matchAll(/([XYZ])(-?[\d.]+)/g)) {
            position[m[1].toLowerCase() as "x" | "y" | "z"] = Number(m[2]);
          }
          return "ok";
        }
        return "ok";
      }

      throw new Error(`Unmocked command: ${cmd}`);
    },
    { shouldMockEvents: true },
  );
}
