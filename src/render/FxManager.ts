/**
 * FxManager — pooled particles, beams, rings, craters and damage numbers.
 * Every sprite is pre-allocated; the battle loop allocates nothing.
 */
import { Container, Sprite, type Texture } from 'pixi.js';

interface Particle {
  sprite: Sprite;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  from: number;
  to: number;
  drag: number;
  gravity: number;
  active: boolean;
}

interface Beam {
  sprite: Sprite;
  life: number;
  maxLife: number;
  active: boolean;
}

interface Ring {
  sprite: Sprite;
  life: number;
  maxLife: number;
  from: number;
  to: number;
  active: boolean;
}

interface DigitGroup {
  container: Container;
  digits: Sprite[];
  life: number;
  maxLife: number;
  x: number;
  y: number;
  active: boolean;
}

export class FxManager {
  private readonly particles: Particle[] = [];
  private readonly beams: Beam[] = [];
  private readonly rings: Ring[] = [];
  private readonly craters: Sprite[] = [];
  private readonly digits: DigitGroup[] = [];
  private craterIndex = 0;
  private readonly frames: Map<string, Texture>;

  constructor(
    frames: Map<string, Texture>,
    decalLayer: Container,
    glowLayer: Container,
    uiLayer: Container,
  ) {
    this.frames = frames;

    for (let i = 0; i < 800; i++) {
      const sprite = new Sprite(frames.get('particle'));
      sprite.anchor.set(0.5);
      sprite.blendMode = 'add';
      sprite.visible = false;
      glowLayer.addChild(sprite);
      this.particles.push({
        sprite,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        from: 1,
        to: 0,
        drag: 0.9,
        gravity: 0,
        active: false,
      });
    }
    for (let i = 0; i < 48; i++) {
      const sprite = new Sprite(frames.get('railbeam'));
      sprite.anchor.set(0, 0.5);
      sprite.blendMode = 'add';
      sprite.visible = false;
      glowLayer.addChild(sprite);
      this.beams.push({ sprite, life: 0, maxLife: 0.22, active: false });
    }
    for (let i = 0; i < 48; i++) {
      const sprite = new Sprite(frames.get('ring'));
      sprite.anchor.set(0.5);
      sprite.blendMode = 'add';
      sprite.visible = false;
      glowLayer.addChild(sprite);
      this.rings.push({ sprite, life: 0, maxLife: 0.5, from: 0.2, to: 2, active: false });
    }
    for (let i = 0; i < 60; i++) {
      const sprite = new Sprite(frames.get('crater'));
      sprite.anchor.set(0.5);
      sprite.alpha = 0;
      decalLayer.addChild(sprite);
      this.craters.push(sprite);
    }
    for (let i = 0; i < 80; i++) {
      const container = new Container();
      const digits: Sprite[] = [];
      for (let d = 0; d < 4; d++) {
        const s = new Sprite(frames.get('digit_0'));
        s.anchor.set(0.5);
        s.scale.set(0.8);
        s.visible = false;
        container.addChild(s);
        digits.push(s);
      }
      container.visible = false;
      uiLayer.addChild(container);
      this.digits.push({ container, digits, life: 0, maxLife: 0.65, x: 0, y: 0, active: false });
    }
  }

  private acquireParticle(): Particle | null {
    for (const p of this.particles) {
      if (!p.active) return p;
    }
    return null;
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    from: number,
    to: number,
    tint: number,
    gravity = 0,
    drag = 0.9,
  ): void {
    const p = this.acquireParticle();
    if (!p) return;
    p.active = true;
    p.sprite.visible = true;
    p.sprite.position.set(x * 120, y * 120);
    p.sprite.tint = tint;
    p.sprite.alpha = 1;
    p.sprite.scale.set(from);
    p.vx = vx;
    p.vy = vy;
    p.life = life;
    p.maxLife = life;
    p.from = from;
    p.to = to;
    p.gravity = gravity;
    p.drag = drag;
  }

  private spawnRing(x: number, y: number, from: number, to: number, life: number, tint: number, alpha = 1): void {
    for (const r of this.rings) {
      if (r.active) continue;
      r.active = true;
      r.sprite.visible = true;
      r.sprite.position.set(x * 120, y * 120);
      r.sprite.tint = tint;
      r.sprite.scale.set(from);
      r.sprite.alpha = alpha;
      r.from = from;
      r.to = to;
      r.life = life;
      r.maxLife = life;
      return;
    }
  }

  hitSpark(x: number, y: number, kind: 'bullet' | 'rail' | 'mortar' | 'emp'): void {
    const tint = kind === 'rail' ? 0x93c5fd : kind === 'emp' ? 0xc084fc : kind === 'mortar' ? 0xff8c3c : 0xffe0a0;
    const count = kind === 'bullet' ? 3 : 6;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 4;
      this.spawnParticle(x, y, Math.cos(a) * speed, Math.sin(a) * speed, 0.18 + Math.random() * 0.12, 0.5, 0.05, tint);
    }
  }

  muzzle(x: number, y: number, angle: number, tier: number): void {
    const px = x + Math.cos(angle) * 0.3;
    const py = y + Math.sin(angle) * 0.3;
    for (let i = 0; i < 3 + tier; i++) {
      const a = angle + (Math.random() - 0.5) * 0.8;
      const speed = 3 + Math.random() * 6;
      this.spawnParticle(px, py, Math.cos(a) * speed, Math.sin(a) * speed, 0.1 + Math.random() * 0.1, 0.7, 0.02, 0xffd08a);
    }
  }

  beam(x: number, y: number, angle: number, length: number, tier: number): void {
    for (const b of this.beams) {
      if (b.active) continue;
      b.active = true;
      b.sprite.visible = true;
      b.sprite.position.set(x * 120, y * 120);
      b.sprite.rotation = angle;
      b.sprite.scale.set((length * 120) / 96, 0.8 + tier * 0.28);
      b.sprite.tint = tier >= 3 ? 0xffffff : 0x93c5fd;
      b.sprite.alpha = 1;
      b.life = 0.22;
      b.maxLife = 0.22;
      this.spawnRing(x + Math.cos(angle) * 0.25, y + Math.sin(angle) * 0.25, 0.1, 1.2, 0.2, 0x93c5fd, 0.8);
      return;
    }
  }

  pulse(x: number, y: number, radius: number, tier: number): void {
    this.spawnRing(x, y, 0.2, (radius * 120) / 116, 0.36, tier >= 3 ? 0xd8b4fe : 0xa855f7, 0.95);
    this.spawnRing(x, y, 0.1, (radius * 120) / 140, 0.5, 0x38bdf8, 0.5);
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      this.spawnParticle(x, y, Math.cos(a) * 4, Math.sin(a) * 4, 0.3, 0.6, 0.05, 0xc084fc);
    }
  }

  explosion(x: number, y: number, radius: number, kind: 'mortar' | 'orbital'): void {
    const px = radius * 120;
    this.spawnRing(x, y, 0.25, px / 116, 0.4, kind === 'orbital' ? 0x38bdf8 : 0xff8c3c, 1);
    this.spawnRing(x, y, 0.1, px / 150, 0.6, 0xffffff, 0.6);
    const count = kind === 'orbital' ? 48 : 26;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * (kind === 'orbital' ? 14 : 9);
      this.spawnParticle(
        x,
        y,
        Math.cos(a) * speed,
        Math.sin(a) * speed,
        0.35 + Math.random() * 0.45,
        0.9,
        0.05,
        kind === 'orbital' ? (i % 3 === 0 ? 0xffffff : 0x38bdf8) : i % 3 === 0 ? 0xffd08a : 0xff6b2b,
        2,
        0.92,
      );
    }
    this.crater(x, y, radius);
  }

  crater(x: number, y: number, scale: number): void {
    const sprite = this.craters[this.craterIndex];
    this.craterIndex = (this.craterIndex + 1) % this.craters.length;
    sprite.position.set(x * 120 + (Math.random() - 0.5) * 14, y * 120 + (Math.random() - 0.5) * 14);
    sprite.scale.set(Math.min(1.6, 0.7 + scale * 0.45));
    sprite.rotation = Math.random() * Math.PI * 2;
    sprite.alpha = 0.8;
  }

  shieldBreak(x: number, y: number): void {
    this.spawnRing(x, y, 0.1, 0.9, 0.3, 0x38bdf8, 1);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 6;
      this.spawnParticle(x, y, Math.cos(a) * speed, Math.sin(a) * speed, 0.4, 0.6, 0.02, 0x7dd3fc);
    }
  }

  killBurst(x: number, y: number, heavy: boolean): void {
    const count = heavy ? 22 : 9;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * (heavy ? 8 : 4);
      this.spawnParticle(
        x,
        y,
        Math.cos(a) * speed,
        Math.sin(a) * speed,
        0.3 + Math.random() * 0.4,
        heavy ? 1.2 : 0.7,
        0.05,
        i % 2 === 0 ? 0xff3b47 : 0xff6b2b,
        1.5,
        0.93,
      );
    }
  }

  damageNumber(x: number, y: number, amount: number, tint = 0xffffff): void {
    if (amount < 1) return;
    let group: DigitGroup | null = null;
    for (const g of this.digits) {
      if (!g.active) {
        group = g;
        break;
      }
    }
    if (!group) return;
    const text = String(Math.min(9999, Math.round(amount)));
    const shown = Math.min(4, text.length);
    group.active = true;
    group.life = group.maxLife;
    group.x = x * 120 + (Math.random() - 0.5) * 16;
    group.y = y * 120 - 24;
    group.container.visible = true;
    group.container.alpha = 1;
    group.container.position.set(group.x, group.y);
    const totalW = shown * 16;
    for (let i = 0; i < group.digits.length; i++) {
      const d = group.digits[i];
      if (i < shown) {
        const ch = text[text.length - shown + i];
        d.texture = this.frames.get(`digit_${ch}`) ?? this.frames.get('digit_0')!;
        d.visible = true;
        d.tint = tint;
        d.position.set(-totalW / 2 + i * 16 + 8, 0);
      } else {
        d.visible = false;
      }
    }
  }

  update(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.vy += p.gravity * dt;
      p.sprite.x += p.vx * dt * 60;
      p.sprite.y += p.vy * dt * 60;
      p.sprite.alpha = 1 - t;
      p.sprite.scale.set(p.from + (p.to - p.from) * t);
    }
    for (const b of this.beams) {
      if (!b.active) continue;
      b.life -= dt;
      if (b.life <= 0) {
        b.active = false;
        b.sprite.visible = false;
        continue;
      }
      b.sprite.alpha = b.life / b.maxLife;
    }
    for (const r of this.rings) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.sprite.visible = false;
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      r.sprite.scale.set(r.from + (r.to - r.from) * t);
      r.sprite.alpha = (1 - t) * 0.9;
    }
    for (const c of this.craters) {
      if (c.alpha > 0) c.alpha = Math.max(0, c.alpha - dt * 0.012);
    }
    for (const g of this.digits) {
      if (!g.active) continue;
      g.life -= dt;
      if (g.life <= 0) {
        g.active = false;
        g.container.visible = false;
        continue;
      }
      g.y -= dt * 55;
      g.container.y = g.y;
      g.container.alpha = Math.min(1, g.life / (g.maxLife * 0.45));
    }
  }
}
