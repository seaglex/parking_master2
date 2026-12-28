export interface InputCallbacks {
  gear: (gear: -1 | 0 | 1) => void;
  steer: (delta: number) => void;
  center: () => void;
  reset: () => void;
}

const FORWARD_KEYS = new Set(['KeyW', 'ArrowUp']);
const REVERSE_KEYS = new Set(['KeyS', 'ArrowDown']);

export class KeyboardInput {
  private readonly held = new Set<string>();

  constructor(private readonly callbacks: InputCallbacks) {
    window.addEventListener('keydown', (event) => this.onKeyDown(event));
    window.addEventListener('keyup', (event) => this.onKeyUp(event));
    window.addEventListener('blur', () => {
      this.held.clear();
      this.callbacks.gear(0);
    });
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    if (FORWARD_KEYS.has(event.code) || REVERSE_KEYS.has(event.code)) {
      if (!this.held.has(event.code)) {
        this.held.add(event.code);
        this.updateGear();
      }
      return;
    }
    if (event.code === 'Space') this.callbacks.gear(0);
    if (!event.repeat && (event.code === 'KeyA' || event.code === 'ArrowLeft')) this.callbacks.steer(90);
    if (!event.repeat && (event.code === 'KeyD' || event.code === 'ArrowRight')) this.callbacks.steer(-90);
    if (!event.repeat && event.code === 'KeyC') this.callbacks.center();
    if (!event.repeat && event.code === 'KeyR') this.callbacks.reset();
  }

  private onKeyUp(event: KeyboardEvent): void {
    if (!this.held.delete(event.code)) return;
    this.updateGear();
  }

  private updateGear(): void {
    const reverse = [...REVERSE_KEYS].some((key) => this.held.has(key));
    const forward = [...FORWARD_KEYS].some((key) => this.held.has(key));
    this.callbacks.gear(reverse ? -1 : forward ? 1 : 0);
  }
}
