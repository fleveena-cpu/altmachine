import { describe, expect, it } from "vitest";
import {
  validateMachineProfile,
  validatePlotterProcessProfile,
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
