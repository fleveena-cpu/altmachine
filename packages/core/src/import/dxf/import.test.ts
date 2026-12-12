import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { importDxf } from "./import";
import { MAX_DXF_SOURCE_LENGTH, MAX_ENTITY_COUNT } from "./limits";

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
});
