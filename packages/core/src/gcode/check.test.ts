import { describe, expect, it } from "vitest";
import { buildDocument } from "../document/document";
import type {
  CncProcessProfile,
  LaserProcessProfile,
  MachineProfile,
  PlotterProcessProfile,
} from "../profiles/schema";
import { checkGCode } from "./check";
import { generateGCode } from "./generator";

const MACHINE: MachineProfile = {
  id: "m1",
  name: "Test",
  type: "plotter",
  controller: "grbl",
  workArea: { width: 100, height: 100 },
  maxFeed: 1000,
  connection: { type: "serial" },
};

const ZAXIS: PlotterProcessProfile = {
  id: "p1",
  machineProfileId: "m1",
  name: "Z",
  penControl: "z-axis",
  penUp: 5,
  penDown: 0,
  dwellMs: 0,
  drawFeed: 100,
  travelFeed: 500,
};

const SERVO: PlotterProcessProfile = { ...ZAXIS, id: "p2", penControl: "servo" };

const LASER_MACHINE: MachineProfile = { ...MACHINE, id: "m2", type: "laser" };

const LASER: LaserProcessProfile = {
  processType: "laser",
  id: "p3",
  machineProfileId: "m2",
  name: "Laser",
  cutPower: 50,
  cutFeed: 100,
  travelFeed: 500,
  dwellMs: 0,
};

const CNC_MACHINE: MachineProfile = { ...MACHINE, id: "m3", type: "cnc", maxFeed: 2000 };

const CNC: CncProcessProfile = {
  processType: "cnc",
  id: "p4",
  machineProfileId: "m3",
  name: "CNC",
  spindleSpeed: 10000,
  retractHeight: 5,
  cutDepth: -2,
  plungeFeed: 100,
  cutFeed: 500,
  travelFeed: 1500,
  dwellMs: 0,
};

function gen(process: PlotterProcessProfile): string {
  const doc = buildDocument({
    sourceName: "line.svg",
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
  return generateGCode({ document: doc, machineProfile: MACHINE, processProfile: process }).gcode;
}

describe("checkGCode", () => {
  it("passes freshly generated Z-axis G-code", () => {
    const report = checkGCode(gen(ZAXIS), MACHINE, ZAXIS);
    expect(report.valid).toBe(true);
    expect(report.penUpAtStart).toBe(true);
    expect(report.penUpBeforeTravel).toBe(true);
    expect(report.penUpAtEnd).toBe(true);
    expect(report.error).toBeUndefined();
  });

  it("passes freshly generated servo G-code", () => {
    const report = checkGCode(gen(SERVO), MACHINE, SERVO);
    expect(report.valid).toBe(true);
    expect(report.penUpAtEnd).toBe(true);
  });

  it("flags a travel with the pen down in the servo dialect", () => {
    // M4 S0 lowers the pen (penDown value), then a rapid travel happens before raising it.
    const gcode = "G21 G90\nF100\nM4 S5\nM4 S0\nG0 F500 X10 Y10\nG1 F100 X20 Y20\nM4 S5\nM5";
    const report = checkGCode(gcode, MACHINE, SERVO);
    expect(report.valid).toBe(false);
    expect(report.penUpBeforeTravel).toBe(false);
  });

  it("flags the servo pen not raised at the end", () => {
    const gcode = "G21 G90\nF100\nM4 S5\nG0 F500 X10 Y10\nM4 S0\nG1 F100 X20 Y20";
    const report = checkGCode(gcode, MACHINE, SERVO);
    expect(report.valid).toBe(false);
    expect(report.penUpAtEnd).toBe(false);
  });

  it("flags geometry outside the work area", () => {
    const gcode =
      "G21 G90\nF100\nG0 Z5\nM5\nG0 F500 X10 Y10\nM3\nG0 Z0\nG1 F100 X200 Y20\nG0 Z5\nM5";
    const report = checkGCode(gcode, MACHINE, ZAXIS);
    expect(report.valid).toBe(false);
    expect(report.error).toMatch(/work area/);
  });

  it("flags a feed above the machine maximum", () => {
    const gcode =
      "G21 G90\nF100\nG0 Z5\nM5\nG0 F9999 X10 Y10\nM3\nG0 Z0\nG1 F100 X20 Y20\nG0 Z5\nM5";
    const report = checkGCode(gcode, MACHINE, ZAXIS);
    expect(report.valid).toBe(false);
    expect(report.error).toMatch(/exceeds the machine maximum/);
  });

  it("flags a travel move with the pen down", () => {
    // Pen is lowered (M3) and then a rapid travel happens before lifting.
    const gcode =
      "G21 G90\nF100\nG0 Z5\nM5\nM3\nG0 Z0\nG0 F500 X10 Y10\nG1 F100 X20 Y20\nG0 Z5\nM5";
    const report = checkGCode(gcode, MACHINE, ZAXIS);
    expect(report.valid).toBe(false);
    expect(report.penUpBeforeTravel).toBe(false);
    expect(report.error).toMatch(/pen down/);
  });

  it("flags the pen not raised at the end", () => {
    // No final M5: the program ends with the pen down.
    const gcode = "G21 G90\nF100\nG0 Z5\nM5\nG0 F500 X10 Y10\nM3\nG0 Z0\nG1 F100 X20 Y20";
    const report = checkGCode(gcode, MACHINE, ZAXIS);
    expect(report.valid).toBe(false);
    expect(report.penUpAtEnd).toBe(false);
    expect(report.error).toMatch(/end of the program/);
  });

  it("warns about a drawing move while the pen is up but does not block", () => {
    // G1 while pen is up (never lowered): an air move. Warning, and penUpAtEnd stays true.
    const gcode = "G21 G90\nF100\nG0 Z5\nM5\nG1 F100 X20 Y20";
    const report = checkGCode(gcode, MACHINE, ZAXIS);
    expect(report.warnings.some((w) => /pen is up/.test(w))).toBe(true);
  });

  it("reports syntax errors as blocking", () => {
    const report = checkGCode("G0 X1 Y1\n@@@ bad line", MACHINE, ZAXIS);
    expect(report.valid).toBe(false);
    expect(report.error).toMatch(/could not be parsed/);
  });

  it("rejects input over the size limit instead of freezing", () => {
    const huge = "G0 X1 Y1\n".repeat(1_000_000); // ~9 MB, over the 8 MB cap
    const report = checkGCode(huge, MACHINE, ZAXIS);
    expect(report.valid).toBe(false);
    expect(report.error).toMatch(/character limit/);
  });

  it("passes freshly generated laser G-code", () => {
    const doc = buildDocument({
      sourceName: "line.svg",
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
    const gcode = generateGCode({
      document: doc,
      machineProfile: LASER_MACHINE,
      processProfile: LASER,
    }).gcode;
    const report = checkGCode(gcode, LASER_MACHINE, LASER);
    expect(report.valid).toBe(true);
    expect(report.penUpAtStart).toBe(true);
    expect(report.penUpBeforeTravel).toBe(true);
    expect(report.penUpAtEnd).toBe(true);
  });

  it("flags a travel move with the laser on", () => {
    const gcode = "G21 G90\nF100\nM5\nM4 S500\nG0 F500 X10 Y10\nG1 F100 X20 Y20\nM5\nM5";
    const report = checkGCode(gcode, LASER_MACHINE, LASER);
    expect(report.valid).toBe(false);
    expect(report.penUpBeforeTravel).toBe(false);
    expect(report.error).toMatch(/laser on/);
  });

  it("flags the laser not off at the end", () => {
    const gcode = "G21 G90\nF100\nM5\nG0 F500 X10 Y10\nM4 S500\nG1 F100 X20 Y20";
    const report = checkGCode(gcode, LASER_MACHINE, LASER);
    expect(report.valid).toBe(false);
    expect(report.penUpAtEnd).toBe(false);
    expect(report.error).toMatch(/end of the program/);
  });

  it("warns about a cutting move while the laser is off but does not block", () => {
    const gcode = "G21 G90\nF100\nM5\nG1 F100 X20 Y20";
    const report = checkGCode(gcode, LASER_MACHINE, LASER);
    expect(report.warnings.some((w) => /laser is off/.test(w))).toBe(true);
  });

  it("passes freshly generated CNC G-code", () => {
    const doc = buildDocument({
      sourceName: "line.svg",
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
    const gcode = generateGCode({
      document: doc,
      machineProfile: CNC_MACHINE,
      processProfile: CNC,
    }).gcode;
    const report = checkGCode(gcode, CNC_MACHINE, CNC);
    expect(report.valid).toBe(true);
    expect(report.penUpAtStart).toBe(true);
    expect(report.penUpBeforeTravel).toBe(true);
    expect(report.penUpAtEnd).toBe(true);
  });

  it("flags a travel move while plunged", () => {
    const gcode =
      "G21 G90\nM3 S10000\nG0 Z5\nG1 Z-2 F100\nG0 F1500 X10 Y10\nG1 F500 X20 Y20\nG0 Z5\nM5";
    const report = checkGCode(gcode, CNC_MACHINE, CNC);
    expect(report.valid).toBe(false);
    expect(report.penUpBeforeTravel).toBe(false);
    expect(report.error).toMatch(/plunged/);
  });

  it("flags the tool not retracted at the end", () => {
    const gcode = "G21 G90\nM3 S10000\nG0 Z5\nG0 F1500 X10 Y10\nG1 Z-2 F100\nG1 F500 X20 Y20";
    const report = checkGCode(gcode, CNC_MACHINE, CNC);
    expect(report.valid).toBe(false);
    expect(report.penUpAtEnd).toBe(false);
    expect(report.error).toMatch(/end of the program/);
  });

  it("warns about a cutting move while retracted but does not block", () => {
    const gcode = "G21 G90\nM3 S10000\nG0 Z5\nG1 F500 X20 Y20";
    const report = checkGCode(gcode, CNC_MACHINE, CNC);
    expect(report.warnings.some((w) => /retracted/.test(w))).toBe(true);
  });
});
