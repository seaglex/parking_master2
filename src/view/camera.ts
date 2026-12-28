import { OrthographicCamera, PerspectiveCamera, Vector3, type Camera, type WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ParkingScene } from '../core/scene.ts';
import type { Pose } from '../core/types.ts';

export type CameraMode = 'overview' | 'follow' | 'top';
export type ProjectionMode = 'orthographic' | 'perspective';

export class CameraController {
  active: Camera;
  projection: ProjectionMode = 'orthographic';
  mode: CameraMode = 'overview';
  private orthographic: OrthographicCamera;
  private perspective: PerspectiveCamera;
  private controls: OrbitControls;
  private target = new Vector3();
  private aspect = 1;
  private viewSize = 19;
  private minimumWidth = 20;

  constructor(private readonly renderer: WebGLRenderer, private readonly parkingScene: ParkingScene) {
    this.orthographic = new OrthographicCamera(-10, 10, 10, -10, 0.1, 150);
    this.perspective = new PerspectiveCamera(48, 1, 0.1, 150);
    this.active = this.orthographic;
    this.controls = new OrbitControls(this.active, renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.015;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 55;
    const bounds = this.sceneBounds();
    this.target.set((bounds.minX + bounds.maxX) / 2, 0.4, (bounds.minY + bounds.maxY) / 2);
    this.active.position.copy(this.target).add(new Vector3(2, 19, 11));
    this.controls.target.copy(this.target);
    this.controls.update();
  }

  private sceneBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    const xs = this.parkingScene.config.areas.flatMap((area) => [area.box[0], area.box[2]]);
    const ys = this.parkingScene.config.areas.flatMap((area) => [area.box[1], area.box[3]]);
    xs.push(this.parkingScene.config.player_start[0]);
    ys.push(this.parkingScene.config.player_start[1]);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  }

  private replaceControls(): void {
    const oldTarget = this.controls.target.clone();
    this.controls.dispose();
    this.controls = new OrbitControls(this.active, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.015;
    this.controls.target.copy(oldTarget);
    this.controls.update();
  }

  setProjection(mode: ProjectionMode): void {
    if (mode === this.projection) return;
    const oldCamera = this.active;
    const oldPosition = oldCamera.position.clone();
    this.projection = mode;
    this.active = mode === 'orthographic' ? this.orthographic : this.perspective;
    this.active.position.copy(oldPosition);
    this.active.lookAt(this.controls.target);
    this.replaceControls();
  }

  setMode(mode: CameraMode, pose: Pose): void {
    this.mode = mode;
    if (mode === 'overview') {
      const bounds = this.sceneBounds();
      this.target.set((bounds.minX + bounds.maxX) / 2, 0.4, (bounds.minY + bounds.maxY) / 2);
      this.viewSize = 19;
      this.minimumWidth = 20;
      this.active.position.copy(this.target).add(new Vector3(2, 19, 11));
    } else {
      this.target.set(pose.x, 0.55, pose.y);
      this.viewSize = mode === 'top' ? 11 : 9;
      this.minimumWidth = mode === 'top' ? 10 : 8;
      this.active.position.copy(this.target).add(mode === 'top' ? new Vector3(0, 18, 3.5) : new Vector3(5.5, 7.5, 7));
    }
    this.controls.target.copy(this.target);
    this.resize(this.aspect);
    this.controls.update();
  }

  update(pose: Pose): void {
    if (this.mode !== 'overview') {
      const next = new Vector3(pose.x, 0.55, pose.y);
      const delta = next.clone().sub(this.controls.target);
      this.controls.target.copy(next);
      this.active.position.add(delta);
    }
    this.controls.update();
  }

  resize(aspect: number): void {
    this.aspect = aspect;
    const effectiveSize = Math.max(this.viewSize, this.minimumWidth / aspect);
    this.orthographic.left = -effectiveSize * aspect / 2;
    this.orthographic.right = effectiveSize * aspect / 2;
    this.orthographic.top = effectiveSize / 2;
    this.orthographic.bottom = -effectiveSize / 2;
    this.orthographic.updateProjectionMatrix();
    this.perspective.aspect = aspect;
    this.perspective.updateProjectionMatrix();
  }
}
