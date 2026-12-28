#!/usr/bin/env node
/**
 * Validate sedan render geometry against its collision configuration.
 *
 * Model coordinates are glTF-like (X forward, Y up, Z left).
 * Config coordinates are (X forward, Y left, Z up).
 */

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { parse } from 'yaml';

type Vec2 = [number, number];
type Vec3 = [number, number, number];
type Level = 'pass' | 'fail' | 'info';

interface VehicleConfig {
  length: number;
  width: number;
  height: number;
  ground_clearance: number;
  wheelbase: number;
  front_track: number;
  wheel_y: number;
  tire: {
    rolling_radius: number;
    wheel_width: number;
  };
  mirror: {
    x: number;
    y: number;
    size: Vec2;
  };
  body_outline: Vec2[];
}

interface Gltf {
  asset?: { version?: string };
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: {
    name?: string;
    mesh?: number;
    translation?: Vec3;
    rotation?: [number, number, number, number];
    scale?: Vec3;
    matrix?: number[];
    children?: number[];
  }[];
  meshes?: { name?: string; primitives?: { attributes?: { POSITION?: number } }[] }[];
  accessors?: {
    bufferView?: number;
    byteOffset?: number;
    componentType?: number;
    count?: number;
    type?: string;
  }[];
  bufferViews?: {
    buffer?: number;
    byteOffset?: number;
    byteLength?: number;
    byteStride?: number;
  }[];
  buffers?: { byteLength?: number; uri?: string }[];
}

interface NodeGeometry {
  name: string;
  center: Vec3;
  points: Vec3[];
}

interface Rect {
  id: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

interface Check {
  level: Level;
  label: string;
  detail: string;
}

export class ValidationReport {
  readonly checks: Check[] = [];

  pass(label: string, detail = ''): void {
    this.checks.push({ level: 'pass', label, detail });
  }

  fail(label: string, detail: string): void {
    this.checks.push({ level: 'fail', label, detail });
  }

  info(label: string, detail: string): void {
    this.checks.push({ level: 'info', label, detail });
  }

  get failureCount(): number {
    return this.checks.filter((check) => check.level === 'fail').length;
  }

  print(): void {
    for (const check of this.checks) console.log(check.detail);
  }
}

function requiredNumber(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${path} must be a finite number`);
  }
  return value;
}

function validateConfigSchema(value: unknown): VehicleConfig {
  if (!value || typeof value !== 'object') throw new Error('YAML root must be an object');
  const config = value as VehicleConfig;
  for (const key of ['length', 'width', 'height', 'ground_clearance', 'wheelbase', 'front_track', 'wheel_y'] as const) {
    requiredNumber(config[key], key);
  }
  requiredNumber(config.tire?.rolling_radius, 'tire.rolling_radius');
  requiredNumber(config.tire?.wheel_width, 'tire.wheel_width');
  requiredNumber(config.mirror?.x, 'mirror.x');
  requiredNumber(config.mirror?.y, 'mirror.y');
  if (!Array.isArray(config.mirror?.size) || config.mirror.size.length !== 2) {
    throw new Error('mirror.size must contain two numbers');
  }
  requiredNumber(config.mirror.size[0], 'mirror.size[0]');
  requiredNumber(config.mirror.size[1], 'mirror.size[1]');
  if (!Array.isArray(config.body_outline) || config.body_outline.length < 3) {
    throw new Error('body_outline must contain at least three vertices');
  }
  config.body_outline.forEach((point, index) => {
    if (!Array.isArray(point) || point.length !== 2) throw new Error(`body_outline[${index}] must be [x, y]`);
    requiredNumber(point[0], `body_outline[${index}][0]`);
    requiredNumber(point[1], `body_outline[${index}][1]`);
  });
  return config;
}

function loadBuffers(gltf: Gltf, gltfPath: string): Buffer[] {
  const directory = dirname(gltfPath);
  return (gltf.buffers ?? []).map((buffer, index) => {
    if (!buffer.uri) throw new Error(`buffer ${index} has no URI; GLB is not supported by this glTF script`);
    if (buffer.uri.startsWith('data:')) {
      const match = /^data:.*?;base64,(.*)$/.exec(buffer.uri);
      if (!match) throw new Error(`buffer ${index} has an unsupported data URI`);
      return Buffer.from(match[1], 'base64');
    }
    const path = resolve(directory, decodeURIComponent(buffer.uri));
    const data = readFileSync(path);
    if (buffer.byteLength !== undefined && data.length < buffer.byteLength) {
      throw new Error(`buffer ${index} is shorter than declared: ${data.length} < ${buffer.byteLength}`);
    }
    return data;
  });
}

function accessorPositions(gltf: Gltf, buffers: Buffer[], accessorIndex: number): Vector3[] {
  const accessor = gltf.accessors?.[accessorIndex];
  if (!accessor || accessor.type !== 'VEC3' || accessor.componentType !== 5126 || !accessor.count) {
    throw new Error(`POSITION accessor ${accessorIndex} must be a non-empty float VEC3`);
  }
  const view = gltf.bufferViews?.[accessor.bufferView ?? -1];
  const buffer = buffers[view?.buffer ?? -1];
  if (!view || !buffer) throw new Error(`POSITION accessor ${accessorIndex} has no valid bufferView`);
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const stride = view.byteStride ?? 12;
  const required = start + (accessor.count - 1) * stride + 12;
  if (required > buffer.length) throw new Error(`POSITION accessor ${accessorIndex} reads beyond its buffer`);
  return Array.from({ length: accessor.count }, (_, index) => new Vector3(
    buffer.readFloatLE(start + index * stride),
    buffer.readFloatLE(start + index * stride + 4),
    buffer.readFloatLE(start + index * stride + 8),
  ));
}

function toConfigCoordinates(point: Vector3): Vec3 {
  return [point.x, point.z, point.y];
}

function loadModel(gltfPath: string): Map<string, NodeGeometry> {
  const gltf = JSON.parse(readFileSync(gltfPath, 'utf8')) as Gltf;
  if (gltf.asset?.version !== '2.0') throw new Error('Only glTF 2.0 is supported');
  const buffers = loadBuffers(gltf, gltfPath);
  const result = new Map<string, NodeGeometry>();
  const visited = new Set<number>();

  function visit(nodeIndex: number, parent: Matrix4): void {
    if (visited.has(nodeIndex)) throw new Error(`Node ${nodeIndex} occurs more than once in the scene graph`);
    visited.add(nodeIndex);
    const node = gltf.nodes?.[nodeIndex];
    if (!node) throw new Error(`Scene references missing node ${nodeIndex}`);
    const local = node.matrix
      ? new Matrix4().fromArray(node.matrix)
      : new Matrix4().compose(
          new Vector3(...(node.translation ?? [0, 0, 0])),
          new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
          new Vector3(...(node.scale ?? [1, 1, 1])),
        );
    const world = new Matrix4().multiplyMatrices(parent, local);
    if (node.mesh !== undefined) {
      const mesh = gltf.meshes?.[node.mesh];
      if (!mesh) throw new Error(`Node ${nodeIndex} references missing mesh ${node.mesh}`);
      const name = node.name ?? mesh.name ?? `node-${nodeIndex}`;
      if (result.has(name)) throw new Error(`Duplicate mesh node name: ${name}`);
      const points: Vec3[] = [];
      for (const primitive of mesh.primitives ?? []) {
        const position = primitive.attributes?.POSITION;
        if (position === undefined) continue;
        for (const point of accessorPositions(gltf, buffers, position)) {
          points.push(toConfigCoordinates(point.applyMatrix4(world)));
        }
      }
      result.set(name, { name, center: toConfigCoordinates(new Vector3().setFromMatrixPosition(world)), points });
    }
    for (const child of node.children ?? []) visit(child, world);
  }

  const sceneIndex = gltf.scene ?? 0;
  const roots = gltf.scenes?.[sceneIndex]?.nodes;
  if (!roots) throw new Error(`Missing glTF scene ${sceneIndex}`);
  for (const root of roots) visit(root, new Matrix4());
  return result;
}

function signedArea(outline: Vec2[]): number {
  return outline.reduce((area, point, index) => {
    const next = outline[(index + 1) % outline.length];
    return area + point[0] * next[1] - next[0] * point[1];
  }, 0) / 2;
}

function pointSegmentDistance(point: Vec2, start: Vec2, end: Vec2): number {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
    ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lengthSquared));
  return Math.hypot(point[0] - start[0] - t * dx, point[1] - start[1] - t * dy);
}

function polygonDistance(point: Vec2, outline: Vec2[], orientation: number): number {
  let minimumSigned = Infinity;
  let minimumDistance = Infinity;
  for (let index = 0; index < outline.length; index++) {
    const start = outline[index];
    const end = outline[(index + 1) % outline.length];
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const cross = dx * (point[1] - start[1]) - dy * (point[0] - start[0]);
    minimumSigned = Math.min(minimumSigned, orientation * cross / Math.hypot(dx, dy));
    minimumDistance = Math.min(minimumDistance, pointSegmentDistance(point, start, end));
  }
  return minimumSigned >= 0 ? 0 : minimumDistance;
}

function rectDistance(point: Vec2, rect: Rect): number {
  const dx = Math.max(rect.xMin - point[0], 0, point[0] - rect.xMax);
  const dy = Math.max(rect.yMin - point[1], 0, point[1] - rect.yMax);
  return Math.hypot(dx, dy);
}

function mirrorRects(config: VehicleConfig): Rect[] {
  const halfX = config.mirror.size[0] / 2;
  const halfY = config.mirror.size[1] / 2;
  return [1, -1].map((side) => ({
    id: side > 0 ? 'left' : 'right',
    xMin: config.mirror.x - halfX,
    xMax: config.mirror.x + halfX,
    yMin: side * config.mirror.y - halfY,
    yMax: side * config.mirror.y + halfY,
  }));
}

interface OverflowStats {
  total: number;
  out: number;
  max: number;
}

function validateProjectionAndHeight(
  model: Map<string, NodeGeometry>,
  config: VehicleConfig,
  report: ValidationReport,
  tolerance: number,
): void {
  const body = model.get('body');
  if (!body) {
    report.fail('body', 'missing body node');
    return;
  }
  const outline = config.body_outline;
  const area = signedArea(outline);
  if (Math.abs(area) < 1e-12) {
    report.fail('body_outline geometry', 'polygon has zero area');
    return;
  }
  const turns = outline.map((point, index) => {
    const next = outline[(index + 1) % outline.length];
    const after = outline[(index + 2) % outline.length];
    const a = next[0] - point[0];
    const b = next[1] - point[1];
    const c = after[0] - next[0];
    const d = after[1] - next[1];
    return a * d - b * c;
  }).filter((turn) => Math.abs(turn) > 1e-10);
  if (!turns.every((turn) => Math.sign(turn) === Math.sign(area))) {
    report.fail('body_outline convexity', 'projection union requires a convex body outline');
    return;
  }

  const makeStats = (): OverflowStats[] => Array.from({ length: 4 }, () => ({ total: 0, out: 0, max: 0 }));
  const bodyStats = makeStats();
  const mirrorStats = { left: makeStats(), right: makeStats() };
  const directionAt = (point: Vec3, centerX: number, centerY: number): number => {
    const angle = (Math.atan2(point[1] - centerY, point[0] - centerX) + Math.PI * 2) % (Math.PI * 2);
    return Math.round(angle / (Math.PI / 2)) % 4;
  };
  const update = (stat: OverflowStats, distance: number): void => {
    stat.total++;
    if (distance <= tolerance) return;
    stat.out++;
    stat.max = Math.max(stat.max, distance * 1000);
  };

  const orientation = area > 0 ? 1 : -1;
  const rects = mirrorRects(config);
  const xs = outline.map((point) => point[0]);
  const ys = outline.map((point) => point[1]);
  const bodyCenterX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const bodyCenterY = (Math.min(...ys) + Math.max(...ys)) / 2;

  for (const point of body.points) {
    const xy: Vec2 = [point[0], point[1]];
    const bodyDistance = polygonDistance(xy, outline, orientation);
    const mirror = rects.find((rect) =>
      Math.abs(point[0] - config.mirror.x) <= config.mirror.size[0] / 2 + 0.1 &&
      Math.sign(point[1]) === Math.sign((rect.yMin + rect.yMax) / 2));
    if (mirror) {
      const direction = directionAt(point, (mirror.xMin + mirror.xMax) / 2, (mirror.yMin + mirror.yMax) / 2);
      const side = mirror.id === 'left' ? 'left' : 'right';
      update(mirrorStats[side][direction], Math.min(bodyDistance, rectDistance(xy, mirror)));
    } else {
      const direction = directionAt(point, bodyCenterX, bodyCenterY);
      update(bodyStats[direction], bodyDistance);
    }
  }

  const rows: string[][] = [['type', 'total', 'out', 'max(mm)']];
  const addRow = (type: string, stat: OverflowStats): void => {
    rows.push([type, String(stat.total), String(stat.out), stat.max.toFixed(3)]);
  };
  const directionSuffixes = ['x+', 'y+', 'x-', 'y-'];
  bodyStats.forEach((stat, index) => addRow(`outline_${directionSuffixes[index]}`, stat));
  for (const side of ['left', 'right'] as const) {
    const mirrorOrder = side === 'left' ? [0, 2, 1] : [0, 2, 3];
    for (const direction of mirrorOrder) {
      addRow(`${side}-mirror-${directionSuffixes[direction]}`, mirrorStats[side][direction]);
    }
  }

  const highest = body.points.reduce((a, b) => a[2] > b[2] ? a : b);
  const lowest = body.points.reduce((a, b) => a[2] < b[2] ? a : b);
  const heightExceedCount = body.points.filter((point) => point[2] > config.height + tolerance).length;
  const maximumOverflow = Math.max(0, highest[2] - config.height) * 1000;
  rows.push(['top', String(body.points.length), String(heightExceedCount), maximumOverflow.toFixed(3)]);
  const bottomExceedCount = body.points.filter((point) => point[2] < config.ground_clearance - tolerance).length;
  const maximumUnderflow = Math.max(0, config.ground_clearance - lowest[2]) * 1000;
  rows.push(['bottom', String(body.points.length), String(bottomExceedCount), maximumUnderflow.toFixed(3)]);
  const summary = rows.map((row) => row.join('\t')).join('\n');
  const projectionOverflows = [...bodyStats, ...mirrorStats.left, ...mirrorStats.right]
    .reduce((sum, stat) => sum + stat.out, 0);
  if (projectionOverflows > 0 || heightExceedCount > 0) report.fail('body', summary);
  else report.pass('body', summary);
}

export function validateSedan(gltfPath: string, yamlPath: string, tolerance = 0.005): ValidationReport {
  if (!(tolerance >= 0) || !Number.isFinite(tolerance)) throw new Error('tolerance must be a non-negative number');
  const config = validateConfigSchema(parse(readFileSync(yamlPath, 'utf8')));
  const model = loadModel(gltfPath);
  const report = new ValidationReport();
  validateProjectionAndHeight(model, config, report, tolerance);
  return report;
}

function resolveModelFiles(modelDir: string): { gltfPath: string; yamlPath: string } {
  const files = readdirSync(modelDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);
  const models = files.filter((name) => name.toLowerCase().endsWith('.gltf'));
  const configs = files.filter((name) => /\.ya?ml$/i.test(name));
  if (models.length !== 1) throw new Error(`Expected one .gltf in ${modelDir}, found ${models.length}`);
  if (configs.length !== 1) throw new Error(`Expected one .yaml/.yml in ${modelDir}, found ${configs.length}`);
  return { gltfPath: resolve(modelDir, models[0]), yamlPath: resolve(modelDir, configs[0]) };
}

function printHelp(): void {
  console.log(`Usage: node scripts/validate-sedan.ts [model-dir] [--tolerance metres]\n\nDefaults:\n  model-dir    assets/sedan1\n  --tolerance  0.005\n\nThe directory must contain exactly one .gltf and one .yaml/.yml file.`);
}

function main(args: string[]): void {
  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    return;
  }
  const toleranceIndex = args.indexOf('--tolerance');
  const tolerance = toleranceIndex >= 0 ? Number(args[toleranceIndex + 1]) : 0.005;
  const positional = toleranceIndex >= 0
    ? args.filter((_, index) => index !== toleranceIndex && index !== toleranceIndex + 1)
    : [...args];
  const scriptDirectory = dirname(fileURLToPath(import.meta.url));
  const modelDir = resolve(positional[0] ?? resolve(scriptDirectory, '../assets/sedan1'));
  try {
    if (positional.length > 1) throw new Error('Expected only one model directory');
    const { gltfPath, yamlPath } = resolveModelFiles(modelDir);
    const report = validateSedan(gltfPath, yamlPath, tolerance);
    report.print();
    if (report.failureCount > 0) process.exitCode = 1;
  } catch (error) {
    console.error(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2));
}
