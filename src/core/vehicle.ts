import type { ControlAction, Gear, Pose, VehicleState } from './types.ts';

export interface VehicleConfig {
  length: number;
  width: number;
  height: number;
  ground_clearance: number;
  wheelbase: number;
  front_track: number;
  wheel_y: number;
  steer_inner_max: number;
  steer_outer_max: number;
  tire: {
    rolling_radius: number;
    wheel_width: number;
  };
  mirror: {
    x: number;
    y: number;
    size: [number, number];
  };
  body_outline: [number, number][];
}

export const VEHICLE_MOTION = {
  maxSpeed: 1.20,
  maxWheelAngle: 540,
  wheelStepDegrees: 90,
} as const;

const DEG = Math.PI / 180;
const clamp = (value: number, minimum: number, maximum: number): number => Math.max(minimum, Math.min(maximum, value));

/** Calibration from docs/vehicle.md, normalized to the measured full-lock endpoint. */
const ANGLE_CALIBRATION: [number, number][] = [[2.5, 0.327], [21.66, 0.44], [39.7, 0.67]];

function calibrationAt(innerDegrees: number): number {
  if (innerDegrees <= ANGLE_CALIBRATION[0][0]) return ANGLE_CALIBRATION[0][1];
  for (let index = 1; index < ANGLE_CALIBRATION.length; index++) {
    const [x1, y1] = ANGLE_CALIBRATION[index];
    if (innerDegrees <= x1) {
      const [x0, y0] = ANGLE_CALIBRATION[index - 1];
      const t = (innerDegrees - x0) / (x1 - x0);
      return y0 + (y1 - y0) * t;
    }
  }
  return ANGLE_CALIBRATION[ANGLE_CALIBRATION.length - 1][1];
}

export function parseVehicleConfig(value: unknown): VehicleConfig {
  const config = value as VehicleConfig;
  const numbers = ['length', 'width', 'height', 'ground_clearance', 'wheelbase', 'front_track', 'wheel_y', 'steer_inner_max', 'steer_outer_max'] as const;
  for (const key of numbers) {
    if (!Number.isFinite(config?.[key])) throw new Error(`vehicle ${key} must be numeric`);
  }
  if (!Array.isArray(config.body_outline) || config.body_outline.length < 3) throw new Error('vehicle body_outline is missing');
  return config;
}

export class VehicleModel {
  readonly config: VehicleConfig;
  readonly maxSpeed = VEHICLE_MOTION.maxSpeed;
  readonly maxWheelAngle = VEHICLE_MOTION.maxWheelAngle;

  constructor(config: VehicleConfig) {
    this.config = config;
  }

  initialState(pose: Pose): VehicleState {
    return {
      ...pose,
      speed: 0,
      steeringWheel: 0,
      innerSteer: 0,
      outerSteer: 0,
      equivalentSteer: 0,
      distance: 0,
      gear: 0,
    };
  }

  steering(steeringWheel: number): { inner: number; outer: number; equivalent: number; frontLeft: number; frontRight: number } {
    const sign = steeringWheel >= 0 ? 1 : -1;
    const fraction = clamp(Math.abs(steeringWheel) / this.maxWheelAngle, 0, 1);
    const innerMagnitude = fraction * this.config.steer_inner_max;
    if (innerMagnitude < 1e-8) return { inner: 0, outer: 0, equivalent: 0, frontLeft: 0, frontRight: 0 };

    const innerRadians = innerMagnitude * DEG;
    const tangent = Math.tan(innerRadians);
    const idealOuter = Math.atan(this.config.wheelbase * tangent / (this.config.wheelbase + this.config.front_track * tangent));
    const linearOuter = innerRadians * this.config.steer_outer_max / this.config.steer_inner_max;
    const blend = calibrationAt(innerMagnitude) / 0.67;
    const outerMagnitude = Math.min(this.config.steer_outer_max * DEG, idealOuter * (1 - blend) + linearOuter * blend);
    const radius = this.config.wheelbase / tangent + this.config.front_track / 2;
    const equivalentMagnitude = Math.atan(this.config.wheelbase / radius);
    const inner = sign * innerRadians;
    const outer = sign * outerMagnitude;
    return {
      inner,
      outer,
      equivalent: sign * equivalentMagnitude,
      frontLeft: sign > 0 ? inner : outer,
      frontRight: sign > 0 ? outer : inner,
    };
  }

  step(state: VehicleState, action: ControlAction, dt: number): VehicleState {
    const steeringWheel = clamp(action.steeringWheel, -this.maxWheelAngle, this.maxWheelAngle);
    const gear: Gear = action.gear;
    const steering = this.steering(steeringWheel);
    const speed = gear * this.maxSpeed;
    const omega = speed / this.config.wheelbase * Math.tan(steering.equivalent);
    let x = state.x;
    let y = state.y;
    const nextHeading = state.heading + omega * dt;
    if (Math.abs(omega) < 1e-9) {
      x += speed * Math.cos(state.heading) * dt;
      y += speed * Math.sin(state.heading) * dt;
    } else {
      const radius = speed / omega;
      x += radius * (Math.sin(nextHeading) - Math.sin(state.heading));
      y += radius * (-Math.cos(nextHeading) + Math.cos(state.heading));
    }
    return {
      x,
      y,
      heading: nextHeading,
      speed,
      steeringWheel,
      innerSteer: steering.inner,
      outerSteer: steering.outer,
      equivalentSteer: steering.equivalent,
      distance: state.distance + Math.abs(speed * dt),
      gear,
    };
  }
}
