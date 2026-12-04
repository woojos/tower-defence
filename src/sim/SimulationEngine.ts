/**
 * SimulationEngine — fixed timestep (1/60 s) combat simulation.
 * Pure TypeScript: never imports PixiJS or touches the DOM.
 */
import { GameState } from './GameState';
import type { Enemy, EnemyType, Lane, Projectile, Tower } from './types';
import { Pool, makeEnemy, makeProjectile } from './Pools';
import { ENEMIES } from '../data/enemies';
import { towerTierStats } from '../data/towers';
import { positionAt, routeFor } from './routes';
import { resolveDamage } from './CombatMath';

export const FIXED_DT = 1 / 60;

interface DamageOpts {
  ignoreArmor: boolean;
  shieldMultiplier: number;
  tower: Tower | null;
  kind: 'bullet' | 'rail' | 'mortar' | 'emp';
  silent?: boolean;
}

export class SimulationEngine {
  private readonly s: GameState;
  private readonly enemyPool = new Pool<Enemy>(260, makeEnemy);
  private readonly projectilePool = new Pool<Projectile>(520, makeProjectile);
  private readonly pos = { x: 0, y: 0 };

  constructor(state: GameState) {
    this.s = state;
  }

  step(dt = FIXED_DT): void {
    const s = this.s;
    if (s.paused) return;
    if (s.phase === 'menu' || s.phase === 'victory' || s.phase === 'defeat') return;
    if (s.phase === 'card') {
      s.time += dt;
      s.resolveCardDeadline();
      return;
    }

    s.time += dt;

    this.updateWaves(dt);
    this.updateEnemies(dt);
    this.updateBurns(dt);
    this.updateTowers(dt);
    this.updateProjectiles(dt);
    this.updateOrbitals();
    this.cleanup();
    this.checkWaveCompletion();
  }

  reset(): void {
    this.enemyPool.items.forEach((e) => (e.alive = false));
    this.projectilePool.items.forEach((p) => (p.alive = false));
  }

  // ------------------------------------------------------------------- spawning

  private updateWaves(dt: number): void {
    const s = this.s;
    for (const w of s.activeWaves) {
      w.elapsed += dt;
      while (w.next < w.entries.length && w.entries[w.next].time <= w.elapsed) {
        this.spawnEnemy(w.entries[w.next], w.wave);
        w.next++;
      }
      if (w.next >= w.entries.length) w.spawnDone = true;
    }
  }

  private spawnEnemy(entry: { enemy: EnemyType; lane: Lane; hp: number; shield: number }, wave: number): void {
    const def = ENEMIES[entry.enemy];
    const e = this.enemyPool.acquire();
    e.id = this.s.nextId++;
    e.type = entry.enemy;
    e.wave = wave;
    e.lane = entry.lane;
    e.dist = 0;
    e.hp = entry.hp;
    e.maxHp = entry.hp;
    e.shield = entry.shield;
    e.maxShield = entry.shield;
    e.armor = def.armor;
    e.baseSpeed = def.speed;
    e.slowUntil = 0;
    e.slowAmount = 0;
    e.overloadedUntil = 0;
    e.shatteredUntil = 0;
    e.hitFlashUntil = 0;
    e.reward = def.reward;
    e.coreDamage = def.coreDamage;
    e.boss = def.boss;
    e.kbVx = 0;
    e.kbVy = 0;
    e.alive = true;
    const route = routeFor(entry.lane);
    const p = positionAt(route, 0, this.pos);
    e.x = p.x;
    e.y = p.y;
    e.angle = p.angle;
    this.s.enemies.push(e);
  }

  private freeEnemy(index: number): void {
    const enemy = this.s.enemies[index];
    this.enemyPool.release(enemy);
    this.s.enemies[index] = this.s.enemies[this.s.enemies.length - 1];
    this.s.enemies.pop();
  }

  // -------------------------------------------------------------------- enemies

  private updateEnemies(dt: number): void {
    const s = this.s;
    for (const e of s.enemies) {
      if (!e.alive) continue;
      const slow = s.time < e.slowUntil ? 1 - e.slowAmount : 1;
      const speed = e.baseSpeed * slow;
      e.dist += speed * dt;
      const route = routeFor(e.lane);
      if (e.dist >= route.total) {
        e.alive = false;
        s.damageBase(e.coreDamage);
        continue;
      }
      const p = positionAt(route, e.dist, this.pos);
      e.x = p.x;
      e.y = p.y;
      e.angle = p.angle;
    }
  }

  // --------------------------------------------------------------------- towers

  private updateTowers(dt: number): void {
    const s = this.s;
    for (const tower of s.towers) {
      if (tower.cooldown > 0) tower.cooldown -= dt;
      if (tower.recoil > 0) tower.recoil = Math.max(0, tower.recoil - dt * 6);
      if (tower.cooldown > 0) continue;

      const stats = towerTierStats(tower.type, tower.tier);
      const range = s.towerRange(tower);
      const target = this.pickTarget(tower, range);
      if (!target) continue;

      tower.angle = Math.atan2(target.y - tower.y, target.x - tower.x);
      const rate = Math.max(0.05, stats.fireRate * s.fireRateMul(tower));
      tower.cooldown = 1 / rate;
      tower.recoil = 1;

      switch (tower.type) {
        case 'autocannon':
          this.fireAutocannon(tower, target, stats.damage);
          break;
        case 'railgun':
          this.fireRailgun(tower, stats.damage, stats.pierce ?? 2, range);
          break;
        case 'mortar':
          this.fireMortar(tower, target, stats.damage, stats.aoe ?? 1.1);
          break;
        case 'emp':
          this.fireEmp(tower, stats.damage, stats.slow ?? 0.35, stats.slowDuration ?? 2.5, range);
          break;
      }
    }
  }

  private pickTarget(tower: Tower, range: number): Enemy | null {
    let best: Enemy | null = null;
    let bestScore = -Infinity;
    const r2 = range * range;
    for (const e of this.s.enemies) {
      if (!e.alive) continue;
      const dx = e.x - tower.x;
      const dy = e.y - tower.y;
      if (dx * dx + dy * dy > r2) continue;
      let score: number;
      switch (tower.priority) {
        case 'first':
          score = e.dist;
          break;
        case 'last':
          score = -e.dist;
          break;
        case 'strongest':
          score = e.hp + e.shield;
          break;
        case 'closest':
          score = -(dx * dx + dy * dy);
          break;
      }
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private fireAutocannon(tower: Tower, target: Enemy, baseDamage: number): void {
    const damage = baseDamage * this.s.towerDamageMul(tower);
    const p = this.acquireProjectile();
    p.type = 'autocannon';
    p.owner = tower.owner;
    p.towerId = tower.id;
    p.x = tower.x;
    p.y = tower.y;
    p.startX = tower.x;
    p.startY = tower.y;
    p.targetX = target.x;
    p.targetY = target.y;
    p.targetId = target.id;
    p.speed = 26;
    p.damage = damage;
    p.t = 0;
    p.flightTime = 0;
    p.aoe = 0;
    this.s.emit({
      t: 'shot',
      tower: 'autocannon',
      tier: tower.tier,
      x: tower.x,
      y: tower.y,
      angle: tower.angle,
      tx: target.x,
      ty: target.y,
      owner: tower.owner,
    });
  }

  private fireRailgun(tower: Tower, baseDamage: number, pierce: number, range: number): void {
    const s = this.s;
    const dx = Math.cos(tower.angle);
    const dy = Math.sin(tower.angle);
    const hits: Array<{ enemy: Enemy; proj: number }> = [];
    for (const e of s.enemies) {
      if (!e.alive) continue;
      const rx = e.x - tower.x;
      const ry = e.y - tower.y;
      const proj = rx * dx + ry * dy;
      if (proj <= 0 || proj > range) continue;
      const perp = Math.abs(rx * dy - ry * dx);
      if (perp <= 0.55) hits.push({ enemy: e, proj });
    }
    hits.sort((a, b) => a.proj - b.proj);
    const count = Math.min(pierce, hits.length);
    let maxProj = 0;
    const overpen = s.hasCard('overpenetration');
    for (let i = 0; i < count; i++) {
      const damage = baseDamage * s.towerDamageMul(tower) * (overpen ? 1 + 0.25 * i : 1);
      this.applyEnemyDamage(tower.owner, hits[i].enemy, damage, {
        ignoreArmor: true,
        shieldMultiplier: 1,
        tower,
        kind: 'rail',
      });
      maxProj = Math.max(maxProj, hits[i].proj);
    }
    s.emit({
      t: 'beam',
      x: tower.x,
      y: tower.y,
      angle: tower.angle,
      length: maxProj > 0 ? maxProj : range,
      tier: tower.tier,
      owner: tower.owner,
    });
  }

  private fireMortar(tower: Tower, target: Enemy, baseDamage: number, aoe: number): void {
    const s = this.s;
    const dist = Math.hypot(target.x - tower.x, target.y - tower.y);
    const flightTime = Math.min(1.9, Math.max(0.45, dist / 9));
    const slow = s.time < target.slowUntil ? 1 - target.slowAmount : 1;
    const predicted = positionAt(routeFor(target.lane), target.dist + target.baseSpeed * slow * flightTime, this.pos);
    const p = this.acquireProjectile();
    p.type = 'mortar';
    p.owner = tower.owner;
    p.towerId = tower.id;
    p.x = tower.x;
    p.y = tower.y;
    p.startX = tower.x;
    p.startY = tower.y;
    p.targetX = predicted.x;
    p.targetY = predicted.y;
    p.targetId = 0;
    p.speed = 0;
    p.damage = baseDamage * s.towerDamageMul(tower);
    p.t = 0;
    p.flightTime = flightTime;
    p.aoe = aoe;
    s.emit({
      t: 'shot',
      tower: 'mortar',
      tier: tower.tier,
      x: tower.x,
      y: tower.y,
      angle: tower.angle,
      tx: predicted.x,
      ty: predicted.y,
      owner: tower.owner,
    });
  }

  private fireEmp(tower: Tower, baseDamage: number, slow: number, slowDuration: number, range: number): void {
    const s = this.s;
    const inRange = s.enemiesInRange(tower.x, tower.y, range);
    if (inRange.length === 0) {
      tower.cooldown = 0;
      return;
    }
    const damage = baseDamage * s.towerDamageMul(tower);
    for (const e of inRange) {
      this.applyEnemyDamage(tower.owner, e, damage, {
        ignoreArmor: false,
        shieldMultiplier: 3,
        tower,
        kind: 'emp',
      });
      if (!e.alive) continue;
      e.overloadedUntil = Math.max(e.overloadedUntil, s.time + 4);
      e.slowUntil = Math.max(e.slowUntil, s.time + slowDuration);
      e.slowAmount = Math.max(e.slowAmount, slow);
    }
    if (s.hasCard('highVoltage')) {
      const slowed = s.enemies.filter((e) => e.alive && s.time < e.slowUntil && Math.hypot(e.x - tower.x, e.y - tower.y) <= range);
      for (let i = slowed.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [slowed[i], slowed[j]] = [slowed[j], slowed[i]];
      }
      for (const e of slowed.slice(0, 2)) {
        this.applyEnemyDamage(tower.owner, e, 40, {
          ignoreArmor: false,
          shieldMultiplier: 1,
          tower,
          kind: 'emp',
        });
      }
    }
    s.emit({ t: 'pulse', x: tower.x, y: tower.y, radius: range, tier: tower.tier, owner: tower.owner });
  }

  // ----------------------------------------------------------------- projectiles

  private acquireProjectile(): Projectile {
    const p = this.projectilePool.acquire();
    p.alive = true;
    this.s.projectiles.push(p);
    return p;
  }

  private updateProjectiles(dt: number): void {
    const s = this.s;
    for (const p of s.projectiles) {
      if (!p.alive) continue;
      if (p.type === 'autocannon') {
        let target: Enemy | null = null;
        for (const e of s.enemies) {
          if (e.id === p.targetId && e.alive) {
            target = e;
            break;
          }
        }
        if (target) {
          p.targetX = target.x;
          p.targetY = target.y;
        }
        const dx = p.targetX - p.x;
        const dy = p.targetY - p.y;
        const dist = Math.hypot(dx, dy);
        const step = p.speed * dt;
        if (dist <= step + 0.05) {
          p.alive = false;
          if (target) this.bulletHit(p, target);
        } else {
          p.x += (dx / dist) * step;
          p.y += (dy / dist) * step;
        }
      } else if (p.type === 'mortar') {
        p.t += dt / p.flightTime;
        if (p.t >= 1) {
          p.alive = false;
          this.mortarImpact(p);
        }
      } else {
        p.alive = false;
      }
    }
  }

  private bulletHit(p: Projectile, target: Enemy): void {
    const s = this.s;
    const tower = s.towerById(p.towerId);
    this.applyEnemyDamage(p.owner, target, p.damage, {
      ignoreArmor: false,
      shieldMultiplier: 1,
      tower: tower ?? null,
      kind: 'bullet',
    });
    if (!s.hasCard('ricochet') || Math.random() > 0.35) return;
    let next: Enemy | null = null;
    let best = 1.5 * 1.5;
    for (const e of s.enemies) {
      if (!e.alive || e === target) continue;
      const dx = e.x - target.x;
      const dy = e.y - target.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= best) {
        best = d2;
        next = e;
      }
    }
    if (next) {
      this.applyEnemyDamage(p.owner, next, p.damage, {
        ignoreArmor: false,
        shieldMultiplier: 1,
        tower: tower ?? null,
        kind: 'bullet',
      });
    }
  }

  private mortarImpact(p: Projectile): void {
    const s = this.s;
    const tower = s.towerById(p.towerId);
    s.emit({ t: 'impact', x: p.targetX, y: p.targetY, radius: p.aoe, kind: 'mortar', owner: p.owner });
    for (const e of s.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - p.targetX, e.y - p.targetY) > p.aoe) continue;
      e.shatteredUntil = Math.max(e.shatteredUntil, s.time + 4);
      this.applyEnemyDamage(p.owner, e, p.damage, {
        ignoreArmor: false,
        shieldMultiplier: 1,
        tower: tower ?? null,
        kind: 'mortar',
      });
    }
    if (s.hasCard('thermobaric')) {
      s.burns.push({
        x: p.targetX,
        y: p.targetY,
        radius: p.aoe * 0.9,
        until: s.time + 3,
        dps: 20,
        tickAt: s.time,
        owner: p.owner,
      });
    }
  }

  // -------------------------------------------------------------------- abilities

  private updateOrbitals(): void {
    const s = this.s;
    for (let i = s.orbitals.length - 1; i >= 0; i--) {
      const o = s.orbitals[i];
      if (s.time < o.fireAt) continue;
      s.orbitals.splice(i, 1);
      s.emit({ t: 'impact', x: o.x, y: o.y, radius: 1.6, kind: 'orbital', owner: o.owner });
      for (const e of s.enemies) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - o.x, e.y - o.y) > 1.6) continue;
        this.applyEnemyDamage(o.owner, e, 250, {
          ignoreArmor: true,
          shieldMultiplier: 1,
          tower: null,
          kind: 'rail',
        });
      }
    }
  }

  private updateBurns(_dt: number): void {
    const s = this.s;
    for (const b of s.burns) {
      if (s.time >= b.until) continue;
      if (s.time >= b.tickAt) {
        b.tickAt = s.time + 0.25;
        for (const e of s.enemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - b.x, e.y - b.y) > b.radius) continue;
          this.applyEnemyDamage(b.owner, e, b.dps * 0.25, {
            ignoreArmor: false,
            shieldMultiplier: 1,
            tower: null,
            kind: 'mortar',
            silent: true,
          });
        }
      }
    }
  }

  // ---------------------------------------------------------------------- damage

  private applyEnemyDamage(owner: 1 | 2, enemy: Enemy, base: number, opts: DamageOpts): void {
    if (!enemy.alive) return;
    const s = this.s;
    const flags = {
      ignoreArmor: opts.ignoreArmor,
      shattered: s.time < enemy.shatteredUntil,
      overloaded: s.time < enemy.overloadedUntil,
      shieldMultiplier: opts.shieldMultiplier,
    };
    const res = resolveDamage(base, enemy.shield, enemy.hp, enemy.armor, flags);
    enemy.shield = Math.max(0, enemy.shield - res.shieldLost);
    enemy.hp = Math.max(0, enemy.hp - res.hpLost);
    const total = res.shieldLost + res.hpLost;
    if (opts.tower) s.markTowerDamage(opts.tower, total);
    else s.markAbilityDamage(owner, total);
    if (res.shieldBroken) s.emit({ t: 'shieldBreak', x: enemy.x, y: enemy.y });
    if (!opts.silent) {
      enemy.hitFlashUntil = s.time + (2 / 60);
      s.emit({ t: 'hit', x: enemy.x, y: enemy.y, kind: opts.kind, amount: total });
    }
    if (res.killed) {
      enemy.alive = false;
      if (opts.tower) opts.tower.kills++;
      s.registerKill(enemy, owner);
    }
  }

  // --------------------------------------------------------------------- cleanup

  private cleanup(): void {
    const s = this.s;
    for (let i = s.enemies.length - 1; i >= 0; i--) {
      if (!s.enemies[i].alive) this.freeEnemy(i);
    }
    for (let i = s.projectiles.length - 1; i >= 0; i--) {
      const p = s.projectiles[i];
      if (!p.alive) {
        this.projectilePool.release(p);
        s.projectiles[i] = s.projectiles[s.projectiles.length - 1];
        s.projectiles.pop();
      }
    }
    for (let i = s.burns.length - 1; i >= 0; i--) {
      if (s.time >= s.burns[i].until) s.burns.splice(i, 1);
    }
    for (let i = s.buffs.length - 1; i >= 0; i--) {
      if (s.time >= s.buffs[i].until) s.buffs.splice(i, 1);
    }
    s.stats.duration = s.time;
  }

  private checkWaveCompletion(): void {
    const s = this.s;
    for (let i = s.activeWaves.length - 1; i >= 0; i--) {
      const w = s.activeWaves[i];
      if (!w.spawnDone) continue;
      const alive = s.enemies.some((e) => e.alive && e.wave === w.wave);
      if (alive) continue;
      s.activeWaves.splice(i, 1);
      s.completeWave(w.wave);
    }
    if (
      s.phase === 'combat' &&
      s.activeWaves.length === 0 &&
      s.enemies.length === 0 &&
      s.projectiles.length === 0
    ) {
      s.onCombatFinished();
    }
  }
}
