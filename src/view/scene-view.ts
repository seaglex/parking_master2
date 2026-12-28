import { HemisphereLight, PCFSoftShadowMap, Scene, SRGBColorSpace, WebGLRenderer, ACESFilmicToneMapping, DirectionalLight, Color, Fog } from 'three';
import { ParkingScene } from '../core/scene.ts';
import type { VehicleConfig } from '../core/vehicle.ts';
import { EnvironmentView } from './environment.ts';
import { VehicleView } from './vehicle.ts';
import { CameraController, type CameraMode, type ProjectionMode } from './camera.ts';
import type { VehicleState } from '../core/types.ts';

export class SceneView {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera: CameraController;
  readonly environment: EnvironmentView;
  readonly player: VehicleView;

  constructor(
    container: HTMLElement,
    parkingScene: ParkingScene,
    vehicle: VehicleConfig,
    player: VehicleView,
    environment: EnvironmentView,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.scene.background = new Color(0xdbe3e8);
    this.scene.fog = new Fog(0xdbe3e8, 35, 75);
    this.scene.add(new HemisphereLight(0xf4f8ff, 0x78806f, 2.2));
    const sun = new DirectionalLight(0xfff4df, 3.2);
    sun.position.set(10, 20, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 22;
    sun.shadow.camera.bottom = -22;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 55;
    sun.shadow.bias = -0.0003;
    this.scene.add(sun);
    this.environment = environment;
    this.scene.add(environment.group);
    this.player = player;
    this.scene.add(player.root);
    for (const slot of parkingScene.slots.filter((candidate) => candidate.occupied)) {
      const parked = player.clone();
      parked.setPose(parkingScene.parkedCarPose(slot, vehicle));
      this.scene.add(parked.root);
    }
    this.camera = new CameraController(this.renderer, parkingScene);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setTarget(targetId: string): void {
    this.environment.setTarget(targetId);
  }

  setCameraMode(mode: CameraMode): void {
    this.camera.setMode(mode, this.player.currentPose);
  }

  setProjection(mode: ProjectionMode): void {
    this.camera.setProjection(mode);
  }

  update(state: VehicleState): void {
    this.player.update(state);
    this.camera.update(state);
    this.renderer.render(this.scene, this.camera.active);
  }

  private resize(): void {
    const width = this.renderer.domElement.parentElement?.clientWidth ?? window.innerWidth;
    const height = this.renderer.domElement.parentElement?.clientHeight ?? window.innerHeight;
    this.renderer.setSize(width, height);
    this.camera.resize(width / height);
  }
}
