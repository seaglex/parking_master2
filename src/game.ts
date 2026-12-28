import { ReplayRecorder, type ReplayData } from './core/replay.ts';
import { Simulator } from './core/simulator.ts';
import type { ControlAction, Gear, Pose } from './core/types.ts';
import { VEHICLE_MOTION } from './core/vehicle.ts';
import { KeyboardInput } from './input.ts';
import { GameUI } from './ui.ts';
import type { CameraMode } from './view/camera.ts';
import { SceneView } from './view/scene-view.ts';

export class ParkingGame {
  readonly simulator: Simulator;
  readonly view: SceneView;
  readonly ui: GameUI;
  control: ControlAction = { gear: 0, steeringWheel: 0 };
  private recorder: ReplayRecorder;
  private replayData: ReplayData | null = null;
  private replayIndex = 0;
  private replaying = false;
  private successAnnounced = false;
  private lastTime = 0;
  private accumulator = 0;
  private collisionTimes = new Map<string, number>();

  constructor(simulator: Simulator, view: SceneView) {
    this.simulator = simulator;
    this.view = view;
    this.recorder = new ReplayRecorder('example_lot', simulator.targetId, simulator.state);
    const callbacks = {
      gear: (gear: Gear) => this.setGear(gear),
      steer: (delta: number) => this.adjustSteering(delta),
      setSteering: (angle: number) => this.setSteering(angle),
      center: () => this.setSteering(0),
      reset: () => this.reset(),
      target: (id: string) => this.selectTarget(id),
      camera: (mode: CameraMode) => this.view.setCameraMode(mode),
      projection: () => {},
      replay: () => this.startReplay(),
    };
    this.ui = new GameUI(simulator.scene.selectableSlots(), {
      ...callbacks,
      projection: () => this.view.setProjection(this.view.camera.projection === 'orthographic' ? 'perspective' : 'orthographic'),
    });
    new KeyboardInput(callbacks);
    this.view.setTarget(simulator.targetId);
    if (window.innerWidth < 600) {
      this.view.setCameraMode('follow');
      document.querySelectorAll('[data-camera]').forEach((item) => item.classList.toggle('active', (item as HTMLElement).dataset.camera === 'follow'));
    }
  }

  start(): void {
    this.view.update(this.simulator.state);
    this.updateUI();
    requestAnimationFrame((time) => {
      this.lastTime = time;
      this.frame(time);
    });
  }

  private frame(time: number): void {
    const elapsed = Math.min(0.1, (time - this.lastTime) / 1000);
    this.lastTime = time;
    this.accumulator += elapsed;
    while (this.accumulator >= this.simulator.dt) {
      this.tick();
      this.accumulator -= this.simulator.dt;
    }
    this.view.update(this.simulator.state);
    this.updateUI();
    requestAnimationFrame((next) => this.frame(next));
  }

  private tick(): void {
    if (this.replaying && this.replayData) {
      const frame = this.replayData.frames[this.replayIndex];
      if (!frame) {
        this.finishReplay();
        return;
      }
      const result = this.simulator.step(frame.action);
      this.replayIndex++;
      this.handleEvents(result.events);
      if (result.success) this.ui.success(true);
      return;
    }
    const result = this.simulator.step(this.control);
    this.recorder.append(this.control);
    this.handleEvents(result.events);
    if (result.success && !this.successAnnounced) {
      this.successAnnounced = true;
      this.control = { ...this.control, gear: 0 };
      this.ui.success(true);
    }
  }

  private handleEvents(events: import('./core/types.ts').CollisionEvent[]): void {
    const now = performance.now();
    for (const event of events) {
      const last = this.collisionTimes.get(event.obstacle) ?? -Infinity;
      if (now - last < 1600) continue;
      this.collisionTimes.set(event.obstacle, now);
      this.ui.toast(event.kind === 'curb' ? '轮胎接触路沿' : event.kind === 'car' ? '碰到车辆 · 赔钱！' : '碰到墙体 · 已阻挡');
    }
  }

  private updateUI(): void {
    this.ui.update(
      this.simulator.state,
      this.control,
      this.simulator.scene.slot(this.simulator.targetId),
      this.simulator.clearances(),
      this.simulator.contacts,
      {
        active: this.replaying,
        frames: this.replaying ? this.replayData?.frames.length ?? 0 : this.recorder.length,
        index: this.replayIndex,
      },
    );
  }

  setGear(gear: Gear): void {
    if (this.replaying) return;
    this.control.gear = gear;
    if (this.simulator.success) this.ui.success(false);
  }

  adjustSteering(delta: number): void {
    this.setSteering(this.control.steeringWheel + delta);
  }

  setSteering(angle: number): void {
    if (this.replaying) return;
    this.control.steeringWheel = Math.max(-VEHICLE_MOTION.maxWheelAngle, Math.min(VEHICLE_MOTION.maxWheelAngle, angle));
  }

  reset(): void {
    this.replaying = false;
    this.replayData = null;
    this.replayIndex = 0;
    this.control = { gear: 0, steeringWheel: 0 };
    this.simulator.reset({ targetId: this.simulator.targetId });
    this.recorder = new ReplayRecorder('example_lot', this.simulator.targetId, this.simulator.state);
    this.successAnnounced = false;
    this.ui.success(false);
    this.ui.toast('已回到起点');
  }

  selectTarget(id: string): void {
    this.simulator.reset({ targetId: id });
    this.view.setTarget(id);
    this.reset();
  }

  startReplay(): void {
    if (this.replaying) {
      this.reset();
      return;
    }
    if (this.recorder.length === 0) return;
    this.replayData = this.recorder.data();
    this.replayIndex = 0;
    this.replaying = true;
    this.control = { gear: 0, steeringWheel: 0 };
    this.simulator.reset({ targetId: this.replayData.targetId });
    this.simulator.state = { ...this.replayData.initialState };
    this.view.setTarget(this.replayData.targetId);
    this.successAnnounced = false;
    this.ui.success(false);
    this.ui.toast('开始回放');
  }

  private finishReplay(): void {
    this.replaying = false;
    this.replayData = null;
    this.replayIndex = 0;
    this.control = { gear: 0, steeringWheel: this.simulator.state.steeringWheel };
    this.recorder = new ReplayRecorder('example_lot', this.simulator.targetId, this.simulator.state);
    this.ui.toast('回放结束');
  }

  debugSetPose(pose: Pose): void {
    this.simulator.setPose(pose);
    this.successAnnounced = this.simulator.success;
    this.ui.success(this.simulator.success);
  }
}
