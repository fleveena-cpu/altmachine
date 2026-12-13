import type { Segment } from "../../document/segment";

/**
 * Approximates a circular arc (center, radius, start/end angle in radians, counter-clockwise -
 * matching the radians dxf-parser already converts ARC/CIRCLE group codes 50/51 into) as a
 * sequence of cubic Bezier segments, one per 90-degree (or smaller) slice. A single cubic Bezier
 * approximates a circular arc of up to 90 degrees to within about 0.03% of the radius, which is
 * well within plotting tolerance; splitting at quadrant boundaries keeps that bound regardless of
 * how large the requested sweep is. The first point of the arc is NOT included as a `move`;
 * callers must emit that themselves (as the end of the preceding segment or a `move`).
 */
export function arcToCubics(
  centerX: number,
  centerY: number,
  radius: number,
  startAngleRad: number,
  endAngleRad: number,
): Segment[] {
  const start = startAngleRad;
  let end = endAngleRad;
  if (end <= start) {
    end += Math.PI * 2;
  }
  const totalSweep = end - start;
  const steps = Math.max(1, Math.ceil(totalSweep / (Math.PI / 2)));
  const stepSweep = totalSweep / steps;
  const segments: Segment[] = [];
  for (let i = 0; i < steps; i++) {
    const a0 = start + i * stepSweep;
    const a1 = a0 + stepSweep;
    segments.push(cubicArcSlice(centerX, centerY, radius, a0, a1));
  }
  return segments;
}

/** Full circle, as four 90-degree cubic slices starting at angle 0. */
export function circleToCubics(centerX: number, centerY: number, radius: number): Segment[] {
  return arcToCubics(centerX, centerY, radius, 0, Math.PI * 2);
}

/** One cubic Bezier approximating the arc slice from a0 to a1 (a1 - a0 should be <= PI/2). */
function cubicArcSlice(cx: number, cy: number, r: number, a0: number, a1: number): Segment {
  const sweep = a1 - a0;
  // Standard circular-arc-to-cubic-Bezier control point distance.
  const k = (4 / 3) * Math.tan(sweep / 4);
  const p0 = { x: cx + r * Math.cos(a0), y: cy + r * Math.sin(a0) };
  const p3 = { x: cx + r * Math.cos(a1), y: cy + r * Math.sin(a1) };
  const c1 = { x: p0.x - k * r * Math.sin(a0), y: p0.y + k * r * Math.cos(a0) };
  const c2 = { x: p3.x + k * r * Math.sin(a1), y: p3.y - k * r * Math.cos(a1) };
  return { type: "cubic", x1: c1.x, y1: c1.y, x2: c2.x, y2: c2.y, x: p3.x, y: p3.y };
}

export interface Point2 {
  x: number;
  y: number;
}

/**
 * Known simplification (see docs/tasks/T-05.md Notes): SPLINE entities are polyline-approximated
 * rather than exactly converted from their NURBS/B-spline definition to cubic Beziers. When
 * control points are available, we sample a uniform B-spline using De Boor's algorithm at
 * `samples` evenly spaced parameter values; when only fit points are available (no control
 * points), we draw straight lines through the fit points directly. This is a reasonable visual
 * approximation for plotting but is not bit-exact against a real NURBS evaluator; a higher
 * fidelity implementation (exact NURBS-to-Bezier conversion) is out of scope for this task.
 */
export function sampleUniformBSpline(
  controlPoints: Point2[],
  degree: number,
  samples: number,
): Point2[] {
  const n = controlPoints.length;
  if (n === 0) return [];
  if (n === 1) return [controlPoints[0]];
  // Cap degree to a realistic maximum (real DXF splines are degree ≤ 3; cap at 10 for safety).
  // This prevents DoS from high-degree splines with many control points (O(d²) per sample).
  const d = Math.min(Math.max(1, Math.min(degree, 10)), n - 1);
  // Uniform open knot vector (clamped), length n + d + 1.
  const knotCount = n + d + 1;
  const knots: number[] = [];
  for (let i = 0; i < knotCount; i++) {
    if (i <= d) knots.push(0);
    else if (i >= knotCount - d - 1) knots.push(knotCount - 2 * d - 1);
    else knots.push(i - d);
  }
  const domainStart = knots[d];
  const domainEnd = knots[knotCount - d - 1];
  const points: Point2[] = [];
  for (let s = 0; s <= samples; s++) {
    const t = domainStart + ((domainEnd - domainStart) * s) / samples;
    points.push(deBoor(d, n - 1, knots, controlPoints, t));
  }
  return points;
}

/** De Boor's algorithm: evaluate a B-spline of degree `degree` at parameter `t`. */
function deBoor(
  degree: number,
  maxIndex: number,
  knots: number[],
  controlPoints: Point2[],
  t: number,
): Point2 {
  let k = degree;
  for (let i = degree; i <= maxIndex; i++) {
    if (t >= knots[i] && t <= knots[i + 1]) {
      k = i;
      break;
    }
  }
  const d: Point2[] = [];
  for (let j = 0; j <= degree; j++) {
    const idx = Math.min(Math.max(k - degree + j, 0), controlPoints.length - 1);
    d.push({ ...controlPoints[idx] });
  }
  for (let r = 1; r <= degree; r++) {
    for (let j = degree; j >= r; j--) {
      const idxRight = k - degree + j;
      const idxLeft = idxRight - r;
      const left = knots[idxLeft + degree] ?? knots[knots.length - 1];
      const right = knots[idxRight + 1] ?? knots[knots.length - 1];
      const denom = right - left;
      const alpha = denom === 0 ? 0 : (t - left) / denom;
      d[j] = {
        x: (1 - alpha) * d[j - 1].x + alpha * d[j].x,
        y: (1 - alpha) * d[j - 1].y + alpha * d[j].y,
      };
    }
  }
  return d[degree];
}
