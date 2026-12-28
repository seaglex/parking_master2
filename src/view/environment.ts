import {
  BoxGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { assetUrl } from '../assets.ts';
import { orientedRectangle } from '../core/geometry.ts';
import { ParkingScene, type ParkArea } from '../core/scene.ts';
import type { TargetSlot, Vec2 } from '../core/types.ts';

async function loadTexture(path: string): Promise<Texture> {
  const texture = await new TextureLoader().loadAsync(assetUrl(`materials/${path}`));
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

export class EnvironmentView {
  readonly group = new Group();
  private readonly targetGroup = new Group();
  private readonly asphalt: Texture;
  private readonly concrete: Texture;
  private readonly brick: Texture;

  private constructor(private readonly parkingScene: ParkingScene, asphalt: Texture, concrete: Texture, brick: Texture) {
    this.asphalt = asphalt;
    this.concrete = concrete;
    this.brick = brick;
    this.group.add(this.targetGroup);
    this.buildGround();
    for (const area of parkingScene.config.areas) {
      if (area.kind === 'wall') this.buildWall(area);
      if (area.kind === 'curb') this.buildCurb(area);
    }
    for (const slot of parkingScene.slots) this.buildSlot(slot);
  }

  static async create(scene: ParkingScene): Promise<EnvironmentView> {
    const [asphalt, concrete, brick] = await Promise.all([
      loadTexture('asphalt.jpg'),
      loadTexture('curb_concrete.jpg'),
      loadTexture('red_brick_wall.jpg'),
    ]);
    return new EnvironmentView(scene, asphalt, concrete, brick);
  }

  private bounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    const xs = this.parkingScene.config.areas.flatMap((area) => [area.box[0], area.box[2]]);
    const ys = this.parkingScene.config.areas.flatMap((area) => [area.box[1], area.box[3]]);
    xs.push(this.parkingScene.config.player_start[0]);
    ys.push(this.parkingScene.config.player_start[1]);
    return { minX: Math.min(...xs) - 4, maxX: Math.max(...xs) + 4, minY: Math.min(...ys) - 4, maxY: Math.max(...ys) + 4 };
  }

  private buildGround(): void {
    const bounds = this.bounds();
    const width = bounds.maxX - bounds.minX;
    const depth = bounds.maxY - bounds.minY;
    const map = this.asphalt.clone();
    map.repeat.set(width / 2.5, depth / 2.5);
    map.needsUpdate = true;
    const material = new MeshStandardMaterial({ map, color: 0xb9c0c5, roughness: 0.97, metalness: 0 });
    const ground = new Mesh(new PlaneGeometry(width, depth), material);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((bounds.minX + bounds.maxX) / 2, -0.012, (bounds.minY + bounds.maxY) / 2);
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  private buildWall(area: ParkArea): void {
    const [xmin, ymin, xmax, ymax] = area.box;
    const width = xmax - xmin;
    const depth = ymax - ymin;
    const height = area.height ?? 2.0;
    const sideMap = this.brick.clone();
    sideMap.repeat.set(Math.max(width, depth) / 1.0, height / 1.2);
    sideMap.needsUpdate = true;
    const side = new MeshStandardMaterial({ map: sideMap, color: 0xd4b0a4, roughness: 0.92 });
    const capMap = this.concrete.clone();
    capMap.repeat.set(Math.max(width, 0.3), Math.max(depth, 0.3));
    capMap.needsUpdate = true;
    const cap = new MeshStandardMaterial({ map: capMap, color: 0xd5d0c5, roughness: 0.9 });
    const mesh = new Mesh(new BoxGeometry(width, height, depth), [side, side, cap, cap, side, side]);
    mesh.position.set((xmin + xmax) / 2, height / 2, (ymin + ymax) / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildCurb(area: ParkArea): void {
    const [xmin, ymin, xmax, ymax] = area.box;
    const width = xmax - xmin;
    const depth = ymax - ymin;
    const height = area.height ?? 0.15;
    const map = this.concrete.clone();
    map.repeat.set(Math.max(width, depth), 1);
    map.needsUpdate = true;
    const material = new MeshStandardMaterial({ map, color: 0xd8d5cb, roughness: 0.88 });
    const radius = Math.min(0.015, width / 4, depth / 4, height / 4);
    const mesh = new Mesh(new RoundedBoxGeometry(width, height, depth, 1, radius), material);
    mesh.position.set((xmin + xmax) / 2, height / 2, (ymin + ymax) / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private strip(start: Vec2, end: Vec2, color: Color | number, width = 0.055, height = 0.007): Mesh {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    const material = new MeshStandardMaterial({ color, roughness: 0.72, emissive: color, emissiveIntensity: 0.05 });
    const mesh = new Mesh(new BoxGeometry(length, height, width), material);
    mesh.position.set((start.x + end.x) / 2, height / 2 + 0.003, (start.y + end.y) / 2);
    mesh.rotation.y = -Math.atan2(dy, dx);
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildSlot(slot: TargetSlot): void {
    const corners = orientedRectangle(slot.center, slot.heading, slot.length, slot.width);
    for (let index = 0; index < 4; index++) {
      this.group.add(this.strip(corners[index], corners[(index + 1) % 4], 0xe8e6db));
    }
  }

  setTarget(targetId: string): void {
    this.targetGroup.clear();
    const slot = this.parkingScene.slot(targetId);
    const fill = new Mesh(
      new BoxGeometry(slot.length, 0.005, slot.width),
      new MeshStandardMaterial({ color: 0x35d49a, transparent: true, opacity: 0.19, roughness: 0.8, side: DoubleSide }),
    );
    fill.position.set(slot.center.x, 0.006, slot.center.y);
    fill.rotation.y = -slot.heading;
    this.targetGroup.add(fill);
    const corners = orientedRectangle(slot.center, slot.heading, slot.length, slot.width);
    for (let index = 0; index < 4; index++) {
      this.targetGroup.add(this.strip(corners[index], corners[(index + 1) % 4], 0x28e59c, 0.085, 0.012));
    }
  }
}
