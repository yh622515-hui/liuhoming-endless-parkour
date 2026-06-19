export interface JoystickState {
  x: number;
  y: number;
  active: boolean;
}

export class VirtualJoystick {
  private readonly root: HTMLElement;
  private readonly knob: HTMLElement;
  private pointerId: number | null = null;
  private center = { x: 0, y: 0 };
  private state: JoystickState = { x: 0, y: 0, active: false };
  private readonly radius = 44;

  constructor(root: HTMLElement, knob: HTMLElement) {
    this.root = root;
    this.knob = knob;
    this.root.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  getState(): JoystickState {
    return { ...this.state };
  }

  dispose(): void {
    this.root.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
  }

  private onPointerDown = (event: PointerEvent): void => {
    this.pointerId = event.pointerId;
    const rect = this.root.getBoundingClientRect();
    this.center = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    this.root.setPointerCapture(event.pointerId);
    this.state.active = true;
    this.updateKnob(event.clientX, event.clientY);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) {
      return;
    }
    this.updateKnob(event.clientX, event.clientY);
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) {
      return;
    }
    this.pointerId = null;
    this.state = { x: 0, y: 0, active: false };
    this.knob.style.transform = 'translate(-50%, -50%)';
  };

  private updateKnob(x: number, y: number): void {
    const dx = x - this.center.x;
    const dy = y - this.center.y;
    const length = Math.hypot(dx, dy) || 1;
    const clamped = Math.min(length, this.radius);
    const nx = dx / length;
    const ny = dy / length;

    this.state = {
      x: Number((nx * (clamped / this.radius)).toFixed(2)),
      y: Number((ny * (clamped / this.radius)).toFixed(2)),
      active: true,
    };
    this.knob.style.transform = `translate(calc(-50% + ${nx * clamped}px), calc(-50% + ${ny * clamped}px))`;
  }
}
