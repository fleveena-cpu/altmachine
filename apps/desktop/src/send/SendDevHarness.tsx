import type { MachineProfile, PlotterProcessProfile } from "@altmachine/core";
import { SendPanel } from "./SendPanel";

/**
 * Dev-only harness for the Send panel (reachable at /send in dev). Provides a sample profile and
 * a small G-code program so the panel renders standalone and the e2e suite can drive it, mirroring
 * the /profiles and /gcode harnesses. Not part of the production bundle.
 */
const MACHINE: MachineProfile = {
  id: "m1",
  name: "Sample plotter",
  type: "plotter",
  controller: "grbl",
  workArea: { width: 200, height: 200 },
  maxFeed: 3000,
  connection: { type: "serial", port: "COM3", baudRate: 115200 },
};

const PROCESS: PlotterProcessProfile = {
  id: "pp1",
  machineProfileId: "m1",
  name: "Sample pen",
  penControl: "z-axis",
  penUp: 5,
  penDown: 0,
  dwellMs: 0,
  drawFeed: 1000,
  travelFeed: 2000,
};

const SAMPLE_GCODE = `G21 G90
F1000
G0 Z5
M5
G0 X10 Y10
M3
G0 Z0
G1 X60 Y10
G1 X60 Y40
G0 Z5
M5`;

/**
 * Scenario sentinels the mock backend (mocks.ts) recognises to script a job's outcome
 * deterministically — a real GRBL device can't be driven this way in a browser test. Selected
 * via `?scenario=alarm|timeoutAlarm|error|connectionLost` for the e2e suite; the default sample
 * G-code above streams to completion normally. `alarm` is the terminal, device-originated case
 * (job already ended, no Resume); `timeoutAlarm` is the no-ok-for-30s case, which the real
 * backend keeps alive and genuinely resumable (T-12 protocol.rs).
 */
const SCENARIOS: Record<string, string> = {
  alarm: "G21 G90\nG0 X10 Y10\nSIMULATE_ALARM\nG1 X20 Y20",
  timeoutAlarm: "G21 G90\nG0 X10 Y10\nSIMULATE_TIMEOUT_ALARM\nG1 X20 Y20",
  error: "G21 G90\nG0 X10 Y10\nSIMULATE_ERROR\nG1 X20 Y20",
  connectionLost: "G21 G90\nG0 X10 Y10\nSIMULATE_CONNECTION_LOST\nG1 X20 Y20",
  // No G-code at all, to exercise the "nothing to send/frame yet" states (T-26). Matched with `in`
  // below, not `||`, so the empty string is honoured rather than falling through to the sample.
  emptyGcode: "",
};

export function SendDevHarness() {
  const scenario = new URLSearchParams(window.location.search).get("scenario");
  const gcode = scenario && scenario in SCENARIOS ? SCENARIOS[scenario] : SAMPLE_GCODE;
  return <SendPanel machineProfile={MACHINE} processProfile={PROCESS} gcode={gcode} />;
}
