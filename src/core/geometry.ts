import type { Pose, Vec2 } from './types.ts';

export type Polygon = Vec2[];

export const vec = (x: number, y: number): Vec2 => ({ x, y });
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec2, value: number): Vec2 => ({ x: a.x * value, y: a.y * value });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const length = (a: Vec2): number => Math.hypot(a.x, a.y);
export const normalize = (a: Vec2): Vec2 => {
  const magnitude = length(a);
  return magnitude > 1e-12 ? scale(a, 1 / magnitude) : { x: 0, y: 0 };
};
export const rotate = (point: Vec2, angle: number): Vec2 => {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  return { x: point.x * cosine - point.y * sine, y: point.x * sine + point.y * cosine };
};
export const transformPoint = (point: Vec2, pose: Pose): Vec2 => add(rotate(point, pose.heading), pose);
export const forward = (heading: number): Vec2 => ({ x: Math.cos(heading), y: Math.sin(heading) });
export const left = (heading: number): Vec2 => ({ x: -Math.sin(heading), y: Math.cos(heading) });

export function transformPolygon(points: Polygon, pose: Pose): Polygon {
  return points.map((point) => transformPoint(point, pose));
}

export function orientedRectangle(center: Vec2, heading: number, lengthValue: number, width: number): Polygon {
  const f = forward(heading);
  const l = left(heading);
  const halfLength = lengthValue / 2;
  const halfWidth = width / 2;
  return [
    add(center, add(scale(f, -halfLength), scale(l, -halfWidth))),
    add(center, add(scale(f, halfLength), scale(l, -halfWidth))),
    add(center, add(scale(f, halfLength), scale(l, halfWidth))),
    add(center, add(scale(f, -halfLength), scale(l, halfWidth))),
  ];
}

export function boxPolygon(box: [number, number, number, number]): Polygon {
  const [xmin, ymin, xmax, ymax] = box;
  return [{ x: xmin, y: ymin }, { x: xmax, y: ymin }, { x: xmax, y: ymax }, { x: xmin, y: ymax }];
}

export function polygonCenter(points: Polygon): Vec2 {
  const sum = points.reduce((result, point) => add(result, point), vec(0, 0));
  return scale(sum, 1 / points.length);
}

export function signedArea(points: Polygon): number {
  return points.reduce((area, point, index) => area + cross(point, points[(index + 1) % points.length]), 0) / 2;
}

export function ensureCounterclockwise(points: Polygon): Polygon {
  return signedArea(points) < 0 ? [...points].reverse() : [...points];
}

interface Projection {
  min: number;
  max: number;
}

function project(points: Polygon, axis: Vec2): Projection {
  const values = points.map((point) => dot(point, axis));
  return { min: Math.min(...values), max: Math.max(...values) };
}

export interface SatContact {
  normal: Vec2;
  depth: number;
}

/** Returns a normal pointing from polygon B toward polygon A. */
export function satContact(aInput: Polygon, bInput: Polygon): SatContact | null {
  const a = ensureCounterclockwise(aInput);
  const b = ensureCounterclockwise(bInput);
  const edgeAxes = (points: Polygon): Vec2[] => points.map((point, index) => {
    const next = points[(index + 1) % points.length];
    return normalize({ x: -(next.y - point.y), y: next.x - point.x });
  });
  const centerDelta = sub(polygonCenter(a), polygonCenter(b));
  let depth = Infinity;
  let normal = vec(0, 0);
  for (const rawAxis of [...edgeAxes(a), ...edgeAxes(b)]) {
    const projectionA = project(a, rawAxis);
    const projectionB = project(b, rawAxis);
    const overlap = Math.min(projectionA.max, projectionB.max) - Math.max(projectionA.min, projectionB.min);
    if (overlap <= 1e-9) return null;
    if (overlap < depth) {
      depth = overlap;
      normal = dot(centerDelta, rawAxis) < 0 ? scale(rawAxis, -1) : rawAxis;
    }
  }
  return { normal, depth };
}

export function pointPolygonSignedDistance(point: Vec2, polygonInput: Polygon): number {
  const polygon = ensureCounterclockwise(polygonInput);
  let minimum = Infinity;
  for (let index = 0; index < polygon.length; index++) {
    const start = polygon[index];
    const end = polygon[(index + 1) % polygon.length];
    const edge = sub(end, start);
    minimum = Math.min(minimum, cross(edge, sub(point, start)) / length(edge));
  }
  return minimum;
}

export function polygonInside(points: Polygon, container: Polygon, tolerance = 1e-7): boolean {
  return points.every((point) => pointPolygonSignedDistance(point, container) >= -tolerance);
}

export function closestPointOnSegment(point: Vec2, start: Vec2, end: Vec2): Vec2 {
  const edge = sub(end, start);
  const denominator = dot(edge, edge);
  const t = denominator === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(point, start), edge) / denominator));
  return add(start, scale(edge, t));
}

export function pointPolygonDistance(point: Vec2, polygon: Polygon): number {
  if (pointPolygonSignedDistance(point, polygon) >= 0) return 0;
  return Math.min(...polygon.map((start, index) => length(sub(point, closestPointOnSegment(point, start, polygon[(index + 1) % polygon.length])))));
}
