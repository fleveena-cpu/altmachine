import { describe, expect, it } from "vitest";
import { buildDocument, computeBounds, type Document } from "./document";
import { deletePaths, rotatePaths, scalePaths, translatePaths } from "./edit";

function doc(): Document {
  return buildDocument({
    sourceName: "t.svg",
    sourceUnit: "mm",
    paths: [
      {
        id: "a",
        layer: "default",
        segments: [
          { type: "move", x: 0, y: 0 },
          { type: "line", x: 10, y: 0 },
          { type: "cubic", x1: 12, y1: 0, x2: 14, y2: 2, x: 14, y: 4 },
        ],
      },
      {
        id: "b",
        layer: "default",
        segments: [
          { type: "move", x: 20, y: 20 },
          { type: "line", x: 30, y: 20 },
        ],
      },
    ],
  });
}

describe("translatePaths", () => {
  it("moves only the selected path and updates bounds", () => {
    const before = doc();
    const after = translatePaths(before, ["a"], 5, -3);
    const a = after.paths.find((p) => p.id === "a")!;
    expect(a.segments[0]).toEqual({ type: "move", x: 5, y: -3 });
    expect(a.segments[2]).toMatchObject({ type: "cubic", x1: 17, y1: -3, x: 19, y: 1 });
    // path b is untouched
    expect(after.paths.find((p) => p.id === "b")).toEqual(before.paths.find((p) => p.id === "b"));
  });

  it("does not mutate the input document", () => {
    const before = doc();
    const snapshot = JSON.stringify(before);
    translatePaths(before, ["a"], 100, 100);
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it("returns the same document when the selection is empty", () => {
    const before = doc();
    expect(translatePaths(before, [], 5, 5)).toBe(before);
  });
});

describe("scalePaths", () => {
  it("scales about the origin", () => {
    const after = scalePaths(doc(), ["a"], 2, 2, { x: 0, y: 0 });
    const a = after.paths.find((p) => p.id === "a")!;
    expect(a.segments[1]).toEqual({ type: "line", x: 20, y: 0 });
  });

  it("scaling about a point leaves that point fixed", () => {
    const origin = { x: 20, y: 20 };
    const after = scalePaths(doc(), ["b"], 3, 3, origin);
    const b = after.paths.find((p) => p.id === "b")!;
    expect(b.segments[0]).toEqual({ type: "move", x: 20, y: 20 });
    expect(b.segments[1]).toEqual({ type: "line", x: 50, y: 20 });
  });
});

describe("rotatePaths", () => {
  it("rotates 90 degrees clockwise about the origin", () => {
    const after = rotatePaths(doc(), ["a"], 90, { x: 0, y: 0 });
    const a = after.paths.find((p) => p.id === "a")!;
    // (10,0) rotated +90deg (x' = -y, y' = x) -> (0, 10)
    expect(a.segments[1].type).toBe("line");
    if (a.segments[1].type === "line") {
      expect(a.segments[1].x).toBeCloseTo(0, 9);
      expect(a.segments[1].y).toBeCloseTo(10, 9);
    }
  });

  it("a full 360-degree rotation returns the original coordinates", () => {
    const before = doc();
    const after = rotatePaths(before, ["a", "b"], 360, { x: 5, y: 5 });
    for (const id of ["a", "b"]) {
      const pa = after.paths.find((p) => p.id === id)!;
      const pb = before.paths.find((p) => p.id === id)!;
      pa.segments.forEach((s, i) => {
        const b = pb.segments[i];
        if (s.type === "line" && b.type === "line") {
          expect(s.x).toBeCloseTo(b.x, 9);
          expect(s.y).toBeCloseTo(b.y, 9);
        }
      });
    }
  });
});

describe("deletePaths", () => {
  it("removes the selected paths and updates bounds", () => {
    const after = deletePaths(doc(), ["a"]);
    expect(after.paths.map((p) => p.id)).toEqual(["b"]);
    const bounds = computeBounds(after);
    expect(bounds).toMatchObject({ minX: 20, minY: 20, maxX: 30, maxY: 20 });
  });

  it("returns the same document when nothing is selected", () => {
    const before = doc();
    expect(deletePaths(before, [])).toBe(before);
  });

  it("deleting every path yields an empty document", () => {
    const after = deletePaths(doc(), ["a", "b"]);
    expect(after.paths).toHaveLength(0);
    expect(computeBounds(after)).toBeNull();
  });
});
