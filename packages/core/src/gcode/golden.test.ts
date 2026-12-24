import { describe, expect, it } from "vitest";
import { buildDocument } from "../document/document";
import type {
  CncProcessProfile,
  LaserProcessProfile,
  MachineProfile,
  PlotterProcessProfile,
} from "../profiles/schema";
import { generateGCode } from "./generator";

// Committed golden fixtures, read through the bundler as raw strings so a drift
// between generator output and the files on disk fails the test.
import emptyZaxis from "../../../../fixtures/golden/empty-zaxis.gcode?raw";
import emptyServo from "../../../../fixtures/golden/empty-servo.gcode?raw";
import simpleLineZaxis from "../../../../fixtures/golden/simple-line-zaxis.gcode?raw";
import simpleLineServo from "../../../../fixtures/golden/simple-line-servo.gcode?raw";
import laserEmpty from "../../../../fixtures/golden/laser-empty.gcode?raw";
import laserSimpleLine from "../../../../fixtures/golden/laser-simple-line.gcode?raw";
import cncEmpty from "../../../../fixtures/golden/cnc-empty.gcode?raw";
import cncSimpleLine from "../../../../fixtures/golden/cnc-simple-line.gcode?raw";

const GOLDEN: Record<string, string> = {
  "empty-zaxis": emptyZaxis,
  "empty-servo": emptyServo,
  "simple-line-zaxis": simpleLineZaxis,
  "simple-line-servo": simpleLineServo,
  "laser-empty": laserEmpty,
  "laser-simple-line": laserSimpleLine,
  "cnc-empty": cncEmpty,
  "cnc-simple-line": cncSimpleLine,
};

/** Return a committed golden fixture, normalising line endings to LF. */
function readGolden(name: string): string {
  return GOLDEN[name].replace(/\r\n/g, "\n");
}

const DEFAULT_MACHINE: MachineProfile = {
  id: "m1",
  name: "Test Machine",
  type: "plotter",
  controller: "grbl",
  workArea: { width: 100, height: 100 },
  maxFeed: 1000,
  connection: { type: "serial" },
};

const ZAXIS_PROCESS: PlotterProcessProfile = {
  id: "p1",
  machineProfileId: "m1",
  name: "Z-axis Process",
  penControl: "z-axis",
  penUp: 5,
  penDown: 0,
  dwellMs: 0,
  drawFeed: 100,
  travelFeed: 500,
};

const SERVO_PROCESS: PlotterProcessProfile = {
  id: "p2",
  machineProfileId: "m1",
  name: "Servo Process",
  penControl: "servo",
  penUp: 5,
  penDown: 0,
  dwellMs: 0,
  drawFeed: 100,
  travelFeed: 500,
};

const LASER_MACHINE: MachineProfile = {
  ...DEFAULT_MACHINE,
  id: "m2",
  type: "laser",
};

const LASER_PROCESS: LaserProcessProfile = {
  processType: "laser",
  id: "p3",
  machineProfileId: "m2",
  name: "Laser Process",
  cutPower: 50,
  cutFeed: 100,
  travelFeed: 500,
  dwellMs: 0,
};

const CNC_MACHINE: MachineProfile = {
  ...DEFAULT_MACHINE,
  id: "m3",
  type: "cnc",
  maxFeed: 2000,
};

const CNC_PROCESS: CncProcessProfile = {
  processType: "cnc",
  id: "p4",
  machineProfileId: "m3",
  name: "CNC Process",
  spindleSpeed: 10000,
  retractHeight: 5,
  cutDepth: -2,
  plungeFeed: 100,
  cutFeed: 500,
  travelFeed: 1500,
  dwellMs: 0,
};

describe("golden file tests", () => {
  it("generates empty document with Z-axis dialect matching golden file", () => {
    const doc = buildDocument({
      sourceName: "empty.svg",
      sourceUnit: "mm",
      paths: [],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: DEFAULT_MACHINE,
      processProfile: ZAXIS_PROCESS,
    });

    expect(result.gcode).toBe(readGolden("empty-zaxis"));
  });

  it("generates empty document with servo dialect matching golden file", () => {
    const doc = buildDocument({
      sourceName: "empty.svg",
      sourceUnit: "mm",
      paths: [],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: DEFAULT_MACHINE,
      processProfile: SERVO_PROCESS,
    });

    expect(result.gcode).toBe(readGolden("empty-servo"));
  });

  it("generates simple line with Z-axis dialect matching golden file", () => {
    const doc = buildDocument({
      sourceName: "simple-line.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 10, y: 10 },
            { type: "line", x: 20, y: 20 },
          ],
        },
      ],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: DEFAULT_MACHINE,
      processProfile: ZAXIS_PROCESS,
    });

    expect(result.gcode).toBe(readGolden("simple-line-zaxis"));
  });

  it("generates simple line with servo dialect matching golden file", () => {
    const doc = buildDocument({
      sourceName: "simple-line.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 10, y: 10 },
            { type: "line", x: 20, y: 20 },
          ],
        },
      ],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: DEFAULT_MACHINE,
      processProfile: SERVO_PROCESS,
    });

    expect(result.gcode).toBe(readGolden("simple-line-servo"));
  });

  it("produces byte-identical output for determinism verification", () => {
    const doc = buildDocument({
      sourceName: "test.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 0, y: 0 },
            { type: "line", x: 25.5, y: 25.5 },
            { type: "line", x: 50.123, y: 75.999 },
          ],
        },
      ],
    });

    // Generate multiple times
    const results = Array.from({ length: 5 }, () =>
      generateGCode({
        document: doc,
        machineProfile: DEFAULT_MACHINE,
        processProfile: ZAXIS_PROCESS,
      }),
    );

    // All should be identical
    const firstGcode = results[0].gcode;
    for (const result of results.slice(1)) {
      expect(result.gcode).toBe(firstGcode);
    }
  });

  it("generates decimal coordinates with consistent formatting", () => {
    const doc = buildDocument({
      sourceName: "decimals.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 10.1, y: 10.2 },
            { type: "line", x: 20.333, y: 20.666 },
          ],
        },
      ],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: DEFAULT_MACHINE,
      processProfile: ZAXIS_PROCESS,
    });

    expect(result.gcode).toContain("X10.1 Y10.2");
    expect(result.gcode).toContain("X20.333 Y20.666"); // 20.666 formatted to 3 decimals
  });

  it("produces valid G-code structure for multi-segment paths", () => {
    const doc = buildDocument({
      sourceName: "multi.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 0, y: 0 },
            { type: "line", x: 10, y: 10 },
            { type: "line", x: 20, y: 0 },
            { type: "line", x: 30, y: 10 },
          ],
        },
      ],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: DEFAULT_MACHINE,
      processProfile: ZAXIS_PROCESS,
    });

    expect(result.report.valid).toBe(true);
    expect(result.gcode).toContain("G21 G90"); // header
    expect(result.gcode).toContain("M5\nG0 Z5"); // footer
    expect(result.gcode).toMatch(/G1 F100 X10 Y10/);
    expect(result.gcode).toMatch(/G1 F100 X20 Y0/);
    expect(result.gcode).toMatch(/G1 F100 X30 Y10/);
  });

  it("generates empty document with the laser dialect matching golden file", () => {
    const doc = buildDocument({
      sourceName: "empty.svg",
      sourceUnit: "mm",
      paths: [],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: LASER_MACHINE,
      processProfile: LASER_PROCESS,
    });

    expect(result.gcode).toBe(readGolden("laser-empty"));
  });

  it("generates simple line with the laser dialect matching golden file", () => {
    const doc = buildDocument({
      sourceName: "simple-line.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 10, y: 10 },
            { type: "line", x: 20, y: 20 },
          ],
        },
      ],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: LASER_MACHINE,
      processProfile: LASER_PROCESS,
    });

    expect(result.gcode).toBe(readGolden("laser-simple-line"));
    expect(result.report.valid).toBe(true);
    expect(result.report.penUpAtStart).toBe(true);
    expect(result.report.penUpAtEnd).toBe(true);
    expect(result.report.penUpBeforeTravel).toBe(true);
  });

  it("scales laser cut power to the GRBL S value", () => {
    const doc = buildDocument({
      sourceName: "power.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 0, y: 0 },
            { type: "line", x: 10, y: 10 },
          ],
        },
      ],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: LASER_MACHINE,
      processProfile: { ...LASER_PROCESS, cutPower: 100 },
    });

    expect(result.gcode).toContain("M4 S1000");
  });

  it("generates empty document with the CNC dialect matching golden file", () => {
    const doc = buildDocument({
      sourceName: "empty.svg",
      sourceUnit: "mm",
      paths: [],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: CNC_MACHINE,
      processProfile: CNC_PROCESS,
    });

    expect(result.gcode).toBe(readGolden("cnc-empty"));
  });

  it("generates simple line with the CNC dialect matching golden file", () => {
    const doc = buildDocument({
      sourceName: "simple-line.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 10, y: 10 },
            { type: "line", x: 20, y: 20 },
          ],
        },
      ],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: CNC_MACHINE,
      processProfile: CNC_PROCESS,
    });

    expect(result.gcode).toBe(readGolden("cnc-simple-line"));
    expect(result.report.valid).toBe(true);
    expect(result.report.penUpAtStart).toBe(true);
    expect(result.report.penUpAtEnd).toBe(true);
    expect(result.report.penUpBeforeTravel).toBe(true);
  });

  it("CNC retracts before every travel move and plunges only to cut", () => {
    const doc = buildDocument({
      sourceName: "multi.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 0, y: 0 },
            { type: "line", x: 10, y: 0 },
            { type: "move", x: 20, y: 0 },
            { type: "line", x: 30, y: 0 },
          ],
        },
      ],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: CNC_MACHINE,
      processProfile: CNC_PROCESS,
    });

    expect(result.report.valid).toBe(true);
    // Retracted before the second travel move, after the first cut.
    const retractCount = (result.gcode.match(/G0 Z5/g) ?? []).length;
    expect(retractCount).toBe(3); // initial + before the 2nd travel + final
    const plungeCount = (result.gcode.match(/G1 Z-2/g) ?? []).length;
    expect(plungeCount).toBe(2); // once per cut
  });
});
