import type { ControlAction, VehicleState } from './types.ts';

export interface ReplayFrame {
  action: ControlAction;
}

export interface ReplayData {
  version: 1;
  scene: string;
  targetId: string;
  initialState: VehicleState;
  frames: ReplayFrame[];
}

export class ReplayRecorder {
  private recording: ReplayData;
  enabled = true;

  constructor(scene: string, targetId: string, initialState: VehicleState) {
    this.recording = { version: 1, scene, targetId, initialState: { ...initialState }, frames: [] };
  }

  reset(targetId: string, initialState: VehicleState): void {
    this.recording.targetId = targetId;
    this.recording.initialState = { ...initialState };
    this.recording.frames = [];
  }

  append(action: ControlAction): void {
    if (!this.enabled) return;
    this.recording.frames.push({ action: { ...action } });
  }

  data(): ReplayData {
    return structuredClone(this.recording);
  }

  get length(): number {
    return this.recording.frames.length;
  }
}
