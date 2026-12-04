/**
 * InputManager — unifies mouse+keyboard and 1-2 gamepads into per-player intents.
 * Grid snap, 140 ms auto-repeat, Android TV back-button guard.
 */
import type { GameState } from '../sim/GameState';
import { GamepadMapper, PAD } from './GamepadMapper';

export type NavDir = 'up' | 'right' | 'down' | 'left';

export interface PlayerInput {
  confirm: boolean;
  cancel: boolean;
  upgrade: boolean;
  priority: boolean;
  transfer: boolean;
  ability: boolean;
  ability2: boolean;
  navigate: NavDir | null;
  activity: boolean;
}

export interface FrameInput {
  players: [PlayerInput, PlayerInput];
  startWave: boolean;
  speed: boolean;
  pause: boolean;
  restart: boolean;
  mouse: {
    /** Tile-unit position of the raw pointer (not snapped). */
    x: number;
    y: number;
    /** Pixel position inside the 1920x1080 stage. */
    px: number;
    py: number;
    moved: boolean;
    down: boolean;
  };
}

const REPEAT_DELAY = 0.14;
const GAME_KEYS = new Set([
  'Space',
  'Tab',
  'Enter',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyE',
  'KeyQ',
  'KeyG',
  'KeyF',
  'KeyR',
  'KeyT',
  'KeyY',
  'KeyU',
  'KeyI',
  'KeyP',
  'Escape',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Numpad1',
  'Numpad2',
  'Numpad3',
  'Numpad4',
]);

function emptyPlayer(): PlayerInput {
  return {
    confirm: false,
    cancel: false,
    upgrade: false,
    priority: false,
    transfer: false,
    ability: false,
    ability2: false,
    navigate: null,
    activity: false,
  };
}

export class InputManager {
  private readonly gp = new GamepadMapper();
  private canvas: HTMLCanvasElement | null = null;
  private readonly downKeys = new Set<string>();
  private readonly pressedKeys = new Set<string>();

  private mousePxX = 960;
  private mousePxY = 540;
  private mouseTileX = 8;
  private mouseTileY = 4.5;
  private mouseMoved = false;
  private clickEdge = false;
  private rightEdge = false;

  private p1Repeat = 0;
  private p2Repeat = 0;
  private p2KeyboardRepeat = 0;
  private p1ArrowRepeat = 0;

  private readonly frame: FrameInput = {
    players: [emptyPlayer(), emptyPlayer()],
    startWave: false,
    speed: false,
    pause: false,
    restart: false,
    mouse: { x: 8, y: 4.5, px: 960, py: 540, moved: false, down: false },
  };

  constructor() {
    this.bind();
    // Android TV: keep a history entry so B/Circle closes the in-game menu
    // instead of leaving the page. popstate is treated as "cancel".
    if (typeof history !== 'undefined') {
      history.pushState({ ttd: true }, '');
    }
  }

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.updateMouseFromEvent(e.clientX, e.clientY);
      if (e.button === 2) this.rightEdge = true;
      else this.clickEdge = true;
    });
    canvas.addEventListener('pointermove', (e) => {
      this.updateMouseFromEvent(e.clientX, e.clientY);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private bind(): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) {
        if (GAME_KEYS.has(e.code)) e.preventDefault();
        return;
      }
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      this.downKeys.add(e.code);
      this.pressedKeys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.downKeys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.downKeys.clear();
    });
    window.addEventListener('popstate', () => {
      // Re-arm the guard and surface a cancel to the game loop.
      history.pushState({ ttd: true }, '');
      this.pressedKeys.add('Escape');
      this.downKeys.delete('Escape');
    });
  }

  private updateMouseFromEvent(clientX: number, clientY: number): void {
    const rect = this.canvas?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    this.mousePxX = ((clientX - rect.left) / rect.width) * 1920;
    this.mousePxY = ((clientY - rect.top) / rect.height) * 1080;
    this.mouseTileX = Math.max(0, Math.min(15.999, this.mousePxX / 120));
    this.mouseTileY = Math.max(0, Math.min(8.999, this.mousePxY / 120));
    this.mouseMoved = true;
  }

  private keyDown(code: string): boolean {
    return this.downKeys.has(code);
  }

  private keyPressed(code: string): boolean {
    return this.pressedKeys.has(code);
  }

  private padDir(padIndex: number): NavDir | null {
    const pad = this.gp.pads[padIndex];
    if (!pad.connected) return null;
    const x = pad.moveX();
    const y = pad.moveY();
    if (x === 0 && y === 0) return null;
    if (Math.abs(x) >= Math.abs(y)) return x > 0 ? 'right' : 'left';
    return y > 0 ? 'down' : 'up';
  }

  private applyDir(state: GameState, player: 0 | 1, dir: NavDir | null): void {
    if (!dir) return;
    const p = state.players[player];
    if (dir === 'left') p.cursorX = Math.max(0.5, p.cursorX - 1);
    else if (dir === 'right') p.cursorX = Math.min(15.5, p.cursorX + 1);
    else if (dir === 'up') p.cursorY = Math.max(0.5, p.cursorY - 1);
    else p.cursorY = Math.min(8.5, p.cursorY + 1);
  }

  /** Poll devices and translate them into this frame's actions. */
  update(state: GameState, dt: number): FrameInput {
    this.gp.poll();
    const f = this.frame;
    const p1 = f.players[0];
    const p2 = f.players[1];
    p1.confirm = p1.cancel = p1.upgrade = p1.priority = p1.transfer = p1.ability = p1.ability2 = false;
    p2.confirm = p2.cancel = p2.upgrade = p2.priority = p2.transfer = p2.ability = p2.ability2 = false;
    p1.navigate = null;
    p2.navigate = null;
    p1.activity = false;
    p2.activity = false;
    f.startWave = false;
    f.speed = false;
    f.pause = false;
    f.restart = false;

    const hadMouseMove = this.mouseMoved;
    const pad0 = this.gp.pads[0];
    const pad1 = this.gp.pads[1];

    // ---- mouse drives player 1 -------------------------------------------------
    if (this.mouseMoved) {
      const p = state.players[0];
      p.cursorX = Math.floor(this.mouseTileX) + 0.5;
      p.cursorY = Math.floor(this.mouseTileY) + 0.5;
      this.mouseMoved = false;
      p1.activity = true;
    }
    f.mouse.x = this.mouseTileX;
    f.mouse.y = this.mouseTileY;
    f.mouse.px = this.mousePxX;
    f.mouse.py = this.mousePxY;
    f.mouse.moved = hadMouseMove;
    f.mouse.down = this.clickEdge;

    // ---- pad 1 → P1, pad 2 → P2 ------------------------------------------------
    const dir0 = this.padDir(0);
    const dir1 = this.padDir(1);
    this.p1Repeat -= dt;
    this.p2Repeat -= dt;
    if (dir0) {
      if (this.p1Repeat <= 0) {
        this.applyDir(state, 0, dir0);
        this.p1Repeat = REPEAT_DELAY;
        p1.activity = true;
        p1.navigate = dir0;
        this.mouseMoved = false;
      }
    } else {
      this.p1Repeat = 0;
    }
    if (dir1) {
      if (this.p2Repeat <= 0) {
        this.applyDir(state, 1, dir1);
        this.p2Repeat = REPEAT_DELAY;
        p2.activity = true;
        p2.navigate = dir1;
      }
    } else {
      this.p2Repeat = 0;
    }

    // ---- keyboard fallback for P2 (WASD) --------------------------------------
    this.p2KeyboardRepeat -= dt;
    const kx = (this.keyDown('KeyD') ? 1 : 0) - (this.keyDown('KeyA') ? 1 : 0);
    const ky = (this.keyDown('KeyS') ? 1 : 0) - (this.keyDown('KeyW') ? 1 : 0);
    if ((kx !== 0 || ky !== 0) && this.p2KeyboardRepeat <= 0) {
      this.p2KeyboardRepeat = REPEAT_DELAY;
      if (kx !== 0) {
        this.applyDir(state, 1, kx > 0 ? 'right' : 'left');
        p2.navigate = kx > 0 ? 'right' : 'left';
      } else {
        this.applyDir(state, 1, ky > 0 ? 'down' : 'up');
        p2.navigate = ky > 0 ? 'down' : 'up';
      }
      p2.activity = true;
    }

    // ---- arrow keys move P1 cursor too ---------------------------------------
    this.p1ArrowRepeat -= dt;
    const ax = (this.keyDown('ArrowRight') ? 1 : 0) - (this.keyDown('ArrowLeft') ? 1 : 0);
    const ay = (this.keyDown('ArrowDown') ? 1 : 0) - (this.keyDown('ArrowUp') ? 1 : 0);
    if ((ax !== 0 || ay !== 0) && this.p1ArrowRepeat <= 0) {
      this.p1ArrowRepeat = REPEAT_DELAY;
      if (ax !== 0) {
        this.applyDir(state, 0, ax > 0 ? 'right' : 'left');
        p1.navigate = ax > 0 ? 'right' : 'left';
      } else {
        this.applyDir(state, 0, ay > 0 ? 'down' : 'up');
        p1.navigate = ay > 0 ? 'down' : 'up';
      }
      p1.activity = true;
    }

    // ---- buttons ----------------------------------------------------------------
    p1.confirm = this.clickEdge || (pad0.connected && pad0.pressed(PAD.A));
    p1.cancel = this.rightEdge || this.keyPressed('Escape') || (pad0.connected && pad0.pressed(PAD.B));
    p1.upgrade = this.keyPressed('KeyE') || (pad0.connected && pad0.pressed(PAD.X));
    p1.priority = this.keyPressed('KeyQ') || (pad0.connected && pad0.pressed(PAD.RB));
    p1.transfer = this.keyPressed('KeyG') || (pad0.connected && pad0.pressed(PAD.LB));
    p1.ability = this.keyPressed('Space') || (pad0.connected && pad0.pressed(PAD.RT));
    p1.ability2 = this.keyPressed('ShiftLeft') || (pad0.connected && pad0.pressed(PAD.LT));

    p2.confirm = this.keyPressed('KeyF') || (pad1.connected && pad1.pressed(PAD.A));
    p2.cancel = this.keyPressed('KeyR') || (pad1.connected && pad1.pressed(PAD.B));
    p2.upgrade = this.keyPressed('KeyT') || (pad1.connected && pad1.pressed(PAD.X));
    p2.priority = this.keyPressed('KeyY') || (pad1.connected && pad1.pressed(PAD.RB));
    p2.transfer = this.keyPressed('KeyH') || (pad1.connected && pad1.pressed(PAD.LB));
    p2.ability = this.keyPressed('KeyU') || (pad1.connected && pad1.pressed(PAD.RT));
    p2.ability2 = this.keyPressed('KeyI') || (pad1.connected && pad1.pressed(PAD.LT));

    if (p1.confirm || p1.cancel || p1.upgrade || p1.priority || p1.transfer || p1.ability) p1.activity = true;
    if (p2.confirm || p2.cancel || p2.upgrade || p2.priority || p2.transfer || p2.ability) p2.activity = true;

    f.startWave =
      this.keyPressed('Enter') || (pad0.connected && pad0.pressed(PAD.Y)) || (pad1.connected && pad1.pressed(PAD.Y));
    f.speed = this.keyPressed('Tab');
    f.pause = this.keyPressed('KeyP') || (pad0.connected && pad0.pressed(PAD.START));
    f.restart = this.keyPressed('KeyR') && (state.phase === 'victory' || state.phase === 'defeat');

    return f;
  }

  /** Number key 1-4 for radial menu shortcuts (P1 only). */
  digitPressed(): number {
    for (let i = 1; i <= 4; i++) {
      if (this.pressedKeys.has(`Digit${i}`) || this.pressedKeys.has(`Numpad${i}`)) return i;
    }
    return 0;
  }

  endFrame(): void {
    this.clickEdge = false;
    this.rightEdge = false;
    this.pressedKeys.clear();
    this.gp.endFrame();
  }
}
