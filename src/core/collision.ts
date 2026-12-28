import { boxPolygon, orientedRectangle, satContact, transformPoint, transformPolygon } from './geometry.ts';
import type { CollisionEvent, Pose, VehicleState } from './types.ts';
import { ParkingScene } from './scene.ts';
import { VehicleModel, type VehicleConfig } from './vehicle.ts';

export interface Obstacle {
  id: string;
  kind: 'wall' | 'curb' | 'car';
  polygon: ReturnType<typeof boxPolygon>;
  height: number;
}

export function carBodyPolygon(state: Pose, vehicle: VehicleConfig) {
  return transformPolygon(vehicle.body_outline.map(([x, y]) => ({ x, y })), state);
}

export function carMirrorPolygons(state: Pose, vehicle: VehicleConfig) {
  return [1, -1].map((side) => transformPolygon(
    orientedRectangle({ x: vehicle.mirror.x, y: side * vehicle.mirror.y }, 0, vehicle.mirror.size[0], vehicle.mirror.size[1]),
    state,
  ));
}

export function carWheelPolygons(state: VehicleState, model: VehicleModel, radius = model.config.tire.rolling_radius) {
  const config = model.config;
  const steering = model.steering(state.steeringWheel);
  const definitions = [
    { x: config.wheelbase, y: config.wheel_y, steer: steering.frontLeft },
    { x: config.wheelbase, y: -config.wheel_y, steer: steering.frontRight },
    { x: 0, y: config.wheel_y, steer: 0 },
    { x: 0, y: -config.wheel_y, steer: 0 },
  ];
  return definitions.map((wheel) => {
    const center = transformPoint({ x: wheel.x, y: wheel.y }, state);
    return orientedRectangle(center, state.heading + wheel.steer, radius * 2, config.tire.wheel_width);
  });
}

export function buildObstacles(scene: ParkingScene, vehicle: VehicleConfig): Obstacle[] {
  const obstacles: Obstacle[] = [];
  for (const area of scene.config.areas) {
    if (area.kind === 'wall' || area.kind === 'curb') {
      obstacles.push({
        id: area.name,
        kind: area.kind,
        polygon: boxPolygon(area.box),
        height: area.height ?? (area.kind === 'wall' ? 2.0 : 0.15),
      });
    }
  }
  for (const slot of scene.slots) {
    if (slot.occupied) {
      obstacles.push({
        id: `parked:${slot.id}`,
        kind: 'car',
        polygon: orientedRectangle(slot.center, slot.heading, vehicle.length, vehicle.width),
        height: vehicle.height,
      });
    }
  }
  return obstacles;
}

export function detectCollisions(state: VehicleState, model: VehicleModel, obstacles: Obstacle[]): CollisionEvent[] {
  const config = model.config;
  const body = carBodyPolygon(state, config);
  const mirrors = carMirrorPolygons(state, config);
  const contacts = new Map<string, CollisionEvent>();

  const register = (obstacle: Obstacle, part: CollisionEvent['part'], polygon: ReturnType<typeof boxPolygon>): void => {
    const contact = satContact(polygon, obstacle.polygon);
    if (!contact) return;
    const previous = contacts.get(obstacle.id);
    if (!previous || contact.depth > previous.depth) {
      contacts.set(obstacle.id, {
        obstacle: obstacle.id,
        kind: obstacle.kind,
        part,
        normal: contact.normal,
        depth: contact.depth,
        blocking: obstacle.kind !== 'curb',
      });
    }
  };

  for (const obstacle of obstacles) {
    if (obstacle.kind === 'curb') {
      const radius = config.tire.rolling_radius;
      const height = Math.min(obstacle.height, radius);
      const effectiveRadius = Math.sqrt(Math.max(0, 2 * radius * height - height * height));
      for (const wheel of carWheelPolygons(state, model, effectiveRadius)) register(obstacle, 'wheel', wheel);
      if (obstacle.height > config.ground_clearance) register(obstacle, 'body', body);
    } else {
      register(obstacle, 'body', body);
      for (const mirror of mirrors) register(obstacle, 'mirror', mirror);
      for (const wheel of carWheelPolygons(state, model)) register(obstacle, 'wheel', wheel);
    }
  }
  return [...contacts.values()];
}
