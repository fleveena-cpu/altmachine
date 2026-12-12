import type { Bounds } from "../bounds";
import { boundsOf, size } from "../bounds";
import { toMm, type LengthUnit } from "../units";
import { segmentPoints, type Segment } from "./segment";
import type { Path, RawPath } from "./path";

/** One loaded document (C-02): paths, layers and bounds, always in mm. */
export interface Document {
  id: string;
  sourceName: string;
  /** Always "mm" once built; kept on the type to match the architecture's DOCUMENT entity. */
  units: "mm";
  paths: Path[];
}

export interface BuildDocumentInput {
  id?: string;
  sourceName: string;
  /** The unit the raw path coordinates are expressed in; converted to mm on build. */
  sourceUnit: LengthUnit;
  paths: RawPath[];
}

function convertSegment(segment: Segment, unit: LengthUnit): Segment {
  switch (segment.type) {
    case "move":
      return { type: "move", x: toMm(segment.x, unit), y: toMm(segment.y, unit) };
    case "line":
      return { type: "line", x: toMm(segment.x, unit), y: toMm(segment.y, unit) };
    case "cubic":
      return {
        type: "cubic",
        x1: toMm(segment.x1, unit),
        y1: toMm(segment.y1, unit),
        x2: toMm(segment.x2, unit),
        y2: toMm(segment.y2, unit),
        x: toMm(segment.x, unit),
        y: toMm(segment.y, unit),
      };
  }
}

let nextFallbackId = 0;

function makeId(): string {
  // crypto.randomUUID is computation only (no file/network/OS access), so it is fine
  // to use inside this pure-core package; fall back to a counter if unavailable.
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  nextFallbackId += 1;
  return `doc-${nextFallbackId}`;
}

/** Build a Document from raw paths expressed in any supported unit, converting every coordinate to mm. */
export function buildDocument(input: BuildDocumentInput): Document {
  const paths: Path[] = input.paths.map((p) => ({
    id: p.id,
    layer: p.layer ?? "default",
    segments: p.segments.map((s) => convertSegment(s, input.sourceUnit)),
  }));
  return {
    id: input.id ?? makeId(),
    sourceName: input.sourceName,
    units: "mm",
    paths,
  };
}

export type DocumentBounds = Bounds & { width: number; height: number };

/** Axis-aligned bounds of every point in the document, in mm. Null for an empty document. */
export function computeBounds(doc: Document): DocumentBounds | null {
  const points = doc.paths.flatMap((p) => p.segments.flatMap((s) => segmentPoints(s)));
  const b = boundsOf(points);
  if (b === null) return null;
  return { ...b, ...size(b) };
}

/**
 * FNV-1a 64-bit hash over a UTF-16 string, returned as 16 lowercase hex digits. A simple,
 * dependency-free, deterministic non-cryptographic hash: good enough to detect geometry changes
 * without pulling in a hashing library or Node's crypto module into a package that otherwise has
 * no file/network/OS access.
 */
const FNV_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

function fnv1a64(input: string): string {
  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < input.length; i++) {
    hash ^= BigInt(input.charCodeAt(i));
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return hash.toString(16).padStart(16, "0");
}

/**
 * Stable hash of a document's geometry, layers and units. Identical documents (ignoring id and
 * sourceName, which are identity/metadata rather than geometry) hash identically; any coordinate,
 * segment or layer change changes the hash. Uses a small dependency-free FNV-1a hash over a
 * deterministic JSON serialisation, so this pure package needs no crypto or hashing library.
 */
export function hashDocument(doc: Document): string {
  const stable = {
    units: doc.units,
    paths: doc.paths.map((p) => ({
      layer: p.layer,
      segments: p.segments,
    })),
  };
  return fnv1a64(JSON.stringify(stable));
}
