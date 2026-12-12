import { describe, expect, it } from "vitest";
import { boundsOf, formatMm, size, toMm } from "./index";

describe("units", () => {
  it("converts inches and CSS pixels to mm", () => {
    expect(toMm(1, "in")).toBeCloseTo(25.4, 10);
    expect(toMm(96, "px")).toBeCloseTo(25.4, 10);
  });

  it("rejects non-finite lengths", () => {
    expect(() => toMm(Number.NaN, "mm")).toThrow(RangeError);
  });

  it("formats mm for display", () => {
    expect(formatMm(120.456)).toBe("120.5 mm");
  });
});

describe("bounds", () => {
  it("computes bounds and size in mm", () => {
    const b = boundsOf([
      { x: 10, y: 5 },
      { x: 110, y: 55 },
    ]);
    expect(b).not.toBeNull();
    expect(size(b!)).toEqual({ width: 100, height: 50 });
  });

  it("returns null for no points", () => {
    expect(boundsOf([])).toBeNull();
  });
});
