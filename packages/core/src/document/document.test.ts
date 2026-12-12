import { describe, expect, it } from "vitest";
import { buildDocument, computeBounds, hashDocument } from "./document";

describe("buildDocument", () => {
  it("converts coordinates from any supported unit to mm", () => {
    const doc = buildDocument({
      sourceName: "test.svg",
      sourceUnit: "in",
      paths: [
        {
          id: "p1",
          segments: [
            { type: "move", x: 0, y: 0 },
            { type: "line", x: 1, y: 2 },
          ],
        },
      ],
    });
    expect(doc.units).toBe("mm");
    expect(doc.paths[0].segments[1]).toEqual({ type: "line", x: 25.4, y: 50.8 });
  });

  it("defaults a path's layer and keeps px coordinates at 96 dpi", () => {
    const doc = buildDocument({
      sourceName: "test.svg",
      sourceUnit: "px",
      paths: [{ id: "p1", segments: [{ type: "move", x: 96, y: 0 }] }],
    });
    expect(doc.paths[0].layer).toBe("default");
    expect(doc.paths[0].segments[0]).toEqual({ type: "move", x: 25.4, y: 0 });
  });

  it("converts cubic control points too", () => {
    const doc = buildDocument({
      sourceName: "test.svg",
      sourceUnit: "cm",
      paths: [
        {
          id: "p1",
          segments: [{ type: "cubic", x1: 1, y1: 1, x2: 2, y2: 2, x: 3, y: 3 }],
        },
      ],
    });
    expect(doc.paths[0].segments[0]).toEqual({
      type: "cubic",
      x1: 10,
      y1: 10,
      x2: 20,
      y2: 20,
      x: 30,
      y: 30,
    });
  });

  it("generates an id when none is given, and keeps a given one", () => {
    const a = buildDocument({ sourceName: "a.svg", sourceUnit: "mm", paths: [] });
    const b = buildDocument({ id: "fixed-id", sourceName: "b.svg", sourceUnit: "mm", paths: [] });
    expect(a.id).toBeTruthy();
    expect(b.id).toBe("fixed-id");
  });
});

describe("computeBounds", () => {
  it("computes bounds and size across all paths, in mm", () => {
    const doc = buildDocument({
      sourceName: "test.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          segments: [
            { type: "move", x: 10, y: 5 },
            { type: "line", x: 110, y: 55 },
          ],
        },
        { id: "p2", segments: [{ type: "move", x: 0, y: 0 }] },
      ],
    });
    const bounds = computeBounds(doc);
    expect(bounds).toEqual({ minX: 0, minY: 0, maxX: 110, maxY: 55, width: 110, height: 55 });
  });

  it("returns null for a document with no paths", () => {
    const doc = buildDocument({ sourceName: "empty.svg", sourceUnit: "mm", paths: [] });
    expect(computeBounds(doc)).toBeNull();
  });

  it("handles negative coordinates", () => {
    const doc = buildDocument({
      sourceName: "test.svg",
      sourceUnit: "mm",
      paths: [
        {
          id: "p1",
          segments: [
            { type: "move", x: -20, y: -10 },
            { type: "line", x: 5, y: 15 },
          ],
        },
      ],
    });
    const bounds = computeBounds(doc);
    expect(bounds).toEqual({ minX: -20, minY: -10, maxX: 5, maxY: 15, width: 25, height: 25 });
  });
});

describe("hashDocument", () => {
  const base = {
    sourceName: "a.svg",
    sourceUnit: "mm" as const,
    paths: [{ id: "p1", segments: [{ type: "move" as const, x: 1, y: 2 }] }],
  };

  it("hashes identically for two documents with the same geometry", () => {
    const docA = buildDocument({ ...base, id: "id-a" });
    const docB = buildDocument({ ...base, id: "id-b" });
    expect(hashDocument(docA)).toBe(hashDocument(docB));
  });

  it("changes the hash when a coordinate changes", () => {
    const docA = buildDocument(base);
    const docB = buildDocument({
      ...base,
      paths: [{ id: "p1", segments: [{ type: "move", x: 1.0001, y: 2 }] }],
    });
    expect(hashDocument(docA)).not.toBe(hashDocument(docB));
  });

  it("changes the hash when a path or layer changes", () => {
    const docA = buildDocument(base);
    const docB = buildDocument({
      ...base,
      paths: [{ id: "p1", layer: "cut", segments: [{ type: "move", x: 1, y: 2 }] }],
    });
    const docC = buildDocument({
      ...base,
      paths: [
        { id: "p1", segments: [{ type: "move", x: 1, y: 2 }] },
        { id: "p2", segments: [{ type: "line", x: 3, y: 4 }] },
      ],
    });
    expect(hashDocument(docA)).not.toBe(hashDocument(docB));
    expect(hashDocument(docA)).not.toBe(hashDocument(docC));
  });

  it("is stable across repeated calls on the same document", () => {
    const doc = buildDocument(base);
    expect(hashDocument(doc)).toBe(hashDocument(doc));
  });
});
