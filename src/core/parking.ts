import { dot, forward, left, orientedRectangle, polygonInside, sub, transformPolygon } from './geometry.ts';
import type { ParkingClearances, TargetSlot, VehicleState } from './types.ts';
import type { VehicleConfig } from './vehicle.ts';

export function parkingClearances(
  state: VehicleState,
  vehicle: VehicleConfig,
  slot: TargetSlot,
): ParkingClearances {
  const body = transformPolygon(vehicle.body_outline.map(([x, y]) => ({ x, y })), state);
  const f = forward(slot.heading);
  const l = left(slot.heading);
  const local = body.map((point) => {
    const relative = sub(point, slot.center);
    return { x: dot(relative, f), y: dot(relative, l) };
  });
  const xs = local.map((point) => point.x);
  const ys = local.map((point) => point.y);
  const front = slot.length / 2 - Math.max(...xs);
  const rear = Math.min(...xs) + slot.length / 2;
  const leftDistance = slot.width / 2 - Math.max(...ys);
  const right = Math.min(...ys) + slot.width / 2;
  const minimum = Math.min(front, rear, leftDistance, right);
  return { front, rear, left: leftDistance, right, minimum, inside: minimum >= -1e-7 };
}

export function isParked(state: VehicleState, vehicle: VehicleConfig, slot: TargetSlot): boolean {
  const body = transformPolygon(vehicle.body_outline.map(([x, y]) => ({ x, y })), state);
  return polygonInside(body, orientedRectangle(slot.center, slot.heading, slot.length, slot.width));
}
