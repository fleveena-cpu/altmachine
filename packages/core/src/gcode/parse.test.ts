import { describe, expect, it } from "vitest";
import { buildDocument } from "../document/document";
import type { MachineProfile, PlotterProcessProfile } from "../profiles/schema";
import { generateGCode } from "./generator";
import { parseGCode } from "./parse";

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

describe("parseGCode", () => {
  it("extracts travel and draw moves from generated G-code", () => {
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
    const { gcode } = generateGCode({
      document: doc,
      machineProfile: MACHINE,
      processProfile: ZAXIS,
    });
    const { moves, errors } = parseGCode(gcode);
    expect(errors).toEqual([]);

    const travels = moves.filter((m) => m.kind === "travel");
    const draws = moves.filter((m) => m.kind === "draw");
    expect(travels[0].to).toEqual({ x: 10, y: 10 });
    expect(draws[0].from).toEqual({ x: 10, y: 10 });
    expect(draws[0].to).toEqual({ x: 20, y: 20 });
  });

  it("honours G91 relative moves", () => {
    const { moves } = parseGCode("G21 G91\nG0 X10 Y0\nG1 X5 Y5");
    expect(moves[0].to).toEqual({ x: 10, y: 0 });
    expect(moves[1].to).toEqual({ x: 15, y: 5 });
  });

  it("ignores Z-only moves (no planar motion)", () => {
    const { moves } = parseGCode("G90\nG0 Z5\nM5");
    expect(moves).toHaveLength(0);
  });

  it("reports malformed tokens without throwing", () => {
    const parseBad = () => parseGCode("G0 X1Y\nG1 @@@ X2 Y2");
    expect(parseBad).not.toThrow();
    const { errors } = parseBad();
    expect(errors.length).toBeGreaterThan(0);
  });

  it("strips comments", () => {
    const { moves, errors } = parseGCode("G90 ; absolute\nG0 X10 Y10 (rapid)\nG1 X20 Y20");
    expect(errors).toEqual([]);
    expect(moves).toHaveLength(2);
  });
});
