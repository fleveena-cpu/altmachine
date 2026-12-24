import { describe, expect, it } from "vitest";
import {
  isCncProcessProfile,
  isLaserProcessProfile,
  validateCncProcessProfile,
  validateLaserProcessProfile,
  validateMachineProfile,
  validatePlotterProcessProfile,
  type CncProcessProfile,
  type LaserProcessProfile,
  type MachineProfile,
  type PlotterProcessProfile,
} from "./schema";

describe("validateMachineProfile", () => {
  const validProfile: MachineProfile = {
    id: "m1",
    name: "Test Machine",
    type: "plotter",
    controller: "grbl",
    workArea: { width: 100, height: 100 },
    maxFeed: 1000,
    connection: { type: "serial", port: "COM1", baudRate: 115200 },
  };

  it("accepts a valid profile", () => {
    const errors = validateMachineProfile(validProfile);
    expect(errors).toHaveLength(0);
  });

  it("rejects a profile with empty name", () => {
    const profile = { ...validProfile, name: "" };
    const errors = validateMachineProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "name",
        message: expect.any(String),
      }),
    );
  });

  it("rejects negative work area width", () => {
    const profile = {
      ...validProfile,
      workArea: { width: -100, height: 100 },
    };
    const errors = validateMachineProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "workArea",
        message: expect.stringContaining("positive"),
      }),
    );
  });

  it("rejects zero work area height", () => {
    const profile = {
      ...validProfile,
      workArea: { width: 100, height: 0 },
    };
    const errors = validateMachineProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "workArea",
        message: expect.stringContaining("positive"),
      }),
    );
  });

  it("rejects negative max feed", () => {
    const profile = { ...validProfile, maxFeed: -1000 };
    const errors = validateMachineProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "maxFeed",
        message: expect.stringContaining("positive"),
      }),
    );
  });
});

describe("validatePlotterProcessProfile", () => {
  const validProfile: PlotterProcessProfile = {
    id: "p1",
    machineProfileId: "m1",
    name: "Test Process",
    penControl: "z-axis",
    penUp: 5,
    penDown: 0,
    dwellMs: 100,
    drawFeed: 100,
    travelFeed: 500,
  };

  it("accepts a valid profile", () => {
    const errors = validatePlotterProcessProfile(validProfile);
    expect(errors).toHaveLength(0);
  });

  it("rejects empty name", () => {
    const profile = { ...validProfile, name: "" };
    const errors = validatePlotterProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "name",
        message: expect.any(String),
      }),
    );
  });

  it("rejects zero draw feed", () => {
    const profile = { ...validProfile, drawFeed: 0 };
    const errors = validatePlotterProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "drawFeed",
        message: expect.stringContaining("positive"),
      }),
    );
  });

  it("rejects negative travel feed", () => {
    const profile = { ...validProfile, travelFeed: -500 };
    const errors = validatePlotterProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "travelFeed",
        message: expect.stringContaining("positive"),
      }),
    );
  });

  it("rejects negative dwell", () => {
    const profile = { ...validProfile, dwellMs: -10 };
    const errors = validatePlotterProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "dwellMs",
        message: expect.stringContaining("not be negative"),
      }),
    );
  });
});

describe("validateLaserProcessProfile", () => {
  const validProfile: LaserProcessProfile = {
    processType: "laser",
    id: "p1",
    machineProfileId: "m1",
    name: "Test Laser Process",
    cutPower: 50,
    cutFeed: 100,
    travelFeed: 500,
    dwellMs: 0,
  };

  it("accepts a valid profile", () => {
    const errors = validateLaserProcessProfile(validProfile);
    expect(errors).toHaveLength(0);
  });

  it("rejects empty name", () => {
    const profile = { ...validProfile, name: "" };
    const errors = validateLaserProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({ field: "name", message: expect.any(String) }),
    );
  });

  it("rejects zero cut power", () => {
    const profile = { ...validProfile, cutPower: 0 };
    const errors = validateLaserProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({ field: "cutPower", message: expect.stringContaining("0 and 100") }),
    );
  });

  it("rejects cut power over 100", () => {
    const profile = { ...validProfile, cutPower: 150 };
    const errors = validateLaserProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({ field: "cutPower", message: expect.stringContaining("0 and 100") }),
    );
  });

  it("rejects zero cut feed", () => {
    const profile = { ...validProfile, cutFeed: 0 };
    const errors = validateLaserProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({ field: "cutFeed", message: expect.stringContaining("positive") }),
    );
  });

  it("rejects negative travel feed", () => {
    const profile = { ...validProfile, travelFeed: -500 };
    const errors = validateLaserProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "travelFeed",
        message: expect.stringContaining("positive"),
      }),
    );
  });

  it("rejects negative dwell", () => {
    const profile = { ...validProfile, dwellMs: -10 };
    const errors = validateLaserProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "dwellMs",
        message: expect.stringContaining("not be negative"),
      }),
    );
  });
});

describe("isLaserProcessProfile", () => {
  it("narrows a laser profile", () => {
    const laser: LaserProcessProfile = {
      processType: "laser",
      id: "p1",
      machineProfileId: "m1",
      name: "Laser",
      cutPower: 50,
      cutFeed: 100,
      travelFeed: 500,
      dwellMs: 0,
    };
    expect(isLaserProcessProfile(laser)).toBe(true);
  });

  it("does not narrow a plotter profile", () => {
    const plotter: PlotterProcessProfile = {
      id: "p1",
      machineProfileId: "m1",
      name: "Plotter",
      penControl: "z-axis",
      penUp: 5,
      penDown: 0,
      dwellMs: 0,
      drawFeed: 100,
      travelFeed: 500,
    };
    expect(isLaserProcessProfile(plotter)).toBe(false);
  });
});

describe("validateCncProcessProfile", () => {
  const validProfile: CncProcessProfile = {
    processType: "cnc",
    id: "p1",
    machineProfileId: "m1",
    name: "Test CNC Process",
    spindleSpeed: 10000,
    retractHeight: 5,
    cutDepth: -2,
    plungeFeed: 100,
    cutFeed: 500,
    travelFeed: 1500,
    dwellMs: 0,
  };

  it("accepts a valid profile", () => {
    const errors = validateCncProcessProfile(validProfile);
    expect(errors).toHaveLength(0);
  });

  it("rejects empty name", () => {
    const profile = { ...validProfile, name: "" };
    const errors = validateCncProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({ field: "name", message: expect.any(String) }),
    );
  });

  it("rejects zero spindle speed", () => {
    const profile = { ...validProfile, spindleSpeed: 0 };
    const errors = validateCncProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "spindleSpeed",
        message: expect.stringContaining("positive"),
      }),
    );
  });

  it("rejects a retract height at or below the cut depth", () => {
    const profile = { ...validProfile, retractHeight: -2, cutDepth: -2 };
    const errors = validateCncProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "retractHeight",
        message: expect.stringContaining("above"),
      }),
    );
  });

  it("rejects zero plunge feed", () => {
    const profile = { ...validProfile, plungeFeed: 0 };
    const errors = validateCncProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "plungeFeed",
        message: expect.stringContaining("positive"),
      }),
    );
  });

  it("rejects zero cut feed", () => {
    const profile = { ...validProfile, cutFeed: 0 };
    const errors = validateCncProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({ field: "cutFeed", message: expect.stringContaining("positive") }),
    );
  });

  it("rejects negative travel feed", () => {
    const profile = { ...validProfile, travelFeed: -500 };
    const errors = validateCncProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "travelFeed",
        message: expect.stringContaining("positive"),
      }),
    );
  });

  it("rejects negative dwell", () => {
    const profile = { ...validProfile, dwellMs: -10 };
    const errors = validateCncProcessProfile(profile);
    expect(errors).toContainEqual(
      expect.objectContaining({
        field: "dwellMs",
        message: expect.stringContaining("not be negative"),
      }),
    );
  });
});

describe("isCncProcessProfile", () => {
  it("narrows a CNC profile", () => {
    const cnc: CncProcessProfile = {
      processType: "cnc",
      id: "p1",
      machineProfileId: "m1",
      name: "CNC",
      spindleSpeed: 10000,
      retractHeight: 5,
      cutDepth: -2,
      plungeFeed: 100,
      cutFeed: 500,
      travelFeed: 1500,
      dwellMs: 0,
    };
    expect(isCncProcessProfile(cnc)).toBe(true);
  });

  it("does not narrow a plotter profile", () => {
    const plotter: PlotterProcessProfile = {
      id: "p1",
      machineProfileId: "m1",
      name: "Plotter",
      penControl: "z-axis",
      penUp: 5,
      penDown: 0,
      dwellMs: 0,
      drawFeed: 100,
      travelFeed: 500,
    };
    expect(isCncProcessProfile(plotter)).toBe(false);
  });
});
