export interface Vec2 {
  x: number;
  y: number;
}

export interface Pose {
  x: number;
  y: number;
  heading: number;
}

export type Gear = -1 | 0 | 1;

export interface ControlAction {
  gear: Gear;
  steeringWheel: number;
}

export interface VehicleState extends Pose {
  speed: number;
  steeringWheel: number;
  innerSteer: number;
  outerSteer: number;
  equivalentSteer: number;
  distance: number;
  gear: Gear;
}

export interface TargetSlot {
  id: string;
  area: string;
  index: number;
  center: Vec2;
  heading: number;
  length: number;
  width: number;
  occupied: boolean;
}

export type CollisionKind = 'wall' | 'curb' | 'car';

export interface CollisionEvent {
  obstacle: string;
  kind: CollisionKind;
  part: 'body' | 'mirror' | 'wheel';
  normal: Vec2;
  depth: number;
  blocking: boolean;
}

export interface ParkingClearances {
  front: number;
  rear: number;
  left: number;
  right: number;
  minimum: number;
  inside: boolean;
}
