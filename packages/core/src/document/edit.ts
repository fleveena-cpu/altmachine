/**
 * Pure, deterministic edit transforms for the document model (C-04, D-08). Each function takes a
 * Document plus the ids of the paths to act on and returns a NEW Document; nothing is ever mutated
 * and there is no file, network or OS access. The editor in apps/desktop keeps the undo/redo
 * history as a stack of these returned snapshots. All coordinates are in mm.
 */
import type { Document } from "./document";
import type { Path } from "./path";
import type { CubicSegment, LineSegment, MoveSegment, Segment } from "./segment";

/** A point transform applied to every on-curve and control point of a segment. */
type PointMap = (x: number, y: number) => { x: number; y: number };

function mapSegment(segment: Segment, f: PointMap): Segment {
  switch (segment.type) {
    case "move": {
      const p = f(segment.x, segment.y);
      return { type: "move", x: p.x, y: p.y } satisfies MoveSegment;
    }
    case "line": {
      const p = f(segment.x, segment.y);
      return { type: "line", x: p.x, y: p.y } satisfies LineSegment;
    }
    case "cubic": {
      const c1 = f(segment.x1, segment.y1);
      const c2 = f(segment.x2, segment.y2);
      const end = f(segment.x, segment.y);
      return {
        type: "cubic",
        x1: c1.x,
        y1: c1.y,
        x2: c2.x,
        y2: c2.y,
        x: end.x,
        y: end.y,
      } satisfies CubicSegment;
    }
  }
}

/** Apply a point transform to only the paths whose id is in `ids`, returning a new Document. */
function mapPaths(doc: Document, ids: ReadonlySet<string>, f: PointMap): Document {
  if (ids.size === 0) return doc;
  const paths: Path[] = doc.paths.map((path) =>
    ids.has(path.id) ? { ...path, segments: path.segments.map((s) => mapSegment(s, f)) } : path,
  );
  return { ...doc, paths };
}

/** Move the selected paths by (dx, dy) mm. */
export function translatePaths(
  doc: Document,
  ids: Iterable<string>,
  dx: number,
  dy: number,
): Document {
  return mapPaths(doc, new Set(ids), (x, y) => ({ x: x + dx, y: y + dy }));
}

/**
 * Scale the selected paths about `origin` (mm) by `sx`/`sy`. A single `factor` argument scales
 * uniformly. Scaling about the selection's own centre is the caller's job: pass that centre as
 * the origin.
 */
export function scalePaths(
  doc: Document,
  ids: Iterable<string>,
  sx: number,
  sy: number,
  origin: { x: number; y: number },
): Document {
  return mapPaths(doc, new Set(ids), (x, y) => ({
    x: origin.x + (x - origin.x) * sx,
    y: origin.y + (y - origin.y) * sy,
  }));
}

/** Rotate the selected paths by `degrees` clockwise about `origin` (mm). */
export function rotatePaths(
  doc: Document,
  ids: Iterable<string>,
  degrees: number,
  origin: { x: number; y: number },
): Document {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return mapPaths(doc, new Set(ids), (x, y) => {
    const dx = x - origin.x;
    const dy = y - origin.y;
    return {
      x: origin.x + dx * cos - dy * sin,
      y: origin.y + dx * sin + dy * cos,
    };
  });
}

/** Remove the selected paths, returning a new Document. */
export function deletePaths(doc: Document, ids: Iterable<string>): Document {
  const idSet = new Set(ids);
  if (idSet.size === 0) return doc;
  return { ...doc, paths: doc.paths.filter((p) => !idSet.has(p.id)) };
}
