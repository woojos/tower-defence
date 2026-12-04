/**
 * RadialMenuView — local radial menu rendered inside the WebGL world UI layer.
 * One menu per player, anchored to that player's cursor tile.
 */
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';

export interface RadialOption {
  icon: string;
  label: string;
  detail: string;
  cost: number;
  accent: number;
  enabled: boolean;
  action?: 'build' | 'upgrade' | 'sell' | 'priority' | 'close';
  tower?: string;
  highGround?: boolean;
}

export interface RadialState {
  player: 1 | 2;
  tx: number;
  ty: number;
  options: RadialOption[];
  selected: number;
}

const ANGLES = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];

export class RadialMenuView {
  private readonly container = new Container();
  private readonly g = new Graphics();
  private readonly icons: Sprite[] = [];
  private readonly costDigits: Sprite[][] = [];
  private readonly frames: Map<string, Texture>;
  private readonly rings: Sprite[] = [];
  private open = false;
  private lastKey = '';

  constructor(frames: Map<string, Texture>, parent: Container) {
    this.frames = frames;
    this.container.visible = false;
    this.container.addChild(this.g);
    parent.addChild(this.container);

    for (let i = 0; i < 4; i++) {
      const ring = new Sprite(frames.get('owner_ring'));
      ring.anchor.set(0.5);
      ring.visible = false;
      ring.scale.set(0.48);
      this.container.addChild(ring);
      this.rings.push(ring);
    }
    for (let i = 0; i < 4; i++) {
      const icon = new Sprite(frames.get('icon_autocannon'));
      icon.anchor.set(0.5);
      icon.scale.set(0.62);
      this.container.addChild(icon);
      this.icons.push(icon);
      const digits: Sprite[] = [];
      for (let d = 0; d < 3; d++) {
        const s = new Sprite(frames.get('digit_0'));
        s.anchor.set(0.5);
        s.scale.set(0.62);
        s.visible = false;
        this.container.addChild(s);
        digits.push(s);
      }
      this.costDigits.push(digits);
    }
  }

  hide(): void {
    this.open = false;
    this.container.visible = false;
    this.lastKey = '';
  }

  update(state: RadialState | null): void {
    if (!state) {
      if (this.open) this.hide();
      return;
    }
    const key = `${state.player}:${state.tx}:${state.ty}:${state.selected}:${state.options.map((o) => o.icon + o.enabled + o.cost).join(',')}`;
    this.open = true;
    this.container.visible = true;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.draw(state);
  }

  private draw(state: RadialState): void {
    const accent = state.player === 1 ? 0xffb020 : 0x22d3ee;
    const g = this.g;
    g.clear();
    this.container.position.set((state.tx + 0.5) * 120, (state.ty + 0.5) * 120);

    // backing plate
    g.circle(0, 0, 62).fill({ color: 0x070c12, alpha: 0.72 });
    g.circle(0, 0, 62).stroke({ width: 2, color: accent, alpha: 0.45 });
    g.circle(0, 0, 26).fill({ color: 0x101a25, alpha: 0.9 });
    g.circle(0, 0, 26).stroke({ width: 1, color: 0x384e68, alpha: 0.8 });

    for (let i = 0; i < 4; i++) {
      const opt = state.options[i];
      const selected = state.selected === i;
      const a = ANGLES[i];
      const ox = Math.cos(a) * 78;
      const oy = Math.sin(a) * 78;
      const color = opt ? opt.accent : 0x566c86;
      if (!opt) {
        this.icons[i].visible = false;
        for (const d of this.costDigits[i]) d.visible = false;
        this.rings[i].visible = false;
        continue;
      }
      g.circle(ox, oy, selected ? 35 : 30).fill({
        color: selected ? 0x1b2836 : 0x121b26,
        alpha: selected ? 0.97 : 0.88,
      });
      g.circle(ox, oy, selected ? 35 : 30).stroke({
        width: selected ? 3.5 : 2,
        color: selected ? color : 0x384e68,
        alpha: opt.enabled ? 1 : 0.4,
      });
      if (selected) {
        g.circle(ox, oy, 40).stroke({ width: 1.5, color, alpha: 0.45 });
      }

      const icon = this.icons[i];
      icon.visible = true;
      icon.texture = this.frames.get(opt.icon) ?? this.frames.get('icon_target')!;
      icon.position.set(ox, oy - 6);
      icon.tint = opt.enabled ? 0xffffff : 0x64748b;
      icon.alpha = opt.enabled ? 1 : 0.55;

      const cost = opt.cost;
      const digits = this.costDigits[i];
      if (cost >= 0) {
        const text = String(Math.min(999, Math.round(cost)));
        for (let d = 0; d < digits.length; d++) {
          const spr = digits[d];
          if (d < text.length) {
            spr.visible = true;
            spr.texture = this.frames.get(`digit_${text[d]}`) ?? this.frames.get('digit_0')!;
            spr.position.set(ox + (d - (text.length - 1) / 2) * 12, oy + 19);
            spr.tint = opt.enabled ? (cost <= 999 ? 0xfde68a : 0xff6b6b) : 0xff6b6b;
          } else {
            spr.visible = false;
          }
        }
      } else {
        for (const d of digits) d.visible = false;
      }

      const ring = this.rings[i];
      ring.visible = selected;
      ring.position.set(ox, oy);
      ring.tint = accent;
      ring.alpha = 0.5;
      ring.scale.set(0.44);
    }
    g.circle(0, 0, 5).fill({ color: accent, alpha: 0.9 });
  }
}
