import type {
  IArcEntity,
  ICircleEntity,
  IEntity,
  ILineEntity,
  ILwpolylineEntity,
  IPolylineEntity,
  ISplineEntity,
} from "dxf-parser";
import type { RawPath } from "../../document/path";
import type { Segment } from "../../document/segment";
import { arcToCubics, circleToCubics, sampleUniformBSpline, type Point2 } from "./geometry";
import { MAX_SPLINE_POINTS } from "./limits";

export interface ConvertedEntity {
  path: RawPath | null;
  /** Set when the entity was converted with a simplification worth surfacing in the import report. */
  note?: string;
}

let nextPathIndex = 0;

function makePathId(entityType: string): string {
  nextPathIndex += 1;
  return `dxf-${entityType.toLowerCase()}-${nextPathIndex}`;
}

/** Reset the path id counter. Exposed for tests that want deterministic ids across imports. */
export function resetPathIdCounter(): void {
  nextPathIndex = 0;
}

export function convertEntity(entity: IEntity): ConvertedEntity {
  switch (entity.type) {
    case "LINE":
      return convertLine(entity as ILineEntity);
    case "LWPOLYLINE":
      return convertLwpolyline(entity as ILwpolylineEntity);
    case "POLYLINE":
      return convertPolyline(entity as IPolylineEntity);
    case "CIRCLE":
      return convertCircle(entity as ICircleEntity);
    case "ARC":
      return convertArc(entity as IArcEntity);
    case "SPLINE":
      return convertSpline(entity as ISplineEntity);
    default:
      return { path: null, note: `Skipped unsupported entity type "${entity.type}"` };
  }
}

function convertLine(entity: ILineEntity): ConvertedEntity {
  const vertices = entity.vertices ?? [];
  if (vertices.length < 2) {
    return { path: null, note: "Skipped LINE with fewer than two vertices" };
  }
  const [a, b] = vertices;
  const segments: Segment[] = [
    { type: "move", x: a.x, y: a.y },
    { type: "line", x: b.x, y: b.y },
  ];
  return { path: { id: makePathId("line"), segments, layer: entity.layer } };
}

function verticesToSegments(points: Point2[], closed: boolean): Segment[] {
  if (points.length === 0) return [];
  const segments: Segment[] = [{ type: "move", x: points[0].x, y: points[0].y }];
  for (let i = 1; i < points.length; i++) {
    segments.push({ type: "line", x: points[i].x, y: points[i].y });
  }
  if (closed && points.length > 1) {
    segments.push({ type: "line", x: points[0].x, y: points[0].y });
  }
  return segments;
}

function convertLwpolyline(entity: ILwpolylineEntity): ConvertedEntity {
  const vertices = entity.vertices ?? [];
  if (vertices.length === 0) {
    return { path: null, note: "Skipped empty LWPOLYLINE" };
  }
  const closed = Boolean((entity as unknown as { shape?: boolean }).shape);
  const segments = verticesToSegments(vertices, closed);
  return { path: { id: makePathId("lwpolyline"), segments, layer: entity.layer } };
}

function convertPolyline(entity: IPolylineEntity): ConvertedEntity {
  const vertices = entity.vertices ?? [];
  if (vertices.length === 0) {
    return { path: null, note: "Skipped empty POLYLINE" };
  }
  const closed = Boolean((entity as unknown as { shape?: boolean }).shape);
  const segments = verticesToSegments(vertices, closed);
  return { path: { id: makePathId("polyline"), segments, layer: entity.layer } };
}

function convertCircle(entity: ICircleEntity): ConvertedEntity {
  if (!(entity.radius > 0)) {
    return { path: null, note: "Skipped CIRCLE with non-positive radius" };
  }
  const { center, radius } = entity;
  const cubics = circleToCubics(center.x, center.y, radius);
  const segments: Segment[] = [{ type: "move", x: center.x + radius, y: center.y }, ...cubics];
  return { path: { id: makePathId("circle"), segments, layer: entity.layer } };
}

function convertArc(entity: IArcEntity): ConvertedEntity {
  if (!(entity.radius > 0)) {
    return { path: null, note: "Skipped ARC with non-positive radius" };
  }
  // dxf-parser already converts group codes 50/51 (start/end angle) from degrees to radians.
  const { center, radius, startAngle, endAngle } = entity;
  const startPoint = {
    x: center.x + radius * Math.cos(startAngle),
    y: center.y + radius * Math.sin(startAngle),
  };
  const cubics = arcToCubics(center.x, center.y, radius, startAngle, endAngle);
  const segments: Segment[] = [{ type: "move", x: startPoint.x, y: startPoint.y }, ...cubics];
  return { path: { id: makePathId("arc"), segments, layer: entity.layer } };
}

/**
 * See docs/tasks/T-05.md Notes for the known limitation: this polyline-approximates the spline
 * (uniform B-spline sampling via De Boor's algorithm over control points, or straight lines
 * through fit points when no control points are present) rather than performing exact
 * NURBS-to-Bezier conversion.
 */
function convertSpline(entity: ISplineEntity): ConvertedEntity {
  const controlPoints = entity.controlPoints ?? [];
  const fitPoints = entity.fitPoints ?? [];
  if (controlPoints.length === 0 && fitPoints.length === 0) {
    return { path: null, note: "Skipped SPLINE with no control or fit points" };
  }
  if (controlPoints.length > MAX_SPLINE_POINTS || fitPoints.length > MAX_SPLINE_POINTS) {
    return { path: null, note: "Skipped SPLINE exceeding the maximum point count" };
  }

  let points: Point2[];
  let note: string;
  if (controlPoints.length >= 2) {
    const degree = entity.degreeOfSplineCurve || 3;
    const samples = Math.min(200, Math.max(8, controlPoints.length * 8));
    points = sampleUniformBSpline(controlPoints, degree, samples);
    note = "SPLINE approximated as a polyline sampled from its control points (not exact NURBS)";
  } else {
    points = fitPoints;
    note = "SPLINE approximated as straight lines through its fit points (not exact NURBS)";
  }
  if (points.length < 2) {
    return { path: null, note: "Skipped SPLINE that produced fewer than two sample points" };
  }
  const segments = verticesToSegments(points, entity.closed ?? false);
  return { path: { id: makePathId("spline"), segments, layer: entity.layer }, note };
}
