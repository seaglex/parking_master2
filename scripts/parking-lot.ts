import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

export type Box = [number, number, number, number];
export type AreaKind = 'wall' | 'curb' | 'slot_perpendicular' | 'slot_parallel';

export interface ParkedCar {
  index: number;
  model?: string;
}

export interface Area {
  name: string;
  kind: AreaKind;
  box: Box;
  height?: number;
  heading?: number;
  cars?: ParkedCar[];
}

export interface SceneConfig {
  vehicle_asset: string;
  slot_sizes: {
    slot_perpendicular: [number, number];
    slot_parallel: [number, number];
  };
  player_start: [number, number, number];
  areas: Area[];
}

export interface Issue {
  message: string;
}

export interface Slot {
  area: string;
  index: number;
  center: [number, number];
  heading: number;
  length: number;
  width: number;
  parkedCar?: ParkedCar;
}

export interface SlotBand {
  area: Area;
  slots: Slot[];
}

const AREA_KINDS = new Set<AreaKind>(['wall', 'curb', 'slot_perpendicular', 'slot_parallel']);
const EPSILON = 1e-8;

function finiteNumbers(value: unknown, length: number): value is number[] {
  return Array.isArray(value) && value.length === length && value.every((item) => typeof item === 'number' && Number.isFinite(item));
}

export function parseScene(text: string): SceneConfig {
  const scene = parse(text) as SceneConfig;
  if (!scene || typeof scene !== 'object') throw new Error('Scene root must be an object');
  if (typeof scene.vehicle_asset !== 'string') throw new Error('vehicle_asset must be a string');
  if (!finiteNumbers(scene.player_start, 3)) throw new Error('player_start must be [x, y, heading]');
  if (!finiteNumbers(scene.slot_sizes?.slot_perpendicular, 2) || !finiteNumbers(scene.slot_sizes?.slot_parallel, 2)) {
    throw new Error('slot_sizes must contain two [length, width] entries');
  }
  if (!Array.isArray(scene.areas)) throw new Error('areas must be a list');
  for (const [index, area] of scene.areas.entries()) {
    if (!area || typeof area.name !== 'string' || !AREA_KINDS.has(area.kind)) {
      throw new Error(`areas[${index}] needs a valid name and kind`);
    }
    if (!finiteNumbers(area.box, 4)) throw new Error(`areas[${index}].box must be [xmin, ymin, xmax, ymax]`);
    if ((area.kind === 'slot_perpendicular' || area.kind === 'slot_parallel') && typeof area.heading !== 'number') {
      throw new Error(`${area.name}: slot heading is required`);
    }
  }
  return scene;
}

export function loadScene(path: string): SceneConfig {
  return parseScene(readFileSync(path, 'utf8'));
}

export function overlapArea(a: Box, b: Box): number {
  const width = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const height = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return width > EPSILON && height > EPSILON ? width * height : 0;
}

function normalizedHeading(heading: number): number {
  return ((heading % 360) + 360) % 360;
}

export function layoutSlotBand(scene: SceneConfig, area: Area): SlotBand {
  if (area.kind !== 'slot_perpendicular' && area.kind !== 'slot_parallel') {
    throw new Error(`${area.name} is not a slot band`);
  }
  const heading = normalizedHeading(area.heading ?? 0);
  if (heading % 90 !== 0) throw new Error(`${area.name}: heading must be a multiple of 90 degrees`);
  const [length, width] = scene.slot_sizes[area.kind];
  const [xmin, ymin, xmax, ymax] = area.box;
  const boxWidth = xmax - xmin;
  const boxDepth = ymax - ymin;
  const alongX = heading === 0 || heading === 180;
  const perpendicular = area.kind === 'slot_perpendicular';
  const arrangementLength = perpendicular
    ? (alongX ? boxDepth : boxWidth)
    : (alongX ? boxWidth : boxDepth);
  const pitch = perpendicular ? width : length;
  const count = Math.floor((arrangementLength + EPSILON) / pitch);
  if (count < 1) throw new Error(`${area.name}: no complete slot fits in the box`);
  if (Math.abs(arrangementLength - count * pitch) > EPSILON) {
    throw new Error(`${area.name}: arrangement length ${arrangementLength} is not an integer multiple of ${pitch}`);
  }
  const longitudinalSize = perpendicular
    ? (alongX ? boxWidth : boxDepth)
    : (alongX ? boxDepth : boxWidth);
  const requiredLongitudinal = perpendicular ? length : width;
  if (Math.abs(longitudinalSize - requiredLongitudinal) > EPSILON) {
    throw new Error(`${area.name}: band depth ${longitudinalSize} must equal ${requiredLongitudinal}`);
  }

  const usedLength = count * pitch;
  const arrangeX = perpendicular ? !alongX : alongX;
  const startX = xmin + (boxWidth - (arrangeX ? usedLength : 0)) / 2;
  const startY = ymin + (boxDepth - (arrangeX ? 0 : usedLength)) / 2;
  const centerX = (xmin + xmax) / 2;
  const centerY = (ymin + ymax) / 2;
  const slots: Slot[] = Array.from({ length: count }, (_, index) => {
    const along = (index + 0.5) * pitch;
    let center: [number, number];
    if (perpendicular) {
      center = alongX ? [centerX, startY + along] : [startX + along, centerY];
    } else {
      center = alongX ? [startX + along, centerY] : [centerX, startY + along];
    }
    const parkedCar = area.cars?.find((car) => car.index === index);
    return { area: area.name, index, center, heading, length, width, parkedCar };
  });
  return { area, slots };
}

export function layoutAllSlots(scene: SceneConfig): SlotBand[] {
  return scene.areas
    .filter((area) => area.kind === 'slot_perpendicular' || area.kind === 'slot_parallel')
    .map((area) => layoutSlotBand(scene, area));
}

export function validateScene(scene: SceneConfig): Issue[] {
  const issues: Issue[] = [];
  const names = new Set<string>();
  for (const [kind, size] of Object.entries(scene.slot_sizes)) {
    if (size.some((value) => value <= 0)) issues.push({ message: `${kind}: slot dimensions must be positive` });
  }
  for (const area of scene.areas) {
    if (names.has(area.name)) issues.push({ message: `Duplicate area name: ${area.name}` });
    names.add(area.name);
    const [xmin, ymin, xmax, ymax] = area.box;
    if (!(xmax > xmin && ymax > ymin)) issues.push({ message: `${area.name}: box must have positive width and height` });
    if (area.kind === 'slot_perpendicular' || area.kind === 'slot_parallel') {
      try {
        const band = layoutSlotBand(scene, area);
        const indices = new Set<number>();
        for (const car of area.cars ?? []) {
          if (!Number.isInteger(car.index) || car.index < 0 || car.index >= band.slots.length) {
            issues.push({ message: `${area.name}: car index ${car.index} is outside 0..${band.slots.length - 1}` });
          }
          if (indices.has(car.index)) issues.push({ message: `${area.name}: duplicate car index ${car.index}` });
          indices.add(car.index);
        }
      } catch (error) {
        issues.push({ message: error instanceof Error ? error.message : String(error) });
      }
    }
  }
  for (let i = 0; i < scene.areas.length; i++) {
    for (let j = i + 1; j < scene.areas.length; j++) {
      const a = scene.areas[i];
      const b = scene.areas[j];
      const area = overlapArea(a.box, b.box);
      if (area > 0) issues.push({ message: `OVERLAP ${a.name} <> ${b.name}: ${area.toFixed(6)} m²` });
    }
  }
  return issues;
}

export function slotCorners(slot: Slot): [number, number][] {
  const angle = slot.heading * Math.PI / 180;
  const forward: [number, number] = [Math.cos(angle), Math.sin(angle)];
  const left: [number, number] = [-Math.sin(angle), Math.cos(angle)];
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([along, side]) => [
    slot.center[0] + forward[0] * along * slot.length / 2 + left[0] * side * slot.width / 2,
    slot.center[1] + forward[1] * along * slot.length / 2 + left[1] * side * slot.width / 2,
  ]);
}
