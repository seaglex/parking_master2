import { detectCollisions, buildObstacles, type Obstacle } from './collision.ts';
import { dot, scale, sub } from './geometry.ts';
import { isParked, parkingClearances } from './parking.ts';
import { ParkingScene } from './scene.ts';
import type { CollisionEvent, ControlAction, ParkingClearances, Pose, VehicleState } from './types.ts';
import { VehicleModel, type VehicleConfig } from './vehicle.ts';

export interface StepResult {
  state: VehicleState;
  events: CollisionEvent[];
  success: boolean;
  terminated: boolean;
  tick: number;
}

export interface ResetOptions {
  pose?: Pose;
  targetId?: string;
}

export class Simulator {
  readonly vehicle: VehicleModel;
  readonly scene: ParkingScene;
  readonly obstacles: Obstacle[];
  readonly dt: number;
  state: VehicleState;
  targetId: string;
  success = false;
  tick = 0;
  contacts: CollisionEvent[] = [];

  constructor(vehicle: VehicleConfig, scene: ParkingScene, dt = 1 / 60) {
    this.vehicle = new VehicleModel(vehicle);
    this.scene = scene;
    this.obstacles = buildObstacles(scene, vehicle);
    this.dt = dt;
    const target = scene.selectableSlots()[0];
    if (!target) throw new Error('Scene has no empty target slots');
    this.targetId = target.id;
    this.state = this.vehicle.initialState(scene.initialPose());
  }

  reset(options: ResetOptions = {}): VehicleState {
    if (options.targetId) this.targetId = options.targetId;
    this.state = this.vehicle.initialState(options.pose ?? this.scene.initialPose());
    this.success = false;
    this.tick = 0;
    this.contacts = [];
    return this.state;
  }

  setTarget(targetId: string): void {
    const slot = this.scene.slot(targetId);
    if (slot.occupied) throw new Error('An occupied slot cannot be the target');
    this.targetId = targetId;
    this.success = isParked(this.state, this.vehicle.config, slot);
  }

  setPose(pose: Pose): void {
    this.state = { ...this.state, ...pose, speed: 0, gear: 0, distance: 0 };
    this.success = isParked(this.state, this.vehicle.config, this.scene.slot(this.targetId));
    this.contacts = detectCollisions(this.state, this.vehicle, this.obstacles);
  }

  clearances(): ParkingClearances {
    return parkingClearances(this.state, this.vehicle.config, this.scene.slot(this.targetId));
  }

  step(action: ControlAction): StepResult {
    if (this.success) {
      this.state = { ...this.state, speed: 0, gear: 0 };
      return { state: this.state, events: [], success: true, terminated: true, tick: this.tick };
    }
    const candidate = this.vehicle.step(this.state, action, this.dt);
    let events = detectCollisions(candidate, this.vehicle, this.obstacles);
    let accepted = candidate;
    const blocking = events.filter((event) => event.blocking);
    if (blocking.length > 0) {
      let movement = { x: candidate.x - this.state.x, y: candidate.y - this.state.y };
      for (const event of blocking) {
        const inward = dot(movement, event.normal);
        if (inward < 0) movement = sub(movement, scale(event.normal, inward));
      }
      const projected: VehicleState = {
        ...candidate,
        x: this.state.x + movement.x,
        y: this.state.y + movement.y,
        heading: this.state.heading,
        distance: this.state.distance + Math.hypot(movement.x, movement.y),
      };
      const projectedEvents = detectCollisions(projected, this.vehicle, this.obstacles);
      if (!projectedEvents.some((event) => event.blocking)) {
        accepted = projected;
        events = [...events, ...projectedEvents.filter((event) => !event.blocking)];
      } else {
        accepted = {
          ...candidate,
          x: this.state.x,
          y: this.state.y,
          heading: this.state.heading,
          speed: 0,
          distance: this.state.distance,
        };
      }
    }
    this.state = accepted;
    this.tick++;
    this.success = isParked(this.state, this.vehicle.config, this.scene.slot(this.targetId));
    this.contacts = detectCollisions(this.state, this.vehicle, this.obstacles);
    return { state: this.state, events, success: this.success, terminated: this.success, tick: this.tick };
  }
}
