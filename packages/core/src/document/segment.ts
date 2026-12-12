/**
 * Path segments (C-02). All coordinates are in mm.
 * A path is a sequence of segments; "move" starts a new subpath (pen up travel),
 * "line" and "cubic" draw from the previous point (pen down).
 */
export interface MoveSegment {
  type: "move";
  x: number;
  y: number;
}

export interface LineSegment {
  type: "line";
  x: number;
  y: number;
}

export interface CubicSegment {
  type: "cubic";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  x: number;
  y: number;
}

export type Segment = MoveSegment | LineSegment | CubicSegment;

/** Every point (on-curve and control) referenced by a segment, in document order. */
export function segmentPoints(segment: Segment): { x: number; y: number }[] {
  switch (segment.type) {
    case "move":
    case "line":
      return [{ x: segment.x, y: segment.y }];
    case "cubic":
      return [
        { x: segment.x1, y: segment.y1 },
        { x: segment.x2, y: segment.y2 },
        { x: segment.x, y: segment.y },
      ];
  }
}
