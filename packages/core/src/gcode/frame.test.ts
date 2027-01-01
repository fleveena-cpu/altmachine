import { describe, expect, it } from "vitest";
import { frameBoxLines, jobBoundsFromGCode, toolSafeLines } from "./frame";
import type {
  CncProcessProfile,
  LaserProcessProfile,
  PlotterProcessProfile,
} from "../profiles/schema";

const plotterZ: PlotterProcessProfile = {
  id: "p1",
  machineProfileId: "m1",
  name: "Z plotter",
  penControl: "z-axis",
  penUp: 5,
  penDown: 0,
  dwellMs: 0,
  drawFeed: 1000,
  travelFeed: 2000,
};

const plotterServo: PlotterProcessProfile = { ...plotterZ, penControl: "servo", penUp: 90 };

const laser: LaserProcessProfile = {
  processType: "laser",
  id: "l1",
  machineProfileId: "m1",
  name: "Laser",
  cutPower: 80,
  cutFeed: 800,
  travelFeed: 2000,
  dwellMs: 0,
};

const cnc: CncProcessProfile = {
  processType: "cnc",
  id: "c1",
  machineProfileId: "m1",
  name: "CNC",
  spindleSpeed: 10000,
  retractHeight: 5,
  cutDepth: -1,
  plungeFeed: 200,
  cutFeed: 600,
  travelFeed: 2000,
  dwellMs: 0,
};

describe("jobBoundsFromGCode", () => {
  it("returns the XY extent of the geometry, excluding the start origin", () => {
    // Drawing sits at X10..60, Y10..40; the rapid from the origin to the first point must not pull
    // the box down to (0,0).
    const gcode = ["G21 G90", "G0 X10 Y10", "G1 X60 Y10", "G1 X60 Y40", "G1 X10 Y40"].join("\n");
    expect(jobBoundsFromGCode(gcode)).toEqual({ minX: 10, minY: 10, maxX: 60, maxY: 40 });
  });

  it("honours relative moves (G91) when computing bounds", () => {
    const gcode = ["G21 G91", "G0 X10 Y10", "G1 X5 Y0", "G1 X0 Y5"].join("\n");
    // Absolute positions: (10,10) -> (15,10) -> (15,15).
    expect(jobBoundsFromGCode(gcode)).toEqual({ minX: 10, minY: 10, maxX: 15, maxY: 15 });
  });

  it("returns null when the G-code has no planar motion", () => {
    expect(jobBoundsFromGCode("G21 G90\nG0 Z5\nM5")).toBeNull();
    expect(jobBoundsFromGCode("")).toBeNull();
  });
});

describe("toolSafeLines", () => {
  it("raises the pen and stops the spindle for a z-axis plotter", () => {
    expect(toolSafeLines(plotterZ)).toEqual(["G0 Z5", "M5"]);
  });

  it("sets the pen-up angle for a servo plotter", () => {
    expect(toolSafeLines(plotterServo)).toEqual(["M4 S90"]);
  });

  it("turns the laser off", () => {
    expect(toolSafeLines(laser)).toEqual(["M5"]);
  });

  it("retracts Z and stops the spindle for CNC", () => {
    expect(toolSafeLines(cnc)).toEqual(["G0 Z5", "M5"]);
  });
});

describe("frameBoxLines", () => {
  const bounds = { minX: 10, minY: 10, maxX: 60, maxY: 40 };

  it("makes the tool safe, then traces the four corners and returns to the first", () => {
    expect(frameBoxLines(plotterZ, bounds, 500)).toEqual([
      "G0 Z5",
      "M5",
      "$J=G90 G21 X10 Y10 F500",
      "$J=G90 G21 X60 Y10 F500",
      "$J=G90 G21 X60 Y40 F500",
      "$J=G90 G21 X10 Y40 F500",
      "$J=G90 G21 X10 Y10 F500",
    ]);
  });

  it("uses the safe-tool lines of the given process type", () => {
    const lines = frameBoxLines(laser, bounds, 500);
    expect(lines[0]).toBe("M5");
    expect(lines.slice(1)).toEqual([
      "$J=G90 G21 X10 Y10 F500",
      "$J=G90 G21 X60 Y10 F500",
      "$J=G90 G21 X60 Y40 F500",
      "$J=G90 G21 X10 Y40 F500",
      "$J=G90 G21 X10 Y10 F500",
    ]);
  });
});
