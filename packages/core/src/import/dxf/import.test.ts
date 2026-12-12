import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { importDxf } from "./import";
import {
  MAX_DXF_SOURCE_LENGTH,
  MAX_ENTITY_COUNT,
  MAX_INSERT_DEPTH,
  MAX_SPLINE_POINTS,
} from "./limits";

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = resolve(here, "../../../../../fixtures/dxf");

function readFixture(name: string): string {
  return readFileSync(resolve(fixturesDir, name), "utf8");
}

describe("importDxf", () => {
  it("converts LINE, LWPOLYLINE, ARC, CIRCLE and SPLINE entities to mm using $INSUNITS", () => {
    const source = readFixture("mixed-entities-mm.dxf");
    const result = importDxf(source, "mixed-entities-mm.dxf");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.report.unit).toBe("mm");
    expect(result.report.assumedMm).toBe(false);
    expect(result.document.units).toBe("mm");
    // LINE, LWPOLYLINE, CIRCLE, ARC, SPLINE => 5 paths.
    expect(result.document.paths).toHaveLength(5);

    const line = result.document.paths.find((p) => p.id.startsWith("dxf-line"));
    expect(line?.segments).toEqual([
      { type: "move", x: 0, y: 0 },
      { type: "line", x: 10, y: 0 },
    ]);

    const circle = result.document.paths.find((p) => p.id.startsWith("dxf-circle"));
    expect(circle?.segments[0]).toEqual({ type: "move", x: 55, y: 50 });
    expect(circle?.segments).toHaveLength(5); // move + 4 cubic quadrants

    const arc = result.document.paths.find((p) => p.id.startsWith("dxf-arc"));
    expect(arc?.segments[0].type).toBe("move");
    expect(arc?.segments).toHaveLength(2); // move + 1 cubic (90 degree sweep)

    const spline = result.document.paths.find((p) => p.id.startsWith("dxf-spline"));
    expect(spline).toBeDefined();
    expect(result.report.skipped.some((s) => s.entityType === "SPLINE")).toBe(true);
  });

  it("converts inch coordinates to mm using $INSUNITS = 1", () => {
    const source = readFixture("line-inches.dxf");
    const result = importDxf(source, "line-inches.dxf");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.report.unit).toBe("in");
    expect(result.report.assumedMm).toBe(false);
    expect(result.document.paths[0].segments[1]).toEqual({ type: "line", x: 25.4, y: 0 });
  });

  it("assumes mm and reports it when $INSUNITS is 0 (unspecified)", () => {
    const source = readFixture("line-unknown-units.dxf");
    const result = importDxf(source, "line-unknown-units.dxf");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.report.unit).toBe("mm");
    expect(result.report.assumedMm).toBe(true);
    expect(result.document.paths[0].segments[1]).toEqual({ type: "line", x: 1, y: 0 });
  });

  it("assumes mm and reports it when $INSUNITS is missing entirely", () => {
    const source = readFixture("line-no-units.dxf");
    const result = importDxf(source, "line-no-units.dxf");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.report.unit).toBe("mm");
    expect(result.report.assumedMm).toBe(true);
  });

  it("returns a typed error for malformed DXF instead of throwing", () => {
    const source = readFixture("malformed.dxf");
    expect(() => importDxf(source, "malformed.dxf")).not.toThrow();
    const result = importDxf(source, "malformed.dxf");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("MALFORMED");
  });

  it("rejects empty input", () => {
    const result = importDxf("", "empty.dxf");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("EMPTY");
  });

  it("rejects input larger than the size limit without parsing it", () => {
    const oversized = "0\n".repeat(Math.ceil(MAX_DXF_SOURCE_LENGTH / 2) + 10);
    const result = importDxf(oversized, "oversized.dxf");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("TOO_LARGE");
  });

  it("rejects a DXF with more entities than the limit", () => {
    const header = "0\nSECTION\n2\nENTITIES\n";
    const oneLine = "0\nLINE\n8\n0\n10\n0.0\n20\n0.0\n30\n0.0\n11\n1.0\n21\n0.0\n31\n0.0\n";
    const footer = "0\nENDSEC\n0\nEOF\n";
    const body = oneLine.repeat(MAX_ENTITY_COUNT + 1);
    const result = importDxf(header + body + footer, "many-entities.dxf");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("TOO_MANY_ENTITIES");
  }, 20_000);

  it("rejects cyclic INSERT block references instead of expanding them unboundedly", () => {
    const source = [
      "0",
      "SECTION",
      "2",
      "BLOCKS",
      "0",
      "BLOCK",
      "2",
      "A",
      "0",
      "INSERT",
      "2",
      "B",
      "0",
      "ENDBLK",
      "0",
      "BLOCK",
      "2",
      "B",
      "0",
      "INSERT",
      "2",
      "A",
      "0",
      "ENDBLK",
      "0",
      "ENDSEC",
      "0",
      "SECTION",
      "2",
      "ENTITIES",
      "0",
      "INSERT",
      "2",
      "A",
      "10",
      "0.0",
      "20",
      "0.0",
      "30",
      "0.0",
      "0",
      "ENDSEC",
      "0",
      "EOF",
      "",
    ].join("\n");
    const result = importDxf(source, "cyclic-insert.dxf");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("INSERT_LIMIT");
  });

  it("rejects a non-cyclic INSERT chain deeper than the depth limit", () => {
    // Build blocks B0 -> B1 -> ... -> Bn, each INSERTing the next, with a
    // top-level INSERT of B0. The chain is acyclic but exceeds MAX_INSERT_DEPTH.
    const depth = MAX_INSERT_DEPTH + 2;
    const blocks: string[] = [];
    for (let i = 0; i < depth; i++) {
      const child = i < depth - 1 ? [`0`, `INSERT`, `2`, `B${i + 1}`] : [];
      blocks.push(`0`, `BLOCK`, `2`, `B${i}`, ...child, `0`, `ENDBLK`);
    }
    const source = [
      `0`,
      `SECTION`,
      `2`,
      `BLOCKS`,
      ...blocks,
      `0`,
      `ENDSEC`,
      `0`,
      `SECTION`,
      `2`,
      `ENTITIES`,
      `0`,
      `INSERT`,
      `2`,
      `B0`,
      `10`,
      `0.0`,
      `20`,
      `0.0`,
      `30`,
      `0.0`,
      `0`,
      `ENDSEC`,
      `0`,
      `EOF`,
      ``,
    ].join("\n");
    const result = importDxf(source, "deep-insert.dxf");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("INSERT_LIMIT");
  });

  it("counts entities inside block definitions toward the entity limit", () => {
    // A single top-level INSERT references a block holding more than the entity
    // limit. The INSERT count stays at 1, so only the block-entity accounting
    // can reject this; without it the INSERT-limit walk would scan all of them.
    const oneLine = "0\nLINE\n8\n0\n10\n0.0\n20\n0.0\n30\n0.0\n11\n1.0\n21\n0.0\n31\n0.0\n";
    const source =
      "0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n2\nBIG\n" +
      oneLine.repeat(MAX_ENTITY_COUNT + 1) +
      "0\nENDBLK\n0\nENDSEC\n" +
      "0\nSECTION\n2\nENTITIES\n0\nINSERT\n2\nBIG\n10\n0.0\n20\n0.0\n30\n0.0\n0\nENDSEC\n0\nEOF\n";
    const result = importDxf(source, "big-block.dxf");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("TOO_MANY_ENTITIES");
  }, 20_000);

  it("skips a SPLINE whose point count exceeds the limit rather than hanging", () => {
    const points: string[] = ["0", "SECTION", "2", "ENTITIES", "0", "SPLINE", "8", "0"];
    for (let i = 0; i <= MAX_SPLINE_POINTS; i++) {
      points.push("10", String(i % 100), "20", String((i * 2) % 100));
    }
    points.push("0", "ENDSEC", "0", "EOF", "");
    const source = points.join("\n");
    const result = importDxf(source, "huge-spline.dxf");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Over-large spline is skipped, never expanded into geometry.
    expect(result.document.paths).toHaveLength(0);
    expect(result.report.skipped.some((s) => s.entityType === "SPLINE")).toBe(true);
  });

  it("does not throw on a high-degree SPLINE (degree is capped)", () => {
    const source = [
      "0",
      "SECTION",
      "2",
      "ENTITIES",
      "0",
      "SPLINE",
      "8",
      "0",
      "71",
      "9999", // absurd degree; must be capped, not used to build huge knot math
      "10",
      "0.0",
      "20",
      "0.0",
      "10",
      "1.0",
      "20",
      "1.0",
      "10",
      "2.0",
      "20",
      "0.0",
      "0",
      "ENDSEC",
      "0",
      "EOF",
      "",
    ].join("\n");
    expect(() => importDxf(source, "high-degree-spline.dxf")).not.toThrow();
    const result = importDxf(source, "high-degree-spline.dxf");
    expect(result.ok).toBe(true);
  });
});
