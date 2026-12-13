import { describe, expect, it } from "vitest";
import { buildDocument } from "../document/document";
import type { MachineProfile, PlotterProcessProfile } from "../profiles/schema";
import { formatNumber, generateGCode } from "./generator";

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

describe("formatNumber", () => {
  it("formats integers without decimal places", () => {
    expect(formatNumber(10)).toBe("10");
    expect(formatNumber(100)).toBe("100");
  });

  it("formats decimals with up to 3 places", () => {
    expect(formatNumber(10.5)).toBe("10.5");
    expect(formatNumber(10.123)).toBe("10.123");
  });

  it("rounds to 3 decimal places", () => {
    expect(formatNumber(10.1234)).toBe("10.123");
    expect(formatNumber(10.1235)).toBe("10.124");
  });

  it("strips trailing zeros", () => {
    expect(formatNumber(10.1)).toBe("10.1");
    expect(formatNumber(10.0)).toBe("10");
  });
});

describe("generateGCode", () => {
  it("handles empty documents", () => {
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

    expect(result.report.valid).toBe(true);
    expect(result.report.penUpAtStart).toBe(true);
    expect(result.report.penUpAtEnd).toBe(true);
    expect(result.gcode).toContain("G21");
    expect(result.gcode).toContain("G90");
  });

  it("generates Z-axis dialect correctly", () => {
    const doc = buildDocument({
      sourceName: "simple.svg",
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

    expect(result.report.valid).toBe(true);
    expect(result.report.penUpAtStart).toBe(true);
    expect(result.report.penUpAtEnd).toBe(true);
    expect(result.report.penUpBeforeTravel).toBe(true);

    // Z-axis specific: should use M3/M5 and Z movements
    expect(result.gcode).toContain("M3");
    expect(result.gcode).toContain("M5");
    expect(result.gcode).toContain("Z5");
    expect(result.gcode).toContain("Z0");
  });

  it("generates servo dialect correctly", () => {
    const doc = buildDocument({
      sourceName: "simple.svg",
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

    expect(result.report.valid).toBe(true);
    expect(result.report.penUpAtStart).toBe(true);
    expect(result.report.penUpAtEnd).toBe(true);

    // Servo specific: should use M4 with S values
    expect(result.gcode).toContain("M4 S");
    expect(result.gcode).toContain("M5");
  });

  it("detects out-of-bounds geometry", () => {
    const doc = buildDocument({
      sourceName: "oob.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 0, y: 0 },
            { type: "line", x: 150, y: 150 }, // exceeds 100x100 bounds
          ],
        },
      ],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: DEFAULT_MACHINE,
      processProfile: ZAXIS_PROCESS,
    });

    expect(result.report.valid).toBe(false);
    expect(result.report.error).toContain("out of bounds");
    expect(result.gcode).toBe("");
  });

  it("detects negative coordinate out-of-bounds", () => {
    const doc = buildDocument({
      sourceName: "oob.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: -10, y: 10 },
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

    expect(result.report.valid).toBe(false);
    expect(result.report.error).toContain("out of bounds");
  });

  it("generates deterministic output", () => {
    const doc = buildDocument({
      sourceName: "test.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 10, y: 10 },
            { type: "line", x: 20, y: 20 },
            { type: "line", x: 30, y: 10 },
          ],
        },
      ],
    });

    const result1 = generateGCode({
      document: doc,
      machineProfile: DEFAULT_MACHINE,
      processProfile: ZAXIS_PROCESS,
    });

    const result2 = generateGCode({
      document: doc,
      machineProfile: DEFAULT_MACHINE,
      processProfile: ZAXIS_PROCESS,
    });

    expect(result1.gcode).toBe(result2.gcode);
  });

  it("handles multiple paths", () => {
    const doc = buildDocument({
      sourceName: "multi.svg",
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
        {
          id: "p2",
          layer: "default",
          segments: [
            { type: "move", x: 30, y: 30 },
            { type: "line", x: 40, y: 40 },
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
    expect(result.gcode).toContain("X20 Y20");
    expect(result.gcode).toContain("X30 Y30");
    expect(result.gcode).toContain("X40 Y40");
  });

  it("flattens cubic curves into line segments", () => {
    const doc = buildDocument({
      sourceName: "cubic.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 0, y: 0 },
            {
              // Curved path: control points create a bend
              type: "cubic",
              x1: 25,
              y1: 0,
              x2: 25,
              y2: 25,
              x: 0,
              y: 25,
            },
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
    // Should have multiple G1 lines (flattened curve segments)
    const g1Count = (result.gcode.match(/G1/g) || []).length;
    expect(g1Count).toBeGreaterThanOrEqual(1);
    // Verify pen is down during curve
    expect(result.gcode).toContain("M3");
  });

  it("includes feed rate in generated commands", () => {
    const doc = buildDocument({
      sourceName: "test.svg",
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

    expect(result.gcode).toContain("F100"); // drawFeed
    expect(result.gcode).toContain("F500"); // travelFeed
  });

  it("includes dwell commands when specified", () => {
    const processWithDwell: PlotterProcessProfile = {
      ...ZAXIS_PROCESS,
      dwellMs: 100,
    };

    const doc = buildDocument({
      sourceName: "test.svg",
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
      processProfile: processWithDwell,
    });

    expect(result.gcode).toContain("G04 P0.1"); // dwell 100ms
  });

  it("maintains pen-up state through travel moves", () => {
    const doc = buildDocument({
      sourceName: "test.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 10, y: 10 },
            { type: "line", x: 20, y: 20 },
            { type: "move", x: 50, y: 50 }, // Travel with pen up
            { type: "line", x: 60, y: 60 },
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
    // Pen should be up at the travel move (move segment)
    const lines = result.gcode.split("\n");
    const moveIndex = lines.findIndex((l) => l.includes("X50 Y50"));
    expect(moveIndex).toBeGreaterThan(-1);
    // Before the move, there should be a pen-up command
    const penUpBefore = lines
      .slice(0, moveIndex)
      .some((l) => l.includes("M5") || l.includes("M4 S5"));
    expect(penUpBefore).toBe(true);
  });

  it("generates valid G-code for single point", () => {
    const doc = buildDocument({
      sourceName: "point.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [{ type: "move", x: 10, y: 10 }],
        },
      ],
    });

    const result = generateGCode({
      document: doc,
      machineProfile: DEFAULT_MACHINE,
      processProfile: ZAXIS_PROCESS,
    });

    expect(result.report.valid).toBe(true);
    expect(result.report.penUpAtStart).toBe(true);
    expect(result.report.penUpAtEnd).toBe(true);
  });

  it("generates G-code with correct header format", () => {
    const doc = buildDocument({
      sourceName: "test.svg",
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

    const lines = result.gcode.split("\n");
    expect(lines[0]).toContain("G21"); // metric
    expect(lines[0]).toContain("G90"); // absolute
  });
});

describe("generateGCode profile validation", () => {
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

  it("rejects an invalid machine profile without emitting G-code", () => {
    const result = generateGCode({
      document: doc,
      machineProfile: { ...DEFAULT_MACHINE, name: "", maxFeed: 1000 },
      processProfile: ZAXIS_PROCESS,
    });
    expect(result.report.valid).toBe(false);
    expect(result.gcode).toBe("");
    expect(result.report.error).toContain("machine profile");
  });

  it("rejects an invalid process profile without emitting G-code", () => {
    const result = generateGCode({
      document: doc,
      machineProfile: DEFAULT_MACHINE,
      processProfile: { ...ZAXIS_PROCESS, drawFeed: 0 },
    });
    expect(result.report.valid).toBe(false);
    expect(result.gcode).toBe("");
    expect(result.report.error).toContain("process profile");
  });

  it("rejects a draw feed that exceeds the machine max feed", () => {
    const result = generateGCode({
      document: doc,
      machineProfile: { ...DEFAULT_MACHINE, maxFeed: 300 },
      processProfile: { ...ZAXIS_PROCESS, drawFeed: 400, travelFeed: 200 },
    });
    expect(result.report.valid).toBe(false);
    expect(result.gcode).toBe("");
    expect(result.report.error).toContain("exceeds machine max feed");
  });

  it("rejects a travel feed that exceeds the machine max feed", () => {
    const result = generateGCode({
      document: doc,
      machineProfile: { ...DEFAULT_MACHINE, maxFeed: 300 },
      processProfile: { ...ZAXIS_PROCESS, drawFeed: 100, travelFeed: 500 },
    });
    expect(result.report.valid).toBe(false);
    expect(result.gcode).toBe("");
    expect(result.report.error).toContain("exceeds machine max feed");
  });

  it("accepts feeds equal to the machine max feed", () => {
    const result = generateGCode({
      document: doc,
      machineProfile: { ...DEFAULT_MACHINE, maxFeed: 500 },
      processProfile: { ...ZAXIS_PROCESS, drawFeed: 500, travelFeed: 500 },
    });
    expect(result.report.valid).toBe(true);
  });
});

describe("generateGCode cubic flattening", () => {
  it("terminates on an extreme cubic curve without stack overflow", () => {
    // A curve with far-flung control points forces deep subdivision; the depth
    // cap must keep it bounded and finite.
    const doc = buildDocument({
      sourceName: "curve.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          layer: "default",
          segments: [
            { type: "move", x: 0, y: 0 },
            { type: "cubic", x1: 100, y1: 0, x2: 0, y2: 100, x: 100, y: 100 },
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
    // Deterministic and bounded: the curve flattens to a finite set of G1 moves.
    const drawMoves = result.gcode.split("\n").filter((l) => l.startsWith("G1"));
    expect(drawMoves.length).toBeGreaterThan(0);
    expect(drawMoves.length).toBeLessThan(5000);
  });
});
