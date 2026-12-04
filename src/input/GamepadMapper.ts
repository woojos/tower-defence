/**
 * GamepadMapper — normalises 1-2 Bluetooth pads across Android TV and desktop.
 * Button indices follow the W3C "standard" mapping.
 */
export const PAD = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  BACK: 8,
  START: 9,
  LS: 10,
  RS: 11,
  DUP: 12,
  DDOWN: 13,
  DLEFT: 14,
  DRIGHT: 15,
} as const;

const DEADZONE = 0.45;

export class PadState {
  connected = false;
  id = '';
  private buttons: boolean[] = [];
  private prev: boolean[] = [];
  private axes: number[] = [0, 0, 0, 0];

  update(pad: Gamepad | null): void {
    if (!pad) {
      if (this.connected) {
        this.connected = false;
        this.id = '';
        this.buttons.fill(false);
        this.axes.fill(0);
      }
      return;
    }
    this.connected = true;
    this.id = pad.id;
    const count = Math.max(this.buttons.length, pad.buttons.length);
    while (this.buttons.length < count) {
      this.buttons.push(false);
      this.prev.push(false);
    }
    for (let i = 0; i < count; i++) {
      const b = pad.buttons[i];
      this.buttons[i] = b ? b.pressed || b.value > 0.5 : false;
    }
    for (let i = 0; i < 4; i++) {
      this.axes[i] = Math.abs(pad.axes[i] ?? 0) > DEADZONE ? pad.axes[i] : 0;
    }
  }

  endFrame(): void {
    this.prev.length = this.buttons.length;
    for (let i = 0; i < this.buttons.length; i++) this.prev[i] = this.buttons[i];
  }

  down(button: number): boolean {
    return this.buttons[button] === true;
  }

  pressed(button: number): boolean {
    return this.buttons[button] === true && this.prev[button] !== true;
  }

  axis(index: number): number {
    return this.axes[index] ?? 0;
  }

  /** Left stick (or D-pad) as a discrete grid direction. */
  moveX(): number {
    const ax = this.axis(0);
    const left = this.down(PAD.DLEFT) || ax < -DEADZONE;
    const right = this.down(PAD.DRIGHT) || ax > DEADZONE;
    if (left && !right) return -1;
    if (right && !left) return 1;
    return 0;
  }

  moveY(): number {
    const ay = this.axis(1);
    const up = this.down(PAD.DUP) || ay < -DEADZONE;
    const down = this.down(PAD.DDOWN) || ay > DEADZONE;
    if (up && !down) return -1;
    if (down && !up) return 1;
    return 0;
  }
}

export class GamepadMapper {
  readonly pads: [PadState, PadState] = [new PadState(), new PadState()];

  poll(): void {
    const source = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const connected: Gamepad[] = [];
    for (const pad of source) {
      if (pad && pad.connected) connected.push(pad);
    }
    this.pads[0].update(connected[0] ?? null);
    this.pads[1].update(connected[1] ?? null);
  }

  endFrame(): void {
    this.pads[0].endFrame();
    this.pads[1].endFrame();
  }
}
