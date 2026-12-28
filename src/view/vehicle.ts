import { Group, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetUrl } from '../assets.ts';
import type { Pose, VehicleState } from '../core/types.ts';
import { VehicleModel, type VehicleConfig } from '../core/vehicle.ts';

const Y_AXIS = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);

export class VehicleView {
  readonly root: Group;
  readonly model: VehicleModel;
  currentPose: Pose = { x: 0, y: 0, heading: 0 };
  private rolling = 0;
  private lastX = 0;
  private lastY = 0;
  private initialized = false;

  private constructor(object: Object3D, vehicle: VehicleConfig) {
    this.root = object as Group;
    this.model = new VehicleModel(vehicle);
    this.root.traverse((child) => {
      if (child instanceof Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  static async load(vehicle: VehicleConfig): Promise<VehicleView> {
    const gltf = await new GLTFLoader().loadAsync(assetUrl('sedan1/sedan_wheels.gltf'));
    return new VehicleView(gltf.scene, vehicle);
  }

  clone(): VehicleView {
    return new VehicleView(this.root.clone(true), this.model.config);
  }

  setPose(pose: Pose): void {
    this.currentPose = { ...pose };
    this.root.position.set(pose.x, 0, pose.y);
    this.root.rotation.set(0, -pose.heading, 0);
  }

  update(state: VehicleState): void {
    this.setPose(state);
    if (!this.initialized || Math.hypot(state.x - this.lastX, state.y - this.lastY) > 1) {
      this.rolling = 0;
      this.initialized = true;
    } else {
      const signedTravel = (state.x - this.lastX) * Math.cos(state.heading) + (state.y - this.lastY) * Math.sin(state.heading);
      this.rolling += signedTravel / this.model.config.tire.rolling_radius;
    }
    this.lastX = state.x;
    this.lastY = state.y;
    const steering = this.model.steering(state.steeringWheel);
    this.setWheel('wheel_fl', steering.frontLeft);
    this.setWheel('wheel_fr', steering.frontRight);
    this.setWheel('wheel_rl', 0);
    this.setWheel('wheel_rr', 0);
  }

  private setWheel(name: string, steering: number): void {
    const wheel = this.root.getObjectByName(name);
    if (!wheel) return;
    const steerQuaternion = new Quaternion().setFromAxisAngle(Y_AXIS, -steering);
    const rollQuaternion = new Quaternion().setFromAxisAngle(Z_AXIS, this.rolling);
    wheel.quaternion.copy(steerQuaternion).multiply(rollQuaternion);
  }
}
