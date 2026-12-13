import { describe, expect, it } from "vitest";
import { computeBounds } from "../../document/document";
import { importSvg } from "./importSvg";
import { parseSvg } from "./parseSvg";

/**
 * These strings mirror fixtures/svg/*.svg byte-for-byte (see that directory for the canonical,
 * documented copies used by the task's fixtures requirement and by any future worker/e2e tests).
 * packages/core has no file access (see docs/ARCHITECTURE.md C-03), so its own unit tests never
 * read from disk; the content is inlined here instead.
 */
const MM_UNITS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="50mm" viewBox="0 0 100 50">
  <rect x="10" y="5" width="80" height="40" />
</svg>
`;

const IN_UNITS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="4in" height="2in" viewBox="0 0 4 2">
  <line x1="0" y1="0" x2="4" y2="2" />
</svg>
`;

const PX_UNITS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96">
  <path d="M0,0 L96,96" />
</svg>
`;

const VIEWBOX_ONLY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">
  <circle cx="100" cy="50" r="40" />
</svg>
`;

const TRANSFORMS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="100mm" viewBox="0 0 100 100">
  <g transform="translate(10,10)">
    <g transform="scale(2)">
      <rect x="0" y="0" width="10" height="10" transform="rotate(90)" />
    </g>
  </g>
</svg>
`;

const MALFORMED_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm">
  <rect x="0" y="0" width="5" height="5">
</svg>
`;

const SCRIPT_BEARING_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm" onload="alert(1)">
  <script>alert(1)</script>
  <rect x="0" y="0" width="5" height="5" />
</svg>
`;

const EXTERNAL_REFERENCE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm">
  <image href="https://example.com/evil.png" x="0" y="0" width="5" height="5" />
</svg>
`;

const XXE_SVG = `<?xml version="1.0"?>
<!DOCTYPE svg [
  <!ENTITY xxe SYSTEM "file:///etc/passwd">
]>
<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm">
  <rect x="0" y="0" width="&xxe;" height="5" />
</svg>
`;

describe("parseSvg - units", () => {
  it("reads explicit mm units with a matching viewBox", () => {
    const result = parseSvg(MM_UNITS_SVG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.unit).toBe("mm");
    expect(result.value.paths).toHaveLength(1);
  });

  it("reads explicit inch units", () => {
    const result = parseSvg(IN_UNITS_SVG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.unit).toBe("in");
  });

  it("defaults to px (96dpi) when width/height have no unit", () => {
    const result = parseSvg(PX_UNITS_SVG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.unit).toBe("px");
  });

  it("defaults to px when only a viewBox is given", () => {
    const result = parseSvg(VIEWBOX_ONLY_SVG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.unit).toBe("px");
    expect(result.value.paths).toHaveLength(1);
  });
});

describe("importSvg - paths and bounds match the fixture in mm", () => {
  it("mm fixture: rect bounds convert 1:1 to mm", () => {
    const result = importSvg({ sourceName: "mm-units.svg", svgText: MM_UNITS_SVG });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bounds = computeBounds(result.document);
    expect(bounds).toEqual({ minX: 10, minY: 5, maxX: 90, maxY: 45, width: 80, height: 40 });
  });

  it("inch fixture: line endpoints convert inches to mm", () => {
    const result = importSvg({ sourceName: "in-units.svg", svgText: IN_UNITS_SVG });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bounds = computeBounds(result.document);
    expect(bounds?.maxX).toBeCloseTo(4 * 25.4, 6);
    expect(bounds?.maxY).toBeCloseTo(2 * 25.4, 6);
  });

  it("px fixture: path endpoints convert at 96dpi", () => {
    const result = importSvg({ sourceName: "px-units.svg", svgText: PX_UNITS_SVG });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bounds = computeBounds(result.document);
    expect(bounds?.maxX).toBeCloseTo(25.4, 6);
    expect(bounds?.maxY).toBeCloseTo(25.4, 6);
  });

  it("viewBox-only fixture: circle bounds convert at 96dpi", () => {
    const result = importSvg({ sourceName: "viewbox-only.svg", svgText: VIEWBOX_ONLY_SVG });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bounds = computeBounds(result.document);
    const k = 25.4 / 96;
    expect(bounds?.minX).toBeCloseTo(60 * k, 4);
    expect(bounds?.maxX).toBeCloseTo(140 * k, 4);
    expect(bounds?.minY).toBeCloseTo(10 * k, 4);
    expect(bounds?.maxY).toBeCloseTo(90 * k, 4);
  });

  it("applies nested translate/scale/rotate transforms before unit conversion", () => {
    const result = importSvg({ sourceName: "transforms.svg", svgText: TRANSFORMS_SVG });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bounds = computeBounds(result.document);
    // Hand-derived: rect (0,0,10,10) -> rotate(90) -> scale(2) -> translate(10,10), unit mm (scale 1:1).
    expect(bounds?.minX).toBeCloseTo(-10, 6);
    expect(bounds?.minY).toBeCloseTo(10, 6);
    expect(bounds?.maxX).toBeCloseTo(10, 6);
    expect(bounds?.maxY).toBeCloseTo(30, 6);
  });
});

describe("parseSvg - rejects malformed, oversized and hostile input without executing anything", () => {
  it("returns a typed error for malformed XML, never throws", () => {
    expect(() => parseSvg(MALFORMED_SVG)).not.toThrow();
    const result = parseSvg(MALFORMED_SVG);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("malformed");
  });

  it("rejects a script-bearing SVG and excludes the script content from any output", () => {
    expect(SCRIPT_BEARING_SVG).toContain("alert(1)");
    const result = parseSvg(SCRIPT_BEARING_SVG);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("disallowed_content");
    // The whole file is rejected (not partially sanitised), so no path is ever produced.
  });

  it("rejects an SVG with an external <image> reference", () => {
    const result = parseSvg(EXTERNAL_REFERENCE_SVG);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("disallowed_content");
  });

  it("rejects an SVG with a DOCTYPE/ENTITY declaration (XXE / entity-expansion guard)", () => {
    const result = parseSvg(XXE_SVG);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("disallowed_content");
  });

  it("rejects input over the configured size limit", () => {
    const big = `<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm">${"x".repeat(1000)}</svg>`;
    const result = parseSvg(big, { maxLength: 100 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("too_large");
  });

  it("rejects empty input", () => {
    const result = parseSvg("");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("empty");
  });

  it("truncates rather than failing when path/segment limits are exceeded", () => {
    const many = Array.from(
      { length: 50 },
      (_, i) => `<rect x="${i}" y="0" width="1" height="1" />`,
    ).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="10mm">${many}</svg>`;
    const result = parseSvg(svg, { maxPaths: 10 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.truncated).toBe(true);
    expect(result.value.paths.length).toBeLessThanOrEqual(10);
  });

  it("does not false-positive on an attribute name that merely contains the letters 'on'", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm" rationale="x"><rect x="0" y="0" width="1" height="1" /></svg>`;
    const result = parseSvg(svg);
    expect(result.ok).toBe(true);
  });

  it("handles out-of-range numeric character references without throwing", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="&#xFFFFFF;" height="10mm"><rect x="0" y="0" width="1" height="1" /></svg>`;
    // The key requirement: this should NOT throw RangeError even though the codepoint is out of range.
    // Our fix drops invalid codepoints, so the width attr becomes empty but parsing continues gracefully.
    expect(() => parseSvg(svg)).not.toThrow();
    const result = parseSvg(svg);
    // The result may be ok or not (depends on the malformed width), but the guarantee is no throw.
    expect(typeof result).toBe("object"); // Just verify we get a result, not an uncaught exception.
  });

  it("rejects deeply nested elements without stack overflow", () => {
    // Build a deeply nested SVG with 250 nested <g> elements (well over the 200 depth limit).
    const nestedGs =
      Array.from({ length: 250 }, () => "<g>").join("") +
      `<rect x="0" y="0" width="1" height="1" />` +
      Array.from({ length: 250 }, () => "</g>").join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm">${nestedGs}</svg>`;
    expect(() => parseSvg(svg)).not.toThrow();
    const result = parseSvg(svg);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("malformed");
    }
  });
});

describe("parseSvg - resists coordinate amplification and non-finite values", () => {
  it("does not amplify a stray number after a closepath (Z) into many segments", () => {
    // "Z5 5 5 ..." must not re-run Z for each orphan number; parsing stops.
    const d = `M0 0 L10 10 Z${" 5".repeat(1000)}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${d}" /></svg>`;
    const result = importSvg({ sourceName: "z-amp.svg", svgText: svg });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // move + line + close-line only; the orphan numbers after Z are ignored.
    expect(result.document.paths[0].segments).toHaveLength(3);
  });

  it("drops non-finite path coordinates instead of emitting Infinity", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M0 0 L1e999 0 L10 10" /></svg>`;
    const result = importSvg({ sourceName: "inf-path.svg", svgText: svg });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const seg of result.document.paths[0].segments) {
      for (const value of Object.values(seg)) {
        if (typeof value === "number") expect(Number.isFinite(value)).toBe(true);
      }
    }
  });

  it("parses scientific-notation coordinates (exponent is not read as a command)", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M0 0 L1e1 2e1" /></svg>`;
    const result = importSvg({ sourceName: "exp.svg", svgText: svg });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const segs = result.document.paths[0].segments;
    const last = segs[segs.length - 1];
    // 1e1 and 2e1 parsed as 10 and 20 px, then converted to mm at 96dpi.
    const k = 25.4 / 96;
    expect(last.type).toBe("line");
    if (last.type === "line") {
      expect(last.x).toBeCloseTo(10 * k, 6);
      expect(last.y).toBeCloseTo(20 * k, 6);
    }
  });

  it("drops a non-finite transform value instead of propagating Infinity to bounds", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="scale(1e999)"><rect x="0" y="0" width="10" height="10" /></g></svg>`;
    const result = importSvg({ sourceName: "inf-transform.svg", svgText: svg });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bounds = computeBounds(result.document);
    expect(bounds).not.toBeNull();
    if (bounds) {
      expect(Number.isFinite(bounds.maxX)).toBe(true);
      expect(Number.isFinite(bounds.maxY)).toBe(true);
    }
  });
});
