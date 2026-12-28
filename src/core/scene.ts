import type { Pose, TargetSlot, Vec2 } from './types.ts';
import type { VehicleConfig } from './vehicle.ts';

export type AreaKind = 'wall' | 'curb' | 'slot_perpendicular' | 'slot_parallel';
export type Box = [number, number, number, number];

export interface ParkedCarConfig {
  index: number;
  model?: string;
}

export interface ParkArea {
  name: string;
  kind: AreaKind;
  box: Box;
  height?: number;
  heading?: number;
  cars?: ParkedCarConfig[];
}

export interface ParkConfig {
  vehicle_asset: string;
  slot_sizes: {
    slot_perpendicular: [number, number];
    slot_parallel: [number, number];
  };
  player_start: [number, number, number];
  areas: ParkArea[];
}

export interface SceneSlot extends TargetSlot {
  parkedCar?: ParkedCarConfig;
}

const DEG = Math.PI / 180;
const EPSILON = 1e-7;

export function parseParkConfig(value: unknown): ParkConfig {
  const config = value as ParkConfig;
  if (!config || !Array.isArray(config.areas) || !Array.isArray(config.player_start)) throw new Error('Invalid parking scene');
  if (!config.slot_sizes?.slot_perpendicular || !config.slot_sizes?.slot_parallel) throw new Error('Missing slot sizes');
  for (const area of config.areas) {
    if (!area.name || !Array.isArray(area.box) || area.box.length !== 4) throw new Error('Invalid area box');
  }
  return config;
}

function normalizedHeading(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

function layoutArea(config: ParkConfig, area: ParkArea): SceneSlot[] {
  if (area.kind !== 'slot_perpendicular' && area.kind !== 'slot_parallel') return [];
  const heading = normalizedHeading(area.heading ?? 0);
  if (heading % 90 !== 0) throw new Error(`${area.name}: only cardinal headings are supported`);
  const [length, width] = config.slot_sizes[area.kind];
  const [xmin, ymin, xmax, ymax] = area.box;
  const boxWidth = xmax - xmin;
  const boxDepth = ymax - ymin;
  const alongX = heading === 0 || heading === 180;
  const perpendicular = area.kind === 'slot_perpendicular';
  const arrangement = perpendicular ? (alongX ? boxDepth : boxWidth) : (alongX ? boxWidth : boxDepth);
  const pitch = perpendicular ? width : length;
  const count = Math.floor((arrangement + EPSILON) / pitch);
  if (count < 1 || Math.abs(arrangement - count * pitch) > EPSILON) throw new Error(`${area.name}: slot box does not fit an integer number of slots`);
  const bandDepth = perpendicular ? (alongX ? boxWidth : boxDepth) : (alongX ? boxDepth : boxWidth);
  const requiredDepth = perpendicular ? length : width;
  if (Math.abs(bandDepth - requiredDepth) > EPSILON) throw new Error(`${area.name}: invalid slot band depth`);

  const used = count * pitch;
  const arrangeX = perpendicular ? !alongX : alongX;
  const startX = xmin + (boxWidth - (arrangeX ? used : 0)) / 2;
  const startY = ymin + (boxDepth - (arrangeX ? 0 : used)) / 2;
  const centerX = (xmin + xmax) / 2;
  const centerY = (ymin + ymax) / 2;
  return Array.from({ length: count }, (_, index): SceneSlot => {
    const offset = (index + 0.5) * pitch;
    const center: Vec2 = perpendicular
      ? (alongX ? { x: centerX, y: startY + offset } : { x: startX + offset, y: centerY })
      : (alongX ? { x: startX + offset, y: centerY } : { x: centerX, y: startY + offset });
    const parkedCar = area.cars?.find((car) => car.index === index);
    return {
      id: `${area.name}:${index}`,
      area: area.name,
      index,
      center,
      heading: heading * DEG,
      length,
      width,
      occupied: parkedCar !== undefined,
      parkedCar,
    };
  });
}

export class ParkingScene {
  readonly config: ParkConfig;
  readonly slots: SceneSlot[];

  constructor(config: ParkConfig) {
    this.config = config;
    this.slots = config.areas.flatMap((area) => layoutArea(config, area));
  }

  initialPose(): Pose {
    const [x, y, heading] = this.config.player_start;
    return { x, y, heading: heading * DEG };
  }

  slot(id: string): SceneSlot {
    const slot = this.slots.find((candidate) => candidate.id === id);
    if (!slot) throw new Error(`Unknown parking slot: ${id}`);
    return slot;
  }

  selectableSlots(): SceneSlot[] {
    return this.slots.filter((slot) => !slot.occupied);
  }

  parkedCarPose(slot: SceneSlot, vehicle: VehicleConfig): Pose {
    const xs = vehicle.body_outline.map((point) => point[0]);
    const bodyCenter = (Math.min(...xs) + Math.max(...xs)) / 2;
    return {
      x: slot.center.x - Math.cos(slot.heading) * bodyCenter,
      y: slot.center.y - Math.sin(slot.heading) * bodyCenter,
      heading: slot.heading,
    };
  }
}
