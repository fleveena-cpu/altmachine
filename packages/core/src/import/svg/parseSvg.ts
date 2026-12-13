import type { RawPath } from "../../document/path";
import type { Segment } from "../../document/segment";
import type { LengthUnit } from "../../units";
import { parsePathData } from "./pathData";
import { apply, IDENTITY, multiply, parseTransform, type Matrix } from "./transform";
import { parseXml, walk, type XmlElement } from "./xml";

export interface ParseSvgOptions {
  /** Maximum input length in UTF-16 code units. Default 20 MB of text. */
  maxLength?: number;
  /** Maximum number of shape paths produced. Default 20,000. */
  maxPaths?: number;
  /** Maximum total number of segments across all paths. Default 500,000. */
  maxSegments?: number;
}

export type ImportSvgErrorCode =
  "too_large" | "malformed" | "disallowed_content" | "too_complex" | "empty";

export interface ImportSvgError {
  code: ImportSvgErrorCode;
  message: string;
}

export interface ParsedSvg {
  paths: RawPath[];
  unit: LengthUnit;
  /** True if some geometry was dropped to stay within limits (still a successful import). */
  truncated: boolean;
}

export type ImportSvgResult = { ok: true; value: ParsedSvg } | { ok: false; error: ImportSvgError };

const DEFAULT_MAX_LENGTH = 20 * 1024 * 1024;
const DEFAULT_MAX_PATHS = 20_000;
const DEFAULT_MAX_SEGMENTS = 500_000;

/**
 * Patterns that, if present anywhere in the raw text, mean the file must be rejected outright
 * rather than sanitised: this importer is read-only data extraction, and anything that smells
 * like executable content or a DTD/entity-expansion vector is treated as hostile, never "mostly
 * safe". Case-insensitive; checked before any XML parsing happens.
 */
const DISALLOWED_PATTERNS: { re: RegExp; reason: string }[] = [
  { re: /<!doctype/i, reason: "a DOCTYPE declaration (possible entity expansion / XXE)" },
  { re: /<!entity/i, reason: "an ENTITY declaration (possible entity expansion / XXE)" },
  { re: /<script\b/i, reason: "a <script> element" },
  { re: /\bon[a-z]+\s*=/i, reason: "an event handler attribute (on*=)" },
  { re: /javascript:/i, reason: "a javascript: URI" },
  { re: /<!\[cdata\[/i, reason: "a CDATA section" },
];

function checkDisallowedContent(raw: string): ImportSvgError | null {
  for (const { re, reason } of DISALLOWED_PATTERNS) {
    if (re.test(raw)) {
      return { code: "disallowed_content", message: `Rejected: SVG contains ${reason}.` };
    }
  }
  return null;
}

/** Elements whose href/xlink:href must never be fetched: reject rather than silently resolve. */
const EXTERNAL_REF_ELEMENTS = new Set(["image", "use"]);

function findExternalReference(root: XmlElement): string | null {
  for (const el of walk(root)) {
    if (!EXTERNAL_REF_ELEMENTS.has(el.tag.toLowerCase())) continue;
    const href = el.attrs["href"] ?? el.attrs["xlink:href"];
    if (!href) continue;
    // A same-document fragment reference (#id) is fine; anything else is an external reference.
    if (!href.startsWith("#")) {
      return `<${el.tag}> referencing "${href}"`;
    }
  }
  return null;
}

/** Parse a length like "100", "100mm", "3in", "12pt" into a value + explicit unit (undefined if none). */
function parseLength(
  value: string | undefined,
): { num: number; unit: LengthUnit | undefined } | null {
  if (value === undefined) return null;
  const m = /^\s*(-?\d*\.?\d+)\s*(mm|cm|in|pt|px)?\s*$/i.exec(value);
  if (!m) return null;
  const unit = m[2]?.toLowerCase() as LengthUnit | undefined;
  return { num: Number(m[1]), unit };
}

function parseViewBox(value: string | undefined): [number, number, number, number] | null {
  if (!value) return null;
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isFinite(p))) return null;
  return [parts[0], parts[1], parts[2], parts[3]];
}

/**
 * Work out the single source unit for this document and a pre-scale to apply to every raw
 * coordinate, so the result fits T-03's `buildDocument({ sourceUnit, paths })` shape (one unit
 * for the whole document). SVG lets width/height and viewBox disagree in scale (e.g. a 100mm-wide
 * drawing authored in a 1000-unit viewBox) - that ratio becomes the pre-scale; the explicit
 * physical unit (mm/cm/in/pt) becomes sourceUnit. With no explicit physical unit, SVG's own
 * default applies: 1 user unit = 1px at 96dpi.
 */
function resolveUnit(root: XmlElement): { unit: LengthUnit; scale: number } {
  const width = parseLength(root.attrs["width"]);
  const height = parseLength(root.attrs["height"]);
  const viewBox = parseViewBox(root.attrs["viewBox"]);

  const physical =
    width?.unit && width.unit !== "px"
      ? width
      : height?.unit && height.unit !== "px"
        ? height
        : null;

  if (physical && viewBox) {
    const vbSize = physical === width ? viewBox[2] : viewBox[3];
    if (vbSize > 0) {
      return { unit: physical.unit as LengthUnit, scale: physical.num / vbSize };
    }
  }
  if (physical) {
    return { unit: physical.unit as LengthUnit, scale: 1 };
  }
  return { unit: "px", scale: 1 };
}

function transformSegment(seg: Segment, m: Matrix, scale: number): Segment {
  const sm: Matrix = multiply([scale, 0, 0, scale, 0, 0], m);
  switch (seg.type) {
    case "move": {
      const p = apply(sm, seg.x, seg.y);
      return { type: "move", x: p.x, y: p.y };
    }
    case "line": {
      const p = apply(sm, seg.x, seg.y);
      return { type: "line", x: p.x, y: p.y };
    }
    case "cubic": {
      const p1 = apply(sm, seg.x1, seg.y1);
      const p2 = apply(sm, seg.x2, seg.y2);
      const p = apply(sm, seg.x, seg.y);
      return { type: "cubic", x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, x: p.x, y: p.y };
    }
  }
}

function num(el: XmlElement, name: string, fallback = 0): number {
  const v = Number(el.attrs[name]);
  return Number.isFinite(v) ? v : fallback;
}

/** Build the raw (un-transformed, local-coordinate) segments for one shape element, if supported. */
function shapeSegments(
  el: XmlElement,
  maxSegments: number,
): { segments: Segment[]; truncated: boolean } | null {
  const tag = el.tag.toLowerCase();
  switch (tag) {
    case "path": {
      const d = el.attrs["d"];
      if (!d) return { segments: [], truncated: false };
      return parsePathData(d, maxSegments);
    }
    case "rect": {
      const x = num(el, "x");
      const y = num(el, "y");
      const w = num(el, "width");
      const h = num(el, "height");
      if (w <= 0 || h <= 0) return { segments: [], truncated: false };
      return {
        segments: [
          { type: "move", x, y },
          { type: "line", x: x + w, y },
          { type: "line", x: x + w, y: y + h },
          { type: "line", x, y: y + h },
          { type: "line", x, y },
        ],
        truncated: false,
      };
    }
    case "line": {
      const x1 = num(el, "x1");
      const y1 = num(el, "y1");
      const x2 = num(el, "x2");
      const y2 = num(el, "y2");
      return {
        segments: [
          { type: "move", x: x1, y: y1 },
          { type: "line", x: x2, y: y2 },
        ],
        truncated: false,
      };
    }
    case "circle":
    case "ellipse": {
      const cx = num(el, "cx");
      const cy = num(el, "cy");
      const rx = tag === "circle" ? num(el, "r") : num(el, "rx");
      const ry = tag === "circle" ? num(el, "r") : num(el, "ry");
      if (rx <= 0 || ry <= 0) return { segments: [], truncated: false };
      // Four cubic Beziers approximating an ellipse; the standard 0.5522847498 kappa constant.
      const k = 0.5522847498;
      const segments: Segment[] = [
        { type: "move", x: cx + rx, y: cy },
        {
          type: "cubic",
          x1: cx + rx,
          y1: cy + ry * k,
          x2: cx + rx * k,
          y2: cy + ry,
          x: cx,
          y: cy + ry,
        },
        {
          type: "cubic",
          x1: cx - rx * k,
          y1: cy + ry,
          x2: cx - rx,
          y2: cy + ry * k,
          x: cx - rx,
          y: cy,
        },
        {
          type: "cubic",
          x1: cx - rx,
          y1: cy - ry * k,
          x2: cx - rx * k,
          y2: cy - ry,
          x: cx,
          y: cy - ry,
        },
        {
          type: "cubic",
          x1: cx + rx * k,
          y1: cy - ry,
          x2: cx + rx,
          y2: cy - ry * k,
          x: cx + rx,
          y: cy,
        },
      ];
      return { segments, truncated: false };
    }
    case "polyline":
    case "polygon": {
      const points = (el.attrs["points"] ?? "")
        .trim()
        .split(/[\s,]+/)
        .map(Number)
        .filter((n) => Number.isFinite(n));
      const segments: Segment[] = [];
      for (let i = 0; i + 1 < points.length; i += 2) {
        segments.push({ type: i === 0 ? "move" : "line", x: points[i], y: points[i + 1] });
      }
      if (tag === "polygon" && segments.length > 1) {
        const first = segments[0];
        segments.push({ type: "line", x: first.x, y: first.y });
      }
      return { segments, truncated: false };
    }
    default:
      return null;
  }
}

let nextPathId = 0;
function makePathId(): string {
  nextPathId += 1;
  return `svg-path-${nextPathId}`;
}

/**
 * Parse an SVG document (untrusted input) into raw paths ready for `buildDocument`. Pure function:
 * no file, network or OS access. Never throws past this boundary - every failure is a typed
 * `ImportSvgResult` error.
 */
export function parseSvg(input: string, options: ParseSvgOptions = {}): ImportSvgResult {
  const maxLength = options.maxLength ?? DEFAULT_MAX_LENGTH;
  const maxPaths = options.maxPaths ?? DEFAULT_MAX_PATHS;
  const maxSegments = options.maxSegments ?? DEFAULT_MAX_SEGMENTS;

  if (typeof input !== "string" || input.length === 0) {
    return { ok: false, error: { code: "empty", message: "Empty input." } };
  }
  if (input.length > maxLength) {
    return {
      ok: false,
      error: {
        code: "too_large",
        message: `SVG is too large (${input.length} chars, limit ${maxLength}).`,
      },
    };
  }

  const disallowed = checkDisallowedContent(input);
  if (disallowed) {
    return { ok: false, error: disallowed };
  }

  let root: XmlElement;
  try {
    const parsed = parseXml(input);
    if (!parsed.ok) {
      return { ok: false, error: { code: "malformed", message: parsed.error.message } };
    }
    root = parsed.root;
    if (root.tag.toLowerCase() !== "svg") {
      return {
        ok: false,
        error: { code: "malformed", message: `Root element is <${root.tag}>, expected <svg>.` },
      };
    }

    const external = findExternalReference(root);
    if (external) {
      return {
        ok: false,
        error: { code: "disallowed_content", message: `Rejected: external reference ${external}.` },
      };
    }
  } catch (err) {
    return {
      ok: false,
      error: {
        code: "malformed",
        message: `Parse error: ${err instanceof Error ? err.message : "unknown error"}`,
      },
    };
  }

  const { unit, scale } = resolveUnit(root);

  const paths: RawPath[] = [];
  let totalSegments = 0;
  let truncated = false;

  function visit(el: XmlElement, parentMatrix: Matrix): void {
    if (paths.length >= maxPaths || totalSegments >= maxSegments) {
      truncated = true;
      return;
    }
    const local = parseTransform(el.attrs["transform"]);
    const matrix = multiply(parentMatrix, local);

    const shape = shapeSegments(el, maxSegments - totalSegments);
    if (shape) {
      if (shape.truncated) truncated = true;
      if (shape.segments.length > 0) {
        const segments = shape.segments.map((s) => transformSegment(s, matrix, scale));
        paths.push({ id: el.attrs["id"] ?? makePathId(), segments });
        totalSegments += segments.length;
      }
    }

    for (const child of el.children) {
      if (paths.length >= maxPaths || totalSegments >= maxSegments) {
        truncated = true;
        break;
      }
      visit(child, matrix);
    }
  }

  // The <svg> root's own transform (rare, but legal) should not apply to itself, only children.
  for (const child of root.children) {
    if (paths.length >= maxPaths || totalSegments >= maxSegments) {
      truncated = true;
      break;
    }
    visit(child, IDENTITY);
  }

  return { ok: true, value: { paths, unit, truncated } };
}
