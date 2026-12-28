import type { SceneSlot } from './core/scene.ts';
import type { CollisionEvent, ControlAction, Gear, ParkingClearances, VehicleState } from './core/types.ts';
import type { CameraMode, ProjectionMode } from './view/camera.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

export interface UICallbacks {
  gear: (gear: Gear) => void;
  steer: (delta: number) => void;
  setSteering: (angle: number) => void;
  center: () => void;
  reset: () => void;
  target: (id: string) => void;
  camera: (mode: CameraMode) => void;
  projection: () => void;
  replay: () => void;
}

export class GameUI {
  private toastTimer = 0;
  private projection: ProjectionMode = 'orthographic';

  constructor(slots: SceneSlot[], private readonly callbacks: UICallbacks) {
    const select = byId<HTMLSelectElement>('target-select');
    for (const slot of slots) {
      const option = document.createElement('option');
      option.value = slot.id;
      option.textContent = `${slot.area === 'left_slots' ? '倒车入库' : '侧方停车'} · ${slot.index + 1} 号位`;
      select.appendChild(option);
    }
    select.value = slots[0]?.id ?? '';
    select.addEventListener('change', () => callbacks.target(select.value));
    byId<HTMLInputElement>('show-distances').addEventListener('change', (event) => {
      byId('distance-panel').style.display = (event.target as HTMLInputElement).checked ? '' : 'none';
    });
    const holdGear = (id: string, gear: Gear): void => {
      const button = byId(id);
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        callbacks.gear(gear);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        button.addEventListener(type, () => callbacks.gear(0));
      }
      button.addEventListener('contextmenu', (event) => event.preventDefault());
    };
    holdGear('gear-forward', 1);
    holdGear('gear-reverse', -1);
    byId('gear-stop').addEventListener('click', () => callbacks.gear(0));
    byId('steer-left').addEventListener('click', () => callbacks.steer(90));
    byId('steer-right').addEventListener('click', () => callbacks.steer(-90));
    byId('steer-center').addEventListener('click', callbacks.center);
    byId<HTMLInputElement>('steering-slider').addEventListener('input', (event) => callbacks.setSteering(Number((event.target as HTMLInputElement).value)));
    byId('reset-button').addEventListener('click', callbacks.reset);
    byId('success-reset').addEventListener('click', callbacks.reset);
    byId('replay-button').addEventListener('click', callbacks.replay);
    byId('projection-button').addEventListener('click', () => {
      this.projection = this.projection === 'orthographic' ? 'perspective' : 'orthographic';
      byId('projection-button').textContent = this.projection === 'orthographic' ? '透视模式' : '正交模式';
      byId('projection-button').classList.toggle('active', this.projection === 'perspective');
      callbacks.projection();
    });
    document.querySelectorAll<HTMLButtonElement>('[data-camera]').forEach((button) => button.addEventListener('click', () => {
      document.querySelectorAll('[data-camera]').forEach((item) => item.classList.remove('active'));
      button.classList.add('active');
      callbacks.camera(button.dataset.camera as CameraMode);
    }));
  }

  update(
    state: VehicleState,
    control: ControlAction,
    target: SceneSlot,
    clearances: ParkingClearances,
    contacts: CollisionEvent[],
    replay: { active: boolean; frames: number; index: number },
  ): void {
    byId('speed-value').textContent = `${(Math.abs(state.speed) * 3.6).toFixed(1)} km/h`;
    byId('steering-value').textContent = `${state.steeringWheel > 0 ? '左 ' : state.steeringWheel < 0 ? '右 ' : ''}${Math.abs(state.steeringWheel).toFixed(0)}°`;
    byId('steering-wheel').style.transform = `rotate(${-state.steeringWheel}deg)`;
    const slider = byId<HTMLInputElement>('steering-slider');
    if (document.activeElement !== slider) slider.value = String(control.steeringWheel);
    const status = byId('drive-status');
    status.textContent = state.gear === 1 ? '前进' : state.gear === -1 ? '后退' : '停止';
    status.className = `status ${state.gear === 1 ? 'forward' : state.gear === -1 ? 'reverse' : 'stopped'}`;
    byId('target-value').textContent = `${target.area === 'left_slots' ? '倒车' : '侧方'} ${target.index + 1} 号`;
    for (const [key, value] of Object.entries({ front: clearances.front, rear: clearances.rear, left: clearances.left, right: clearances.right })) {
      const label = byId(`clear-${key}`);
      label.textContent = `${value >= 0 ? '+' : ''}${value.toFixed(2)} m`;
      label.classList.toggle('negative', value < 0);
      byId(`bar-${key}`).style.width = `${Math.max(0, Math.min(100, value * 100))}%`;
    }
    for (const gear of [-1, 0, 1]) byId(`gear-${gear === 1 ? 'forward' : gear === -1 ? 'reverse' : 'stop'}`).classList.toggle('active', control.gear === gear);
    const uniqueContacts = [...new Set(contacts.map((contact) => contact.kind === 'curb' ? `路沿接触 · ${contact.obstacle}` : `${contact.kind === 'wall' ? '墙体碰撞' : '车辆碰撞'} · ${contact.obstacle}`))];
    byId('contact-list').textContent = uniqueContacts.slice(0, 2).join('\n');
    byId('replay-duration').textContent = `${(replay.frames / 60).toFixed(0)}s`;
    byId<HTMLButtonElement>('replay-button').disabled = replay.frames === 0 && !replay.active;
    byId('replay-indicator').classList.toggle('show', replay.active);
    byId('replay-progress').textContent = `${Math.min(replay.index, replay.frames)} / ${replay.frames}`;
  }

  toast(message: string): void {
    const toast = byId('toast');
    toast.textContent = message;
    toast.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => toast.classList.remove('show'), 1500);
  }

  success(show: boolean): void {
    byId('success-banner').classList.toggle('show', show);
  }

  loading(done: boolean): void {
    byId('loading').classList.toggle('hidden', done);
  }
}
