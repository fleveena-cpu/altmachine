import { buildDocument, type MachineProfile, type PlotterProcessProfile } from "@altmachine/core";
import { GcodePanel } from "./GcodePanel";

/**
 * Dev-only harness for the G-code panel (reachable at /gcode in dev). Provides a sample document
 * and default profiles so the panel renders standalone and the e2e suite can drive it, mirroring
 * the /profiles harness. Not part of the production bundle.
 */
const SAMPLE_DOC = buildDocument({
  sourceName: "sample.svg",
  sourceUnit: "mm",
  paths: [
    {
      id: "p1",
      layer: "default",
      segments: [
        { type: "move", x: 10, y: 10 },
        { type: "line", x: 60, y: 10 },
        { type: "line", x: 60, y: 40 },
        { type: "line", x: 10, y: 40 },
        { type: "line", x: 10, y: 10 },
      ],
    },
  ],
});

const MACHINE: MachineProfile = {
  id: "m1",
  name: "Sample plotter",
  type: "plotter",
  controller: "grbl",
  workArea: { width: 200, height: 200 },
  maxFeed: 3000,
  connection: { type: "serial", port: "COM1", baudRate: 115200 },
};

const PROCESS: PlotterProcessProfile = {
  id: "proc1",
  machineProfileId: "m1",
  name: "Z-axis pen",
  penControl: "z-axis",
  penUp: 5,
  penDown: 0,
  dwellMs: 0,
  drawFeed: 1000,
  travelFeed: 2000,
};

export function GcodeDevHarness() {
  return <GcodePanel document={SAMPLE_DOC} machineProfile={MACHINE} processProfile={PROCESS} />;
}
