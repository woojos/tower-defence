/**
 * AtlasBuilder — bakes every 2.5D game element into ONE 2048x2048 runtime atlas.
 * No per-object generateTexture(): one TextureSource, many Frames.
 */
import { Rectangle, Texture } from 'pixi.js';

const SIZE = 2048;
const PAD = 8;

export interface AtlasFrame {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

type Ctx = CanvasRenderingContext2D;

function rgba(hex: number, alpha: number): string {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  return `rgba(${r},${g},${b},${alpha})`;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function poly(ctx: Ctx, pts: number[][]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function radial(ctx: Ctx, cx: number, cy: number, r: number, stops: Array<[number, string]>): void {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  for (const [p, c] of stops) g.addColorStop(p, c);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

function speckle(ctx: Ctx, x: number, y: number, w: number, h: number, count: number, color: string, seed: number): void {
  let s = seed;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const px = x + rnd() * w;
    const py = y + rnd() * h;
    const r = 0.6 + rnd() * 1.6;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

class Packer {
  private x = PAD;
  private y = PAD;
  private rowH = 0;

  constructor(private readonly ctx: Ctx) {}

  add(name: string, w: number, h: number, draw: (ctx: Ctx, x: number, y: number) => void): AtlasFrame {
    if (this.x + w + PAD > SIZE) {
      this.x = PAD;
      this.y += this.rowH + PAD;
      this.rowH = 0;
    }
    const x = this.x;
    const y = this.y;
    this.ctx.save();
    this.ctx.translate(x, y);
    draw(this.ctx, x, y);
    this.ctx.restore();
    this.x += w + PAD;
    this.rowH = Math.max(this.rowH, h);
    return { name, x, y, w, h };
  }
}

export class AtlasBuilder {
  private ctx!: Ctx;
  private packer!: Packer;
  readonly frames = new Map<string, Texture>();
  readonly rects = new Map<string, AtlasFrame>();

  build(): Map<string, Texture> {
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(SIZE, SIZE)
        : Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
    this.ctx = canvas.getContext('2d') as Ctx;    this.packer = new Packer(this.ctx);
    this.ctx.clearRect(0, 0, SIZE, SIZE);

    this.bakeTiles();
    this.bakeTowers();
    this.bakeEnemies();
    this.bakeFx();
    this.bakeUi();

    const base = Texture.from(canvas as HTMLCanvasElement);
    for (const rect of this.rects.values()) {
      this.frames.set(
        rect.name,
        new Texture({ source: base.source, frame: new Rectangle(rect.x, rect.y, rect.w, rect.h) }),
      );
    }
    return this.frames;
  }

  // ------------------------------------------------------------------- tiles

  private bakeTiles(): void {
    const variants = [0.0, 0.35, 0.7];
    variants.forEach((v, i) => {
      this.addTile(`tile_low_${i}`, (ctx) => {
        const g = ctx.createLinearGradient(0, 0, 120, 120);
        g.addColorStop(0, i === 1 ? '#16202E' : '#0F1620');
        g.addColorStop(1, i === 2 ? '#14202c' : '#0c131c');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 120, 120);

        // tactical contour texture
        ctx.strokeStyle = rgba(0x384e68, 0.22);
        ctx.lineWidth = 1;
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.ellipse(22 + v * 12 + k * 26, 84 - k * 12, 30 + k * 10, 14 + k * 5, -0.35, 0, Math.PI * 2);
          ctx.stroke();
        }
        speckle(ctx, 4, 4, 112, 112, 34, rgba(0x7c93ad, 0.1), 91 + i * 37);

        // tile seams
        ctx.strokeStyle = 'rgba(56,78,104,0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0.5, 0.5, 119, 119);
        ctx.fillStyle = 'rgba(226,232,240,0.06)';
        ctx.fillRect(6, 6, 4, 4);
        ctx.fillRect(110, 110, 4, 4);
      });
    });

    this.addTile('tile_path', (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 120);
      g.addColorStop(0, '#121A26');
      g.addColorStop(1, '#0c121b');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 120, 120);

      // sunken corridor
      ctx.fillStyle = '#0a0f16';
      roundRect(ctx, 8, 8, 104, 104, 18);
      ctx.fill();
      ctx.strokeStyle = rgba(0xff3b47, 0.1);
      ctx.lineWidth = 2;
      roundRect(ctx, 8, 8, 104, 104, 18);
      ctx.stroke();

      // tread plates
      ctx.strokeStyle = 'rgba(124,147,173,0.09)';
      ctx.lineWidth = 1;
      for (let k = 20; k < 110; k += 22) {
        ctx.beginPath();
        ctx.moveTo(k, 16);
        ctx.lineTo(k, 104);
        ctx.stroke();
      }
      speckle(ctx, 10, 10, 100, 100, 22, 'rgba(0,0,0,0.35)', 55);
      ctx.strokeStyle = 'rgba(255,59,71,0.12)';
      ctx.strokeRect(0.5, 0.5, 119, 119);
    });

    this.addTile('tile_high', (ctx) => {
      // top surface
      const g = ctx.createLinearGradient(0, 0, 120, 100);
      g.addColorStop(0, '#22334a');
      g.addColorStop(1, '#1E2B3C');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 120, 100);

      // plateau surface texture
      ctx.strokeStyle = 'rgba(124,147,173,0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(14, 22);
      ctx.lineTo(52, 22);
      ctx.lineTo(68, 38);
      ctx.lineTo(108, 38);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(8, 70);
      ctx.lineTo(44, 70);
      ctx.lineTo(58, 84);
      ctx.stroke();
      speckle(ctx, 4, 4, 112, 94, 40, 'rgba(124,147,173,0.12)', 17);

      // front extrusion face (2.5D)
      const fg = ctx.createLinearGradient(0, 98, 0, 120);
      fg.addColorStop(0, '#1b2a3c');
      fg.addColorStop(0.5, '#121c28');
      fg.addColorStop(1, '#070c12');
      ctx.fillStyle = fg;
      ctx.fillRect(0, 98, 120, 22);
      ctx.fillStyle = '#4d6684';
      ctx.fillRect(0, 98, 120, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(0, 101, 120, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(0, 118, 120, 2);

      // beveled top edge
      ctx.strokeStyle = 'rgba(56,78,104,0.9)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, 118, 97);
      ctx.strokeStyle = 'rgba(226,232,240,0.08)';
      ctx.strokeRect(4, 4, 112, 90);

      // corner bolts
      ctx.fillStyle = 'rgba(226,232,240,0.22)';
      for (const [bx, by] of [[10, 10], [110, 10], [10, 90], [110, 90]]) {
        ctx.beginPath();
        ctx.arc(bx, by, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    const plateauShadow = this.packer.add('plateau_shadow', 120, 26, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 26);
      g.addColorStop(0, 'rgba(0,0,0,0.62)');
      g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 120, 26);
    });
    this.rects.set('plateau_shadow', plateauShadow);

    this.addTile('tile_base', (ctx) => {
      ctx.fillStyle = '#111a24';
      ctx.fillRect(0, 0, 120, 120);
      radial(ctx, 60, 60, 58, [
        [0, 'rgba(255,176,32,0.16)'],
        [1, 'rgba(255,176,32,0)'],
      ]);
      // armoured octagon
      poly(ctx, [[26, 10], [94, 10], [112, 38], [112, 82], [94, 110], [26, 110], [8, 82], [8, 38]]);
      const g = ctx.createLinearGradient(20, 10, 100, 110);
      g.addColorStop(0, '#2b3a4e');
      g.addColorStop(0.5, '#16202e');
      g.addColorStop(1, '#0c121b');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = '#384e68';
      ctx.lineWidth = 3;
      ctx.stroke();
      // core ring
      ctx.strokeStyle = '#ffb020';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(60, 60, 26, 0, Math.PI * 2);
      ctx.stroke();
      radial(ctx, 60, 60, 24, [
        [0, 'rgba(255,232,190,0.95)'],
        [0.4, 'rgba(255,176,32,0.75)'],
        [1, 'rgba(255,176,32,0)'],
      ]);
      // hazard stripes
      ctx.save();
      ctx.beginPath();
      ctx.arc(60, 60, 38, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,176,32,0.25)';
      ctx.lineWidth = 6;
      for (let i = -60; i < 120; i += 18) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 60, 120);
        ctx.stroke();
      }
      ctx.restore();
      for (const [bx, by] of [[26, 26], [94, 26], [26, 94], [94, 94]]) {
        ctx.fillStyle = '#4f6582';
        ctx.beginPath();
        ctx.arc(bx, by, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  private addTile(name: string, draw: (ctx: Ctx, x: number, y: number) => void): void {
    const rect = this.packer.add(name, 120, 120, draw);
    this.rects.set(name, rect);
  }

  // ------------------------------------------------------------------ towers

  private bakeTowers(): void {
    const types = ['autocannon', 'railgun', 'mortar', 'emp'] as const;
    for (const type of types) {
      for (let tier = 1; tier <= 3; tier++) {
        const baseRect = this.packer.add(`towerbase_${type}_${tier}`, 120, 120, (ctx) =>
          this.drawTowerBase(ctx, type, tier),
        );
        this.rects.set(baseRect.name, baseRect);
        const turretRect = this.packer.add(`towerturret_${type}_${tier}`, 120, 120, (ctx) =>
          this.drawTurret(ctx, type, tier),
        );
        this.rects.set(turretRect.name, turretRect);
      }
    }
  }

  private drawTowerBase(ctx: Ctx, type: string, tier: number): void {
    const size = 34 + tier * 3;
    // contact plate
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(60, 74, size + 10, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // octagonal armour
    const pts: number[][] = [];
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i + Math.PI / 8;
      pts.push([60 + Math.cos(a) * size, 62 + Math.sin(a) * size * 0.72]);
    }
    poly(ctx, pts);
    const g = ctx.createLinearGradient(60 - size, 30, 60 + size, 92);
    g.addColorStop(0, '#33445a');
    g.addColorStop(0.45, '#1c2836');
    g.addColorStop(1, '#0e1620');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#384e68';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // inner ring
    ctx.strokeStyle = 'rgba(226,232,240,0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(60, 62, size * 0.55, size * 0.38, 0, 0, Math.PI * 2);
    ctx.stroke();

    // tier pips
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < tier ? '#ffb020' : 'rgba(226,232,240,0.16)';
      ctx.beginPath();
      ctx.arc(60 + (i - 1) * 9, 96, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    // bolts
    ctx.fillStyle = 'rgba(226,232,240,0.35)';
    for (const [bx, by] of [[60 - size * 0.8, 50], [60 + size * 0.8, 50], [60, 62 + size * 0.62]]) {
      ctx.beginPath();
      ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // type accent
    const accent =
      type === 'autocannon' ? 0xffb020 : type === 'railgun' ? 0x93c5fd : type === 'mortar' ? 0xfbbf24 : 0xa855f7;
    ctx.strokeStyle = rgba(accent, 0.55);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(60, 62, size * 0.72, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }

  private drawTurret(ctx: Ctx, type: string, tier: number): void {
    ctx.save();
    ctx.translate(60, 60);
    const steel = ctx.createLinearGradient(-20, -20, 26, 22);
    steel.addColorStop(0, '#3b4d63');
    steel.addColorStop(1, '#131c27');

    if (type === 'autocannon') {
      const barrels = tier;
      ctx.fillStyle = steel;
      roundRect(ctx, -18, -14, 30, 28, 7);
      ctx.fill();
      ctx.strokeStyle = '#4f6582';
      ctx.lineWidth = 2;
      ctx.stroke();
      for (let i = 0; i < barrels; i++) {
        const off = (i - (barrels - 1) / 2) * 8;
        ctx.fillStyle = '#0d151f';
        roundRect(ctx, 8, off - 3, 40 + tier * 4, 6, 3);
        ctx.fill();
        ctx.strokeStyle = '#566c86';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#ffb020';
        ctx.fillRect(44 + tier * 4, off - 2, 3, 4);
      }
      // core
      ctx.fillStyle = '#ffb020';
      ctx.beginPath();
      ctx.arc(-10, 0, 4 + tier * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,240,200,0.9)';
      ctx.beginPath();
      ctx.arc(-10, 0, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'railgun') {
      ctx.fillStyle = steel;
      roundRect(ctx, -22, -16, 34, 32, 8);
      ctx.fill();
      ctx.strokeStyle = '#4f6582';
      ctx.lineWidth = 2;
      ctx.stroke();
      // rails
      ctx.fillStyle = '#101a25';
      roundRect(ctx, 6, -8, 54 + tier * 6, 7, 3);
      ctx.fill();
      roundRect(ctx, 6, 2, 54 + tier * 6, 7, 3);
      ctx.fill();
      ctx.strokeStyle = '#7c93ad';
      ctx.lineWidth = 1;
      ctx.stroke();
      // coils
      for (let i = 0; i < 3 + tier; i++) {
        const x = 16 + i * (14 + tier);
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(147,197,253,0.95)' : 'rgba(255,176,32,0.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x, -12);
        ctx.lineTo(x, 12);
        ctx.stroke();
      }
      ctx.fillStyle = '#93c5fd';
      ctx.beginPath();
      ctx.arc(-12, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'mortar') {
      ctx.fillStyle = steel;
      roundRect(ctx, -20, -16, 34, 32, 8);
      ctx.fill();
      ctx.strokeStyle = '#4f6582';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#1a2530';
      roundRect(ctx, 2, -10, 30 + tier * 3, 20, 9);
      ctx.fill();
      ctx.strokeStyle = '#61788f';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#0b1118';
      ctx.beginPath();
      ctx.ellipse(32 + tier * 3, 0, 4, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      // cooling ribs
      for (let i = 0; i < tier; i++) {
        ctx.strokeStyle = 'rgba(251,191,36,0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(8 + i * 6, -12);
        ctx.lineTo(8 + i * 6, 12);
        ctx.stroke();
      }
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(-11, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // EMP pylon
      ctx.fillStyle = steel;
      poly(ctx, [[-14, 14], [14, 14], [9, -10], [-9, -10]]);
      ctx.fill();
      ctx.strokeStyle = '#4f6582';
      ctx.lineWidth = 2;
      ctx.stroke();
      // coil rings
      for (let i = 0; i < 2 + tier; i++) {
        ctx.strokeStyle = rgba(0xa855f7, 0.7);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(0, -14 - i * 7, 12 - i * 2, 4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      radial(ctx, 0, -26, 22 + tier * 3, [
        [0, 'rgba(255,255,255,0.9)'],
        [0.25, 'rgba(216,180,254,0.85)'],
        [0.6, 'rgba(168,85,247,0.5)'],
        [1, 'rgba(168,85,247,0)'],
      ]);
      ctx.fillStyle = '#e9d5ff';
      ctx.beginPath();
      ctx.arc(0, -26, 5 + tier, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(168,85,247,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -26, 9 + tier, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ----------------------------------------------------------------- enemies

  private bakeEnemies(): void {
    this.bakeEnemy('swarm', (ctx) => {
      ctx.save();
      ctx.translate(36, 36);
      const g = ctx.createLinearGradient(-18, -14, 19, 14);
      g.addColorStop(0, '#3c2630');
      g.addColorStop(1, '#1b1118');
      ctx.fillStyle = g;
      poly(ctx, [[-18, 0], [-6, -13], [19, 0], [-6, 13]]);
      ctx.fill();
      ctx.strokeStyle = '#6d3a44';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ff3b47';
      ctx.beginPath();
      ctx.arc(2, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,240,220,0.9)';
      ctx.beginPath();
      ctx.arc(2, 0, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,107,43,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-12, -7);
      ctx.lineTo(-19, -12);
      ctx.moveTo(-12, 7);
      ctx.lineTo(-19, 12);
      ctx.stroke();
      ctx.restore();
    });

    this.bakeEnemy('striker', (ctx) => {
      ctx.save();
      ctx.translate(36, 36);
      const g = ctx.createLinearGradient(-20, -18, 20, 18);
      g.addColorStop(0, '#463039');
      g.addColorStop(1, '#1c1419');
      ctx.fillStyle = g;
      roundRect(ctx, -16, -16, 30, 32, 7);
      ctx.fill();
      ctx.strokeStyle = '#6d3a44';
      ctx.lineWidth = 2;
      ctx.stroke();
      // rifle
      ctx.fillStyle = '#131a22';
      roundRect(ctx, 8, -4, 26, 7, 3);
      ctx.fill();
      ctx.strokeStyle = '#7c93ad';
      ctx.lineWidth = 1;
      ctx.stroke();
      // visor
      ctx.fillStyle = '#ff3b47';
      roundRect(ctx, -6, -9, 14, 5, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,200,180,0.9)';
      roundRect(ctx, -3, -8, 6, 3, 1);
      ctx.fill();
      // legs
      ctx.strokeStyle = '#31414f';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-8, 15);
      ctx.lineTo(-12, 24);
      ctx.moveTo(6, 15);
      ctx.lineTo(10, 24);
      ctx.stroke();
      ctx.restore();
    });

    this.bakeEnemy('aegis', (ctx) => {
      ctx.save();
      ctx.translate(36, 36);
      const g = ctx.createLinearGradient(-24, -22, 24, 22);
      g.addColorStop(0, '#4a3140');
      g.addColorStop(0.6, '#2a1b25');
      g.addColorStop(1, '#150e14');
      ctx.fillStyle = g;
      roundRect(ctx, -20, -18, 38, 36, 9);
      ctx.fill();
      ctx.strokeStyle = '#8a4a58';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // shoulder shield plates
      ctx.fillStyle = '#243447';
      roundRect(ctx, -26, -20, 12, 40, 5);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.stroke();
      // cannon
      ctx.fillStyle = '#0f151d';
      roundRect(ctx, 12, -8, 26, 12, 4);
      ctx.fill();
      ctx.strokeStyle = '#61788f';
      ctx.stroke();
      ctx.fillStyle = '#ff3b47';
      roundRect(ctx, -4, -8, 16, 7, 2);
      ctx.fill();
      // legs
      ctx.strokeStyle = '#3a2a33';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-12, 16);
      ctx.lineTo(-16, 25);
      ctx.moveTo(8, 16);
      ctx.lineTo(12, 25);
      ctx.stroke();
      // core
      radial(ctx, -6, 4, 12, [
        [0, 'rgba(255,107,43,0.9)'],
        [1, 'rgba(255,59,71,0)'],
      ]);
      ctx.restore();
    });

    this.bakeEnemy('dreadnought', (ctx) => {
      ctx.save();
      ctx.translate(36, 36);
      // silhouette
      poly(ctx, [[-28, -20], [4, -26], [28, -12], [30, 12], [4, 26], [-28, 20], [-22, 0]]);
      const g = ctx.createLinearGradient(-28, -26, 30, 26);
      g.addColorStop(0, '#54303a');
      g.addColorStop(0.5, '#2b171d');
      g.addColorStop(1, '#120a0d');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = '#9b4a52';
      ctx.lineWidth = 3;
      ctx.stroke();
      // armour ribs
      ctx.strokeStyle = 'rgba(255,107,43,0.5)';
      ctx.lineWidth = 2;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(-16 + i * 8, -21 + Math.abs(i) * 2);
        ctx.lineTo(-16 + i * 8, 21 - Math.abs(i) * 2);
        ctx.stroke();
      }
      // twin cannons
      ctx.fillStyle = '#0d1219';
      roundRect(ctx, 14, -14, 26, 9, 4);
      ctx.fill();
      roundRect(ctx, 14, 5, 26, 9, 4);
      ctx.fill();
      ctx.strokeStyle = '#7c93ad';
      ctx.lineWidth = 1;
      ctx.stroke();
      // core
      radial(ctx, -2, 0, 20, [
        [0, 'rgba(255,240,200,0.95)'],
        [0.25, 'rgba(255,107,43,0.85)'],
        [0.65, 'rgba(255,59,71,0.4)'],
        [1, 'rgba(255,59,71,0)'],
      ]);
      ctx.fillStyle = '#ff3b47';
      ctx.beginPath();
      ctx.arc(-2, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    const shield = this.packer.add('shield_ring', 96, 96, (ctx) => {
      ctx.strokeStyle = 'rgba(56,189,248,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(48, 48, 40, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(56,189,248,0.25)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(48, 48, 40, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(226,232,240,0.8)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        const a = (Math.PI / 2) * i;
        ctx.beginPath();
        ctx.moveTo(48 + Math.cos(a) * 34, 48 + Math.sin(a) * 34);
        ctx.lineTo(48 + Math.cos(a) * 40, 48 + Math.sin(a) * 40);
        ctx.stroke();
      }
    });
    this.rects.set('shield_ring', shield);
  }

  private bakeEnemy(name: string, draw: (ctx: Ctx) => void): void {
    const rect = this.packer.add(`enemy_${name}`, 72, 72, draw);
    this.rects.set(rect.name, rect);
  }

  // ---------------------------------------------------------------------- fx

  private bakeFx(): void {
    const tracer = this.packer.add('tracer', 34, 10, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 34, 0);
      g.addColorStop(0, 'rgba(255,176,32,0)');
      g.addColorStop(0.4, 'rgba(255,220,150,0.9)');
      g.addColorStop(0.8, 'rgba(255,255,255,0.95)');
      g.addColorStop(1, 'rgba(255,176,32,0)');
      ctx.fillStyle = g;
      roundRect(ctx, 0, 2, 34, 6, 3);
      ctx.fill();
    });
    this.rects.set('tracer', tracer);

    const shell = this.packer.add('shell', 20, 20, (ctx) => {
      radial(ctx, 10, 10, 9, [
        [0, 'rgba(255,240,210,1)'],
        [0.35, 'rgba(255,140,60,1)'],
        [1, 'rgba(120,40,20,0.2)'],
      ]);
      ctx.strokeStyle = 'rgba(255,200,120,0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(10, 10, 6, 0, Math.PI * 2);
      ctx.stroke();
    });
    this.rects.set('shell', shell);

    const beam = this.packer.add('railbeam', 96, 20, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 20);
      g.addColorStop(0, 'rgba(56,189,248,0)');
      g.addColorStop(0.32, 'rgba(56,189,248,0.55)');
      g.addColorStop(0.5, 'rgba(255,255,255,1)');
      g.addColorStop(0.68, 'rgba(56,189,248,0.55)');
      g.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 96, 20);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillRect(0, 8, 96, 4);
    });
    this.rects.set('railbeam', beam);

    const glow = this.packer.add('glow', 128, 128, (ctx) => {
      radial(ctx, 64, 64, 64, [
        [0, 'rgba(255,255,255,1)'],
        [0.25, 'rgba(255,255,255,0.55)'],
        [0.6, 'rgba(255,255,255,0.14)'],
        [1, 'rgba(255,255,255,0)'],
      ]);
    });
    this.rects.set('glow', glow);

    const particle = this.packer.add('particle', 16, 16, (ctx) => {
      radial(ctx, 8, 8, 8, [
        [0, 'rgba(255,255,255,1)'],
        [0.5, 'rgba(255,255,255,0.6)'],
        [1, 'rgba(255,255,255,0)'],
      ]);
    });
    this.rects.set('particle', particle);

    const ring = this.packer.add('ring', 256, 256, (ctx) => {
      ctx.strokeStyle = 'rgba(255,255,255,1)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(128, 128, 116, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 26;
      ctx.beginPath();
      ctx.arc(128, 128, 116, 0, Math.PI * 2);
      ctx.stroke();
    });
    this.rects.set('ring', ring);

    const crater = this.packer.add('crater', 96, 96, (ctx) => {
      radial(ctx, 48, 48, 46, [
        [0, 'rgba(0,0,0,0.72)'],
        [0.55, 'rgba(12,8,6,0.5)'],
        [1, 'rgba(0,0,0,0)'],
      ]);
      speckle(ctx, 8, 8, 80, 80, 30, 'rgba(0,0,0,0.5)', 7);
      ctx.strokeStyle = 'rgba(120,70,40,0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(48, 48, 34, 0, Math.PI * 2);
      ctx.stroke();
    });
    this.rects.set('crater', crater);

    const muzzle = this.packer.add('muzzle', 56, 56, (ctx) => {
      radial(ctx, 28, 28, 26, [
        [0, 'rgba(255,255,255,1)'],
        [0.2, 'rgba(255,220,150,0.95)'],
        [0.55, 'rgba(255,140,60,0.5)'],
        [1, 'rgba(255,140,60,0)'],
      ]);
      ctx.strokeStyle = 'rgba(255,240,200,0.9)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        const a = (Math.PI / 2) * i;
        ctx.beginPath();
        ctx.moveTo(28 + Math.cos(a) * 10, 28 + Math.sin(a) * 10);
        ctx.lineTo(28 + Math.cos(a) * 25, 28 + Math.sin(a) * 25);
        ctx.stroke();
      }
    });
    this.rects.set('muzzle', muzzle);

    const shadow = this.packer.add('shadow', 72, 30, (ctx) => {
      radial(ctx, 36, 15, 34, [
        [0, 'rgba(0,0,0,0.5)'],
        [0.6, 'rgba(0,0,0,0.22)'],
        [1, 'rgba(0,0,0,0)'],
      ]);
    });
    this.rects.set('shadow', shadow);

    const chevron = this.packer.add('chevron', 28, 20, (ctx) => {
      ctx.strokeStyle = 'rgba(255,107,43,0.9)';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(6, 3);
      ctx.lineTo(20, 10);
      ctx.lineTo(6, 17);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,59,71,0.35)';
      ctx.lineWidth = 6;
      ctx.stroke();
    });
    this.rects.set('chevron', chevron);
  }

  // ---------------------------------------------------------------------- ui

  private bakeUi(): void {
    const hpBg = this.packer.add('hp_bg', 64, 8, (ctx) => {
      ctx.fillStyle = 'rgba(6,10,15,0.85)';
      roundRect(ctx, 0, 0, 64, 8, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(226,232,240,0.2)';
      ctx.lineWidth = 1;
      ctx.stroke();
    });
    this.rects.set('hp_bg', hpBg);

    const hpFill = this.packer.add('hp_fill', 60, 6, (ctx) => {
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, 0, 0, 60, 6, 2);
      ctx.fill();
    });
    this.rects.set('hp_fill', hpFill);

    const cursor = this.packer.add('cursor', 128, 128, (ctx) => {
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 4;
      const r = 48;
      const len = 16;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(64 + sx * r, 64 + sy * (r - len));
        ctx.lineTo(64 + sx * r, 64 + sy * r);
        ctx.lineTo(64 + sx * (r - len), 64 + sy * r);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(64, 64, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(64, 64, 3, 0, Math.PI * 2);
      ctx.fill();
    });
    this.rects.set('cursor', cursor);

    const ownerRing = this.packer.add('owner_ring', 110, 110, (ctx) => {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(55, 55, 47, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(55, 55, 47, 0, Math.PI * 2);
      ctx.stroke();
    });
    this.rects.set('owner_ring', ownerRing);

    const icons: Array<[string, (ctx: Ctx) => void]> = [
      ['icon_autocannon', (ctx) => this.drawCannonIcon(ctx)],
      ['icon_railgun', (ctx) => this.drawRailIcon(ctx)],
      ['icon_mortar', (ctx) => this.drawMortarIcon(ctx)],
      ['icon_emp', (ctx) => this.drawEmpIcon(ctx)],
      ['icon_upgrade', (ctx) => {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 5;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(10, 30);
        ctx.lineTo(24, 14);
        ctx.lineTo(38, 30);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(24, 16);
        ctx.lineTo(24, 40);
        ctx.stroke();
      }],
      ['icon_sell', (ctx) => {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(24, 24, 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 22px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('$', 24, 25);
      }],
      ['icon_target', (ctx) => {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(24, 24, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(24, 24, 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(24, 4);
        ctx.lineTo(24, 12);
        ctx.moveTo(24, 36);
        ctx.lineTo(24, 44);
        ctx.moveTo(4, 24);
        ctx.lineTo(12, 24);
        ctx.moveTo(36, 24);
        ctx.lineTo(44, 24);
        ctx.stroke();
      }],
      ['icon_close', (ctx) => {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(12, 12);
        ctx.lineTo(36, 36);
        ctx.moveTo(36, 12);
        ctx.lineTo(12, 36);
        ctx.stroke();
      }],
      ['icon_scrap', (ctx) => {
        ctx.fillStyle = '#fff';
        poly(ctx, [[24, 4], [38, 16], [34, 38], [24, 44], [14, 38], [10, 16]]);
        ctx.fill();
        ctx.fillStyle = 'rgba(15,22,32,0.65)';
        poly(ctx, [[24, 14], [30, 20], [28, 34], [24, 37], [20, 34], [18, 20]]);
        ctx.fill();
      }],
      ['icon_energy', (ctx) => {
        ctx.fillStyle = '#fff';
        poly(ctx, [[28, 3], [10, 27], [22, 27], [18, 45], [38, 20], [25, 20]]);
        ctx.fill();
      }],
      ['icon_link', (ctx) => {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(17, 24, 8, 0, Math.PI * 2);
        ctx.arc(31, 24, 8, 0, Math.PI * 2);
        ctx.stroke();
      }],
    ];
    for (const [name, draw] of icons) {
      const rect = this.packer.add(name, 48, 48, draw);
      this.rects.set(name, rect);
    }

    // Digit atlas for damage numbers (avoids Text objects in combat).
    for (let d = 0; d < 10; d++) {
      const rect = this.packer.add(`digit_${d}`, 22, 28, (ctx) => {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.font = 'bold 26px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(d), 12, 16);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(String(d), 11, 15);
      });
      this.rects.set(`digit_${d}`, rect);
    }
  }

  private drawCannonIcon(ctx: Ctx): void {
    ctx.fillStyle = '#fff';
    roundRect(ctx, 10, 18, 18, 14, 4);
    ctx.fill();
    roundRect(ctx, 24, 20, 16, 4, 2);
    ctx.fill();
    roundRect(ctx, 24, 26, 16, 4, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(16, 25, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawRailIcon(ctx: Ctx): void {
    ctx.fillStyle = '#fff';
    roundRect(ctx, 8, 20, 16, 10, 3);
    ctx.fill();
    ctx.fillRect(20, 19, 22, 3);
    ctx.fillRect(20, 28, 22, 3);
    ctx.fillRect(26, 22, 3, 6);
    ctx.fillRect(35, 22, 3, 6);
  }

  private drawMortarIcon(ctx: Ctx): void {
    ctx.fillStyle = '#fff';
    roundRect(ctx, 10, 20, 16, 14, 4);
    ctx.fill();
    ctx.save();
    ctx.translate(26, 24);
    ctx.rotate(-0.5);
    roundRect(ctx, 0, -6, 20, 12, 5);
    ctx.fill();
    ctx.restore();
  }

  private drawEmpIcon(ctx: Ctx): void {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(24, 20, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(24, 26, 8 + i * 5, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.fillRect(21, 26, 6, 14);
  }
}
