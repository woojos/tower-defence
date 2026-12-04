/**
 * SceneRenderer — PixiJS v8 / WebGL 2 presentation of the pure simulation.
 * Six fixed layers, one atlas, zero per-frame sprite allocation in battle.
 */
import { Application, Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { GameState } from '../sim/GameState';
import type { Enemy, SimEvent } from '../sim/types';
import {
  BASE,
  GRID_H,
  GRID_W,
  TILE,
  isBuildable,
  isHighGround,
  isPath,
  tileVariant,
} from '../data/map_sector01';
import { ENEMIES } from '../data/enemies';
import { WAVES } from '../data/waves';
import { positionAt, routeFor } from '../sim/routes';
import { FxManager } from './FxManager';
import { RadialMenuView, type RadialState } from './RadialMenuView';
import { CardView } from './CardView';

interface EnemyView {
  sprite: Sprite;
  shadow: Sprite;
  hpBg: Sprite;
  hpFill: Sprite;
  shield: Sprite;
  flash: Sprite;
  seen: number;
}

interface TowerView {
  base: Sprite;
  turret: Sprite;
  ring: Sprite;
  type: string;
  tier: number;
  seen: number;
}

interface ProjectileView {
  sprite: Sprite;
  shadow: Sprite | null;
  seen: number;
}

interface Chevron {
  sprite: Sprite;
  lane: 'upper' | 'lower';
  offset: number;
}

export interface RenderUi {
  radials: [RadialState | null, RadialState | null];
}

const OWNER_COLOR: Record<1 | 2, number> = { 1: 0xffb020, 2: 0x22d3ee };
const TILE_PX = TILE;

export class SceneRenderer {
  readonly app = new Application();
  private readonly frames: Map<string, Texture>;
  private readonly battleRoot = new Container();
  private readonly terrainLayer = new Container();
  private readonly decalLayer = new Container();
  private readonly shadowLayer = new Container();
  private readonly entityLayer = new Container();
  private readonly glowLayer = new Container();
  private readonly uiLayer = new Container();
  private readonly linkGfx = new Graphics();
  private readonly burnGfx = new Graphics();
  private readonly laneGfx = new Graphics();
  private readonly rangeGfx = new Graphics();
  private readonly orbitalGfx = new Graphics();
  private readonly cursorSprites: [Sprite, Sprite] = [new Sprite(), new Sprite()];
  private readonly cursorGlows: [Sprite, Sprite] = [new Sprite(), new Sprite()];
  private readonly baseGlow: Sprite;
  private readonly chevrons: Chevron[] = [];
  private readonly enemyViews = new Map<number, EnemyView>();
  private readonly towerViews = new Map<number, TowerView>();
  private readonly projectileViews = new Map<number, ProjectileView>();
  private readonly fx: FxManager;
  private readonly radials: [RadialMenuView, RadialMenuView];
  private readonly cards: CardView;
  private epoch = 0;
  private shakeTime = 0;
  private shakeDuration = 0;
  private shakeAmount = 0;
  private readonly pos = { x: 0, y: 0 };
  private initialised = false;
  private perfMode = false;
  shakeEnabled = true;

  constructor(frames: Map<string, Texture>) {
    this.frames = frames;
    this.fx = new FxManager(frames, this.decalLayer, this.glowLayer, this.uiLayer);
    this.radials = [new RadialMenuView(frames, this.uiLayer), new RadialMenuView(frames, this.uiLayer)];
    this.cards = new CardView(frames, this.uiLayer);
    this.baseGlow = new Sprite(frames.get('glow'));
    this.baseGlow.anchor.set(0.5);
    this.baseGlow.blendMode = 'add';
    this.baseGlow.tint = 0xffb020;
    this.baseGlow.alpha = 0.35;
    this.baseGlow.scale.set(2.4);
  }

  async init(): Promise<HTMLCanvasElement> {
    await this.app.init({
      width: 1920,
      height: 1080,
      background: 0x070c12,
      antialias: false,
      resolution: 1,
      autoDensity: false,
      preference: 'webgl',
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
      autoStart: false,
    });

    this.glowLayer.blendMode = 'add';
    this.linkGfx.blendMode = 'add';
    this.battleRoot.addChild(
      this.terrainLayer,
      this.decalLayer,
      this.shadowLayer,
      this.entityLayer,
      this.glowLayer,
    );
    this.uiLayer.addChild(this.rangeGfx, this.orbitalGfx);
    this.glowLayer.addChild(this.linkGfx);
    this.decalLayer.addChild(this.burnGfx);
    this.decalLayer.addChild(this.laneGfx);

    this.app.stage.addChild(this.battleRoot, this.uiLayer);

    for (let i = 0; i < 2; i++) {
      const cursor = this.cursorSprites[i];
      cursor.texture = this.frames.get('cursor')!;
      cursor.anchor.set(0.5);
      cursor.scale.set(0.92);
      cursor.tint = OWNER_COLOR[(i + 1) as 1 | 2];
      cursor.alpha = 0.95;
      cursor.visible = false;
      this.uiLayer.addChild(cursor);
      const glow = this.cursorGlows[i];
      glow.texture = this.frames.get('glow')!;
      glow.anchor.set(0.5);
      glow.blendMode = 'add';
      glow.tint = OWNER_COLOR[(i + 1) as 1 | 2];
      glow.alpha = 0.18;
      glow.scale.set(0.9);
      glow.visible = false;
      this.uiLayer.addChild(glow);
    }
    this.glowLayer.addChild(this.baseGlow);
    this.buildMap();
    this.initialised = true;
    return this.app.canvas as HTMLCanvasElement;
  }

  // -------------------------------------------------------------------- map

  private buildMap(): void {
    const low: Sprite[] = [];
    for (let ty = 0; ty < GRID_H; ty++) {
      for (let tx = 0; tx < GRID_W; tx++) {
        const pos = this.tilePos(tx, ty);
        let name: string;
        if (isHighGround(tx, ty)) continue;
        else if (isPath(tx, ty)) name = 'tile_path';
        else name = `tile_low_${tileVariant(tx, ty)}`;
        const sprite = new Sprite(this.frames.get(name)!);
        sprite.position.set(pos.x, pos.y);
        low.push(sprite);
        this.terrainLayer.addChild(sprite);
      }
    }
    // High ground last so the 14 px extrusion face overlays the lower tile.
    for (let ty = 0; ty < GRID_H; ty++) {
      for (let tx = 0; tx < GRID_W; tx++) {
        if (!isHighGround(tx, ty)) continue;
        const pos = this.tilePos(tx, ty);
        if (ty + 1 < GRID_H && !isHighGround(tx, ty + 1)) {
          const shadow = new Sprite(this.frames.get('plateau_shadow')!);
          shadow.position.set(pos.x, pos.y + TILE_PX - 2);
          shadow.alpha = 0.7;
          this.terrainLayer.addChild(shadow);
        }
        const sprite = new Sprite(this.frames.get('tile_high')!);
        sprite.position.set(pos.x, pos.y);
        this.terrainLayer.addChild(sprite);
      }
    }
    // Base core
    const base = new Sprite(this.frames.get('tile_base')!);
    base.position.set(BASE.tx * TILE_PX, BASE.ty * TILE_PX);
    this.terrainLayer.addChild(base);
    this.baseGlow.position.set(BASE.x * TILE_PX, BASE.y * TILE_PX);

    // Flowing direction chevrons along both routes
    const lanes: Array<'upper' | 'lower'> = ['upper', 'lower'];
    for (const lane of lanes) {
      const route = routeFor(lane);
      const count = Math.floor(route.total / 1.7);
      for (let i = 0; i < count; i++) {
        const sprite = new Sprite(this.frames.get('chevron')!);
        sprite.anchor.set(0.5);
        sprite.scale.set(0.9);
        sprite.alpha = 0.5;
        this.decalLayer.addChild(sprite);
        this.chevrons.push({ sprite, lane, offset: (i * route.total) / count });
      }
    }
  }

  private tilePos(tx: number, ty: number) {
    return { x: tx * TILE_PX, y: ty * TILE_PX };
  }

  // ------------------------------------------------------------------ events

  handleEvent(ev: SimEvent): void {
    switch (ev.t) {
      case 'shot':
        this.fx.muzzle(ev.x, ev.y, ev.angle, ev.tier);
        break;
      case 'beam':
        this.fx.beam(ev.x, ev.y, ev.angle, ev.length, ev.tier);
        if (ev.tier >= 3) this.shake(3, 0.12);
        break;
      case 'pulse':
        this.fx.pulse(ev.x, ev.y, ev.radius, ev.tier);
        break;
      case 'impact':
        this.fx.explosion(ev.x, ev.y, ev.radius, ev.kind);
        this.shake(ev.kind === 'orbital' ? 6 : 3, ev.kind === 'orbital' ? 0.2 : 0.12);
        break;
      case 'hit':
        if (ev.kind === 'rail') {
          this.fx.hitSpark(ev.x, ev.y, ev.kind);
          this.fx.damageNumber(ev.x, ev.y, ev.amount, 0x93c5fd);
        } else if (ev.kind === 'mortar' && ev.amount >= 15) {
          this.fx.hitSpark(ev.x, ev.y, ev.kind);
          this.fx.damageNumber(ev.x, ev.y, ev.amount, 0xff8c3c);
        } else if (ev.kind === 'emp') {
          this.fx.hitSpark(ev.x, ev.y, ev.kind);
        } else if (Math.random() < 0.35) {
          this.fx.hitSpark(ev.x, ev.y, ev.kind);
        }
        break;
      case 'kill':
        this.fx.killBurst(ev.x, ev.y, ev.enemy === 'dreadnought' || ev.enemy === 'aegis');
        if (ev.enemy === 'dreadnought') this.shake(6, 0.25);
        break;
      case 'shieldBreak':
        this.fx.shieldBreak(ev.x, ev.y);
        break;
      case 'build':
        this.fx.pulse(ev.x, ev.y, 0.7, 1);
        break;
      case 'upgrade':
        this.fx.pulse(ev.x, ev.y, 0.9, ev.tier);
        break;
      case 'sell':
        this.fx.hitSpark(ev.x, ev.y, 'bullet');
        break;
      case 'ability':
        this.shake(ev.ability === 'orbital' ? 4 : 2, 0.15);
        break;
      case 'baseHit':
        this.shake(5, 0.2);
        break;
      default:
        break;
    }
  }

  shake(amount: number, duration: number): void {
    if (!this.shakeEnabled) return;
    this.shakeAmount = Math.max(this.shakeAmount, amount);
    this.shakeDuration = Math.max(this.shakeDuration, duration);
    this.shakeTime = this.shakeDuration;
  }

  cardIndexAtX(px: number): number {
    return this.cards.indexAtX(px);
  }

  // ------------------------------------------------------------------ render

  render(state: GameState, dt: number, ui: RenderUi): void {
    if (!this.initialised) return;
    this.epoch++;

    this.updateBaseGlow(state);
    this.updateChevrons(state);
    this.updateLanePreview(state);
    this.updateEnemies(state);
    this.updateTowers(state);
    this.updateProjectiles(state);
    this.updateCursors(state, ui);
    this.updateZones(state);
    this.updateLinks(state);
    this.fx.update(dt);

    if (state.phase === 'card') {
      this.cards.update(
        state.cardOffer,
        state.cardHighlight as [number, number],
        state.cardVotes,
        state.commander,
        state.mode === 'coop',
      );
      this.radials[0].hide();
      this.radials[1].hide();
    } else {
      this.cards.hide();
      this.radials[0].update(ui.radials[0]);
      this.radials[1].update(ui.radials[1]);
    }

    // screen shake
    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      const t = Math.max(0, this.shakeTime / Math.max(0.001, this.shakeDuration));
      const amp = this.shakeAmount * t;
      this.battleRoot.position.set((Math.random() - 0.5) * amp * 2, (Math.random() - 0.5) * amp * 2);
    } else {
      this.battleRoot.position.set(0, 0);
      this.shakeAmount = 0;
    }

    this.enemyViews.forEach((view, id) => {
      if (view.seen !== this.epoch) this.destroyEnemyView(id, view);
    });
    this.towerViews.forEach((view, id) => {
      if (view.seen !== this.epoch) this.destroyTowerView(id, view);
    });
    this.projectileViews.forEach((view, id) => {
      if (view.seen !== this.epoch) this.destroyProjectileView(id, view);
    });

    this.app.render();
  }

  /** Performance mode: render at 1280x720 and upscale the canvas in hardware. */
  setPerformanceMode(on: boolean): boolean {
    this.perfMode = on;
    const w = on ? 1280 : 1920;
    const h = on ? 720 : 1080;
    this.app.renderer.resize(w, h);
    this.app.stage.scale.set(w / 1920, h / 1080);
    return this.perfMode;
  }

  get performanceMode(): boolean {
    return this.perfMode;
  }

  private updateBaseGlow(state: GameState): void {
    const hpRatio = state.baseHp / state.maxBaseHp;
    this.baseGlow.alpha = 0.18 + Math.sin(state.time * 2.2) * 0.06 + hpRatio * 0.2;
    this.baseGlow.scale.set(2.2 + Math.sin(state.time * 2.2) * 0.15);
    this.baseGlow.tint = hpRatio > 0.35 ? 0xffb020 : 0xff3b47;
  }

  private updateChevrons(state: GameState): void {
    const speed = 1.5;
    for (const c of this.chevrons) {
      const route = routeFor(c.lane);
      const dist = (c.offset + state.time * speed) % route.total;
      const p = positionAt(route, dist, this.pos);
      const inMap = p.x >= 0 && p.x <= 16 && p.y >= 0 && p.y <= 9;
      c.sprite.visible = inMap;
      if (!inMap) continue;
      c.sprite.position.set(p.x * TILE_PX, p.y * TILE_PX);
      c.sprite.rotation = p.angle;
      const edge = Math.min(p.x, 16 - p.x);
      c.sprite.alpha = Math.min(0.7, edge * 0.35 + 0.2) * (0.75 + Math.sin(state.time * 6 + c.offset) * 0.25);
    }
  }

  /** Before a wave starts, highlight the lanes the next wave will use. */
  private updateLanePreview(state: GameState): void {
    const g = this.laneGfx;
    g.clear();
    if (state.phase !== 'planning' || state.wave >= 10) return;
    const next = WAVES[state.wave];
    if (!next) return;
    const lanes = new Set<'upper' | 'lower'>();
    for (const group of next.groups) {
      if (group.lane === 'both') {
        lanes.add('upper');
        lanes.add('lower');
      } else {
        lanes.add(group.lane);
      }
    }
    const pulse = 0.07 + Math.sin(state.time * 2) * 0.025;
    for (const lane of lanes) {
      const route = routeFor(lane);
      g.moveTo(route.points[0].x * TILE_PX, route.points[0].y * TILE_PX);
      for (let i = 1; i < route.points.length; i++) {
        g.lineTo(route.points[i].x * TILE_PX, route.points[i].y * TILE_PX);
      }
      g.stroke({ width: 10, color: 0xff3b47, alpha: pulse });
      g.stroke({ width: 2, color: 0xff6b2b, alpha: pulse * 2.4 });
    }
  }

  // ----------------------------------------------------------------- enemies

  private enemyView(e: Enemy): EnemyView {
    let view = this.enemyViews.get(e.id);
    if (!view) {
      const def = ENEMIES[e.type];
      const sprite = new Sprite(this.frames.get(`enemy_${e.type}`)!);
      sprite.anchor.set(0.5);
      const scale = ((def.radius * 2 * TILE_PX) / 72) * 1.15;
      sprite.scale.set(scale);
      this.entityLayer.addChild(sprite);

      const shadow = new Sprite(this.frames.get('shadow')!);
      shadow.anchor.set(0.5);
      shadow.scale.set(def.radius * 2.4);
      shadow.alpha = 0.75;
      this.shadowLayer.addChild(shadow);

      const hpBg = new Sprite(this.frames.get('hp_bg')!);
      hpBg.anchor.set(0.5);
      this.entityLayer.addChild(hpBg);
      const hpFill = new Sprite(this.frames.get('hp_fill')!);
      hpFill.anchor.set(0, 0.5);
      this.entityLayer.addChild(hpFill);
      const shield = new Sprite(this.frames.get('shield_ring')!);
      shield.anchor.set(0.5);
      shield.blendMode = 'add';
      this.entityLayer.addChild(shield);
      const flash = new Sprite(this.frames.get('glow')!);
      flash.anchor.set(0.5);
      flash.blendMode = 'add';
      flash.visible = false;
      this.entityLayer.addChild(flash);

      view = { sprite, shadow, hpBg, hpFill, shield, flash, seen: this.epoch };
      this.enemyViews.set(e.id, view);
    }
    view.seen = this.epoch;
    return view;
  }

  private updateEnemies(state: GameState): void {
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const def = ENEMIES[e.type];
      const view = this.enemyView(e);
      const px = e.x * TILE_PX;
      const py = e.y * TILE_PX;
      view.sprite.position.set(px, py);
      view.sprite.rotation = e.angle;
      view.sprite.alpha = 1;

      const size = def.radius * 2 * TILE_PX;
      view.shadow.position.set(px, py + size * 0.28);
      view.shadow.scale.set(def.radius * 2.4);

      const hitFlash = state.time < e.hitFlashUntil;
      const shattered = state.time < e.shatteredUntil;
      const overloaded = state.time < e.overloadedUntil;
      view.flash.visible = hitFlash || shattered || overloaded;
      if (view.flash.visible) {
        view.flash.position.set(px, py);
        view.flash.tint = hitFlash ? 0xffffff : shattered ? 0xfbbf24 : 0xa855f7;
        view.flash.alpha = hitFlash ? 0.55 : 0.26;
        view.flash.scale.set(def.radius * 2.6);
      }

      const barW = Math.max(34, size * 0.9);
      const barY = py - size * 0.62 - 12;
      view.hpBg.position.set(px, barY);
      view.hpBg.scale.set(barW / 64, 0.85);
      const ratio = Math.max(0, e.hp / e.maxHp);
      view.hpFill.position.set(px - barW / 2 + 2, barY);
      view.hpFill.scale.set((barW - 4) / 60 * ratio, 1);
      view.hpFill.tint = ratio > 0.5 ? 0x34d399 : ratio > 0.25 ? 0xfbbf24 : 0xff3b47;
      view.hpBg.visible = e.boss || ratio < 1 || e.shield > 0;
      view.hpFill.visible = view.hpBg.visible;

      if (e.shield > 0) {
        view.shield.visible = true;
        view.shield.position.set(px, py);
        view.shield.scale.set((def.radius * TILE_PX * 1.55) / 40);
        view.shield.alpha = 0.5 + Math.sin(state.time * 4 + e.id) * 0.18;
      } else {
        view.shield.visible = false;
      }
      if (state.time < e.shatteredUntil) view.shield.tint = 0xfbbf24;
      else view.shield.tint = 0xffffff;
    }
  }

  private destroyEnemyView(id: number, view: EnemyView): void {
    view.sprite.visible = false;
    view.shadow.visible = false;
    view.hpBg.visible = false;
    view.hpFill.visible = false;
    view.shield.visible = false;
    view.flash.visible = false;
    view.sprite.destroy();
    view.shadow.destroy();
    view.hpBg.destroy();
    view.hpFill.destroy();
    view.shield.destroy();
    view.flash.destroy();
    this.enemyViews.delete(id);
  }

  // ------------------------------------------------------------------ towers

  private updateTowers(state: GameState): void {
    for (const tower of state.towers) {
      let view = this.towerViews.get(tower.id);
      if (!view || view.tier !== tower.tier || view.type !== tower.type) {
        if (view) this.destroyTowerView(tower.id, view);
        const base = new Sprite(this.frames.get(`towerbase_${tower.type}_${tower.tier}`)!);
        base.anchor.set(0.5);
        base.scale.set(1.15);
        base.position.set(tower.x * TILE_PX, tower.y * TILE_PX);
        this.entityLayer.addChild(base);
        const turret = new Sprite(this.frames.get(`towerturret_${tower.type}_${tower.tier}`)!);
        turret.anchor.set(0.5);
        turret.scale.set(1.35);
        this.entityLayer.addChild(turret);
        const ring = new Sprite(this.frames.get('owner_ring')!);
        ring.anchor.set(0.5);
        ring.tint = OWNER_COLOR[tower.owner];
        ring.alpha = 0.35;
        ring.scale.set(0.92);
        ring.blendMode = 'add';
        this.entityLayer.addChild(ring);
        view = { base, turret, ring, type: tower.type, tier: tower.tier, seen: this.epoch };
        this.towerViews.set(tower.id, view);
      }
      view.seen = this.epoch;
      const px = tower.x * TILE_PX;
      const py = tower.y * TILE_PX;
      view.base.position.set(px, py);
      view.ring.position.set(px, py + 2);
      view.ring.alpha = 0.22 + Math.sin(state.time * 2 + tower.id) * 0.06 + (state.mode === 'coop' ? 0.08 : 0);
      const kick = tower.recoil * 7;
      view.turret.position.set(px - Math.cos(tower.angle) * kick, py - Math.sin(tower.angle) * kick);
      view.turret.rotation = tower.angle;
    }
  }

  private destroyTowerView(id: number, view: TowerView): void {
    view.base.visible = false;
    view.turret.visible = false;
    view.ring.visible = false;
    view.base.destroy();
    view.turret.destroy();
    view.ring.destroy();
    this.towerViews.delete(id);
  }

  // -------------------------------------------------------------- projectiles

  private updateProjectiles(state: GameState): void {
    for (const p of state.projectiles) {
      if (!p.alive) continue;
      let view = this.projectileViews.get(p.id);
      if (!view) {
        if (p.type === 'autocannon') {
          const sprite = new Sprite(this.frames.get('tracer')!);
          sprite.anchor.set(0.5);
          sprite.blendMode = 'add';
          sprite.scale.set(1.2, 1);
          this.glowLayer.addChild(sprite);
          view = { sprite, shadow: null, seen: this.epoch };
        } else if (p.type === 'mortar') {
          const sprite = new Sprite(this.frames.get('shell')!);
          sprite.anchor.set(0.5);
          this.entityLayer.addChild(sprite);
          const shadow = new Sprite(this.frames.get('shadow')!);
          shadow.anchor.set(0.5);
          shadow.alpha = 0.5;
          shadow.scale.set(0.35);
          this.shadowLayer.addChild(shadow);
          view = { sprite, shadow, seen: this.epoch };
        } else {
          continue;
        }
        this.projectileViews.set(p.id, view);
      }
      view.seen = this.epoch;
      if (p.type === 'autocannon') {
        const angle = Math.atan2(p.targetY - p.y, p.targetX - p.x);
        view.sprite.position.set(p.x * TILE_PX, p.y * TILE_PX);
        view.sprite.rotation = angle;
        view.sprite.alpha = 0.95;
      } else {
        const t = Math.min(1, p.t);
        const gx = (p.startX + (p.targetX - p.startX) * t) * TILE_PX;
        const gy = (p.startY + (p.targetY - p.startY) * t) * TILE_PX;
        const lift = Math.sin(Math.PI * t) * 70;
        view.sprite.position.set(gx, gy - lift);
        view.sprite.rotation = Math.atan2(
          (p.targetY - p.startY) * TILE_PX,
          (p.targetX - p.startX) * TILE_PX,
        );
        view.sprite.scale.set(1 + lift / 260);
        if (view.shadow) {
          view.shadow.position.set(gx, gy);
          view.shadow.scale.set(0.35 + lift / 400);
        }
      }
    }
  }

  private destroyProjectileView(id: number, view: ProjectileView): void {
    view.sprite.visible = false;
    if (view.shadow) view.shadow.visible = false;
    view.sprite.destroy();
    if (view.shadow) view.shadow.destroy();
    this.projectileViews.delete(id);
  }

  // ----------------------------------------------------------------- cursors

  private updateCursors(state: GameState, ui: RenderUi): void {
    const count = state.mode === 'coop' ? 2 : 1;
    const modal = state.phase === 'card' || state.phase === 'menu';
    for (let i = 0; i < 2; i++) {
      const active = i < count && !modal;
      const spr = this.cursorSprites[i];
      const glow = this.cursorGlows[i];
      spr.visible = active;
      glow.visible = active;
      if (!active) continue;
      const p = state.players[i];
      spr.position.set(p.cursorX * TILE_PX, p.cursorY * TILE_PX);
      glow.position.copyFrom(spr.position);
      const pulse = 0.86 + Math.sin(state.time * 5 + i) * 0.04;
      spr.scale.set(pulse);
      spr.tint = OWNER_COLOR[(i + 1) as 1 | 2];
      glow.tint = OWNER_COLOR[(i + 1) as 1 | 2];
    }

    const g = this.rangeGfx;
    g.clear();
    const og = this.orbitalGfx;
    og.clear();
    if (state.phase !== 'planning' && state.phase !== 'combat') return;
    // overclock zones
    for (const buff of state.buffs) {
      if (buff.kind !== 'overclock') continue;
      const r = buff.radius * TILE_PX;
      const alpha = 0.12 + Math.sin(state.time * 6) * 0.04;
      g.circle(buff.x * TILE_PX, buff.y * TILE_PX, r).fill({ color: 0x22d3ee, alpha });
      g.circle(buff.x * TILE_PX, buff.y * TILE_PX, r).stroke({ width: 2, color: 0x22d3ee, alpha: 0.5 });
    }

    for (let i = 0; i < count; i++) {
      const p = state.players[i];
      const color = OWNER_COLOR[(i + 1) as 1 | 2];
      const cx = p.cursorX * TILE_PX;
      const cy = p.cursorY * TILE_PX;
      const tx = Math.floor(p.cursorX);
      const ty = Math.floor(p.cursorY);
      const buildable = isBuildable(tx, ty);
      const occupied = state.towerAt(tx, ty);
      const path = isPath(tx, ty);
      const fill = path ? 0xff3b47 : occupied ? 0x38bdf8 : buildable ? color : 0xff3b47;
      g.rect(tx * TILE_PX + 3, ty * TILE_PX + 3, TILE_PX - 6, TILE_PX - 6).fill({ color: fill, alpha: 0.06 });
      g.rect(tx * TILE_PX + 3, ty * TILE_PX + 3, TILE_PX - 6, TILE_PX - 6).stroke({
        width: 2,
        color: fill,
        alpha: 0.5,
      });

      if (occupied) {
        const range = state.towerRange(occupied) * TILE_PX;
        g.circle(cx, cy, range).fill({ color, alpha: 0.05 });
        g.circle(cx, cy, range).stroke({ width: 2, color, alpha: 0.5 });
        if (state.isOnHighGround(occupied)) {
          g.poly([cx + 40, cy - 46, cx + 52, cy - 26, cx + 28, cy - 26]).fill({ color: 0x38bdf8, alpha: 0.9 });
        }
      } else if (buildable && i === 0 && ui.radials[0] === null) {
        // high ground hint
        if (isHighGround(tx, ty)) {
          g.poly([cx + 40, cy - 46, cx + 52, cy - 26, cx + 28, cy - 26]).fill({ color: 0x38bdf8, alpha: 0.85 });
        }
      }
    }

    // orbital targeting
    for (const o of state.orbitals) {
      const px = o.x * TILE_PX;
      const py = o.y * TILE_PX;
      const t = Math.max(0, Math.min(1, (o.fireAt - state.time) / 0.6));
      og.circle(px, py, 1.6 * TILE_PX).stroke({ width: 2, color: 0x38bdf8, alpha: 0.35 + (1 - t) * 0.5 });
      og.circle(px, py, 1.6 * TILE_PX).fill({ color: 0x38bdf8, alpha: 0.06 + (1 - t) * 0.08 });
      const spin = state.time * 3;
      for (let k = 0; k < 4; k++) {
        const a = spin + (Math.PI / 2) * k;
        og.moveTo(px + Math.cos(a) * 30, py + Math.sin(a) * 30);
        og.lineTo(px + Math.cos(a) * 62, py + Math.sin(a) * 62);
      }
      og.stroke({ width: 3, color: 0x7dd3fc, alpha: 0.9 });
      og.moveTo(px, 0).lineTo(px, py).stroke({ width: 2, color: 0x38bdf8, alpha: 0.18 });
    }
  }

  private updateZones(state: GameState): void {
    const g = this.burnGfx;
    g.clear();
    for (const b of state.burns) {
      const r = b.radius * TILE_PX;
      const pulse = 0.5 + Math.sin(state.time * 8 + b.x) * 0.2;
      g.circle(b.x * TILE_PX, b.y * TILE_PX, r).fill({ color: 0xff6b2b, alpha: 0.13 + pulse * 0.08 });
      g.circle(b.x * TILE_PX, b.y * TILE_PX, r).stroke({ width: 2, color: 0xff8c3c, alpha: 0.4 + pulse * 0.2 });
    }
  }

  private updateLinks(state: GameState): void {
    const g = this.linkGfx;
    g.clear();
    if (state.mode !== 'coop') return;
    const drawn = new Set<number>();
    for (const tower of state.towers) {
      if (!state.isLinked(tower)) continue;
      const neighbours = [
        [tower.tx + 1, tower.ty],
        [tower.tx - 1, tower.ty],
        [tower.tx, tower.ty + 1],
        [tower.tx, tower.ty - 1],
      ];
      for (const [tx, ty] of neighbours) {
        const other = state.towerAt(tx, ty);
        if (!other || other.owner === tower.owner) continue;
        const key = Math.min(tower.id, other.id) * 100000 + Math.max(tower.id, other.id);
        if (drawn.has(key)) continue;
        drawn.add(key);
        const mx = ((tower.x + other.x) / 2) * TILE_PX;
        const my = ((tower.y + other.y) / 2) * TILE_PX;
        g.moveTo(tower.x * TILE_PX, tower.y * TILE_PX);
        g.lineTo(mx, my);
        g.lineTo(other.x * TILE_PX, other.y * TILE_PX);
        g.stroke({ width: 4, color: 0x34d399, alpha: 0.32 + Math.sin(state.time * 5) * 0.12 });
        g.circle(mx, my, 4).fill({ color: 0xfde68a, alpha: 0.8 });
      }
    }
  }
}
