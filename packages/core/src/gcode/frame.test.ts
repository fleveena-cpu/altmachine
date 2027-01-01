import { describe, expect, it } from "vitest";
import { frameBoxLines, jobBoundsFromGCode, toolSafeState } from "./frame";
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

describe("toolSafeState", () => {
  it("lifts the pen (safe Z) and stops the spindle for a z-axis plotter", () => {
    expect(toolSafeState(plotterZ)).toEqual({ commands: ["M5"], safeZ: 5 });
  });

  it("sets the pen-up angle and has no Z to lift for a servo plotter", () => {
    expect(toolSafeState(plotterServo)).toEqual({ commands: ["M4 S90"], safeZ: null });
  });

  it("turns the laser off and has no Z to lift", () => {
    expect(toolSafeState(laser)).toEqual({ commands: ["M5"], safeZ: null });
  });

  it("retracts Z and stops the spindle for CNC", () => {
    expect(toolSafeState(cnc)).toEqual({ commands: ["M5"], safeZ: 5 });
  });
});

describe("frameBoxLines", () => {
  const bounds = { minX: 10, minY: 10, maxX: 60, maxY: 40 };

  it("lifts Z with an absolute jog, stops the spindle, then traces the corners back to the first", () => {
    expect(frameBoxLines(plotterZ, bounds, 500)).toEqual([
      "$J=G90 G21 Z5 F500",
      "M5",
      "$J=G90 G21 X10 Y10 F500",
      "$J=G90 G21 X60 Y10 F500",
      "$J=G90 G21 X60 Y40 F500",
      "$J=G90 G21 X10 Y40 F500",
      "$J=G90 G21 X10 Y10 F500",
    ]);
  });

  it("omits the Z-lift jog for a tool with no Z (laser), keeping just the safe command", () => {
    expect(frameBoxLines(laser, bounds, 500)).toEqual([
      "M5",
      "$J=G90 G21 X10 Y10 F500",
      "$J=G90 G21 X60 Y10 F500",
      "$J=G90 G21 X60 Y40 F500",
      "$J=G90 G21 X10 Y40 F500",
      "$J=G90 G21 X10 Y10 F500",
    ]);
  });

  it("uses an absolute jog for the Z retract so it clears regardless of G90/G91 state (CNC)", () => {
    expect(frameBoxLines(cnc, bounds, 500)[0]).toBe("$J=G90 G21 Z5 F500");
  });
});
