/**
 * GameState — run state, economy, tower build/sell/upgrade, waves and cards.
 * Pure TypeScript: no PixiJS, no DOM. The renderer only reads this state.
 */
import type {
  AbilityId,
  BuffZone,
  CardId,
  EconomyMode,
  Enemy,
  EnemyType,
  GameMode,
  GamePhase,
  Lane,
  OrbitalStrike,
  PlayerState,
  Projectile,
  RunStats,
  SimEvent,
  Tower,
  TowerType,
} from './types';
import type { Pt } from '../data/map_sector01';
import {
  BASE,
  isBaseTile,
  isBuildable,
  isHighGround,
  isPath,
} from '../data/map_sector01';
import { TOWERS, upgradeCost } from '../data/towers';
import { ENEMIES } from '../data/enemies';
import { TOTAL_WAVES, WAVES, type LaneChoice } from '../data/waves';
import { CARD_ORDER, CARDS } from '../data/cards';

const START_SCRAP_SOLO = 220;
const START_SCRAP_COOP = 130;
const CARD_WAVES = new Set([2, 4, 6, 8]);

export interface SpawnEntry {
  time: number;
  enemy: EnemyType;
  lane: Lane;
  hp: number;
  shield: number;
}

export interface ActiveWave {
  wave: number;
  entries: SpawnEntry[];
  next: number;
  elapsed: number;
  spawnDone: boolean;
}

export interface BurnZone {
  x: number;
  y: number;
  radius: number;
  until: number;
  dps: number;
  tickAt: number;
  owner: 1 | 2;
}

export interface BaseAnchor extends Pt {
  tx: number;
  ty: number;
}

function createPlayer(id: 1 | 2, scrap: number): PlayerState {
  return {
    id,
    scrap,
    cursorX: id === 1 ? 8 : 8,
    cursorY: id === 1 ? 3.5 : 5.5,
    energy: 0,
    ability: id === 1 ? 'orbital' : 'overclock',
    kills: 0,
    damage: 0,
    towersBuilt: 0,
  };
}

function createStats(): RunStats {
  return {
    damageByTower: { autocannon: 0, railgun: 0, mortar: 0, emp: 0 },
    playerDamage: { 1: 0, 2: 0 },
    playerKills: { 1: 0, 2: 0 },
    towersBuilt: 0,
    wavesCleared: 0,
    startedAt: 0,
    duration: 0,
  };
}

export class GameState {
  mode: GameMode = 'solo';
  economy: EconomyMode = 'split';
  phase: GamePhase = 'menu';
  paused = false;
  speed: 1 | 2 | 3 = 1;
  wave = 0;
  baseHp = 20;
  maxBaseHp = 20;
  time = 0;
  sharedScrap = 0;

  players: PlayerState[] = [createPlayer(1, 0), createPlayer(2, 0)];
  towers: Tower[] = [];
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  buffs: BuffZone[] = [];
  orbitals: OrbitalStrike[] = [];
  burns: BurnZone[] = [];
  activeWaves: ActiveWave[] = [];

  pendingCards = 0;
  cardOffer: CardId[] = [];
  cardVotes: Array<CardId | null> = [null, null];
  cardConflict = false;
  cardDeadline = 0;
  cardHighlight = [0, 0];
  commander: 1 | 2 = 1;
  ownedCards = new Set<CardId>();

  base: BaseAnchor = { tx: BASE.tx, ty: BASE.ty, x: BASE.x, y: BASE.y };
  events: SimEvent[] = [];
  stats: RunStats = createStats();
  nextId = 1;

  constructor() {
    this.startRun('solo', 'split');
    this.phase = 'menu';
  }

  // ---------------------------------------------------------------- lifecycle

  startRun(mode: GameMode, economy: EconomyMode): void {
    this.mode = mode;
    this.economy = mode === 'solo' ? 'split' : economy;
    this.phase = 'planning';
    this.paused = false;
    this.speed = 1;
    this.wave = 0;
    this.baseHp = 20;
    this.maxBaseHp = 20;
    this.time = 0;

    const start = mode === 'solo' ? START_SCRAP_SOLO : START_SCRAP_COOP;
    this.players = [createPlayer(1, start), createPlayer(2, mode === 'coop' ? start : 0)];
    if (this.mode === 'coop' && this.economy === 'shared') {
      // Shared Pool: one combined account instead of two split accounts.
      this.sharedScrap = START_SCRAP_COOP * 2;
      this.players[0].scrap = 0;
      this.players[1].scrap = 0;
    } else {
      this.sharedScrap = 0;
    }
    if (mode === 'coop') {
      this.players[1].cursorX = 8;
      this.players[1].cursorY = 5.5;
    }

    this.towers = [];
    this.enemies = [];
    this.projectiles = [];
    this.buffs = [];
    this.orbitals = [];
    this.burns = [];
    this.activeWaves = [];
    this.pendingCards = 0;
    this.cardOffer = [];
    this.cardVotes = [null, null];
    this.cardConflict = false;
    this.cardDeadline = 0;
    this.cardHighlight = [0, 0];
    this.commander = 1;
    this.ownedCards = new Set();
    this.events = [];
    this.stats = createStats();
    this.stats.startedAt = Date.now();
    this.nextId = 1;
  }

  // ------------------------------------------------------------------ economy

  scrapOf(player: 1 | 2): number {
    if (this.economy === 'shared') return this.sharedScrap;
    return this.players[player - 1].scrap;
  }

  addScrap(player: 1 | 2, amount: number): void {
    if (amount <= 0) return;
    if (this.economy === 'shared') this.sharedScrap += amount;
    else this.players[player - 1].scrap += amount;
  }

  spendScrap(player: 1 | 2, amount: number): boolean {
    if (this.economy === 'shared') {
      if (this.sharedScrap < amount) return false;
      this.sharedScrap -= amount;
      return true;
    }
    const p = this.players[player - 1];
    if (p.scrap < amount) return false;
    p.scrap -= amount;
    return true;
  }

  transferScrap(from: 1 | 2, amount = 50): boolean {
    if (this.mode !== 'coop' || this.economy !== 'split') return false;
    const src = this.players[from - 1];
    const dst = this.players[from === 1 ? 1 : 0];
    if (src.scrap < amount) return false;
    src.scrap -= amount;
    dst.scrap += amount;
    return true;
  }

  /** Split a kill reward. Co-op split budget gives each player a share. */
  grantReward(owner: 1 | 2, base: number, overloaded: boolean): number {
    const salvage = overloaded && this.hasCard('salvage') ? 1.25 : 1;
    const value = Math.round(base * salvage);
    if (this.mode === 'solo') {
      this.players[0].scrap += value;
    } else if (this.economy === 'shared') {
      this.sharedScrap += value;
    } else {
      // Split budget: both players get half, rounded up (nobody loses value).
      const half = Math.ceil(value / 2);
      this.players[owner - 1].scrap += half;
      this.players[owner === 1 ? 1 : 0].scrap += half;
    }
    return value;
  }

  grantBonus(amount: number): void {
    if (this.mode === 'solo') {
      this.players[0].scrap += amount;
      return;
    }
    if (this.economy === 'shared') {
      this.sharedScrap += amount;
      return;
    }
    // Split budget: both players get a half, rounded up.
    const half = Math.ceil(amount / 2);
    this.players[0].scrap += half;
    this.players[1].scrap += half;
  }

  addEnergy(player: 1 | 2, base: number): void {
    const gain = base * (this.hasCard('capacitor') ? 1.35 : 1);
    const p = this.players[player - 1];
    p.energy = Math.min(100, p.energy + gain);
  }

  // ------------------------------------------------------------------- towers

  hasCard(card: CardId): boolean {
    return this.ownedCards.has(card);
  }

  towerAt(tx: number, ty: number): Tower | undefined {
    return this.towers.find((t) => t.tx === tx && t.ty === ty);
  }

  towerById(id: number): Tower | undefined {
    return this.towers.find((t) => t.id === id);
  }

  canBuildAt(tx: number, ty: number): boolean {
    return isBuildable(tx, ty) && !this.towerAt(tx, ty);
  }

  buildTower(owner: 1 | 2, tx: number, ty: number, type: TowerType): Tower | null {
    if (this.phase !== 'planning' && this.phase !== 'combat') return null;
    if (!isBuildable(tx, ty)) {
      this.deny(tx, ty, isPath(tx, ty) ? 'Ścieżka wroga — nie można budować' : isBaseTile(tx, ty) ? 'Rdzeń bazy' : 'Poza mapą');
      return null;
    }
    if (this.towerAt(tx, ty)) {
      this.deny(tx, ty, 'Kafelek zajęty');
      return null;
    }
    const cost = TOWERS[type].tiers[0].cost;
    if (!this.spendScrap(owner, cost)) {
      this.deny(tx, ty, 'Za mało złomu');
      return null;
    }
    const tower: Tower = {
      id: this.nextId++,
      type,
      tier: 1,
      owner,
      tx,
      ty,
      x: tx + 0.5,
      y: ty + 0.5,
      cooldown: 0,
      angle: -Math.PI / 2,
      recoil: 0,
      priority: 'first',
      damageDealt: 0,
      kills: 0,
      builtWave: this.wave,
      invested: cost,
    };
    this.towers.push(tower);
    this.players[owner - 1].towersBuilt++;
    this.stats.towersBuilt++;
    this.emit({ t: 'build', x: tower.x, y: tower.y, tower: type, owner });
    return tower;
  }

  upgradeTower(owner: 1 | 2, tower: Tower): boolean {
    if (this.phase !== 'planning' && this.phase !== 'combat') return false;
    if (tower.tier >= 3) {
      this.deny(tower.x, tower.y, 'Maksymalny tier');
      return false;
    }
    const cost = upgradeCost(tower.type, tower.tier);
    if (!this.spendScrap(owner, cost)) {
      this.deny(tower.x, tower.y, 'Za mało złomu');
      return false;
    }
    tower.tier++;
    tower.invested += cost;
    this.emit({ t: 'upgrade', x: tower.x, y: tower.y, tower: tower.type, tier: tower.tier, owner });
    return true;
  }

  sellTower(owner: 1 | 2, tower: Tower): boolean {
    if (this.phase !== 'planning' && this.phase !== 'combat') return false;
    const refund = Math.round(tower.invested * (this.phase === 'planning' ? 1 : 0.75));
    this.addScrap(owner, refund);
    const idx = this.towers.indexOf(tower);
    if (idx >= 0) this.towers.splice(idx, 1);
    this.emit({ t: 'sell', x: tower.x, y: tower.y, tower: tower.type, owner });
    return true;
  }

  cyclePriority(tower: Tower): void {
    const order: Tower['priority'][] = ['first', 'strongest', 'closest', 'last'];
    tower.priority = order[(order.indexOf(tower.priority) + 1) % order.length];
  }

  // -------------------------------------------------------------- tower maths

  isOnHighGround(tower: Tower): boolean {
    return isHighGround(tower.tx, tower.ty);
  }

  towerRange(tower: Tower): number {
    let range = TOWERS[tower.type].range;
    if (this.isOnHighGround(tower)) range *= this.hasCard('elevation') ? 1.35 : 1.2;
    if (this.mode === 'coop' && this.hasCard('synergyGrid') && this.isLinked(tower)) range *= 1.1;
    return range;
  }

  towerDamageMul(tower: Tower): number {
    return this.isOnHighGround(tower) && this.hasCard('elevation') ? 1.15 : 1;
  }

  /** Co-op Link Bonus: orthogonal neighbour owned by the other player. */
  isLinked(tower: Tower): boolean {
    if (this.mode !== 'coop') return false;
    const neighbours = [
      [tower.tx + 1, tower.ty],
      [tower.tx - 1, tower.ty],
      [tower.tx, tower.ty + 1],
      [tower.tx, tower.ty - 1],
    ];
    for (const [tx, ty] of neighbours) {
      const other = this.towerAt(tx, ty);
      if (other && other.owner !== tower.owner) return true;
    }
    return false;
  }

  fireRateMul(tower: Tower): number {
    let mul = 1;
    if (this.isLinked(tower)) mul += this.hasCard('synergyGrid') ? 0.25 : 0.15;
    if (this.mode === 'solo' && this.hasCard('synergyGrid')) {
      const neighbours = [
        [tower.tx + 1, tower.ty],
        [tower.tx - 1, tower.ty],
        [tower.tx, tower.ty + 1],
        [tower.tx, tower.ty - 1],
      ];
      let count = 0;
      for (const [tx, ty] of neighbours) {
        const other = this.towerAt(tx, ty);
        if (other && other.type !== tower.type) count++;
      }
      mul += count * 0.08;
    }
    for (const buff of this.buffs) {
      if (buff.kind === 'overclock' && this.time < buff.until) {
        if (Math.hypot(tower.x - buff.x, tower.y - buff.y) <= buff.radius) mul += 0.6;
      }
    }
    return mul;
  }

  // -------------------------------------------------------------------- waves

  buildSpawnEntries(wave: number): SpawnEntry[] {
    const def = WAVES[wave - 1];
    if (!def) return [];
    const entries: SpawnEntry[] = [];
    for (const group of def.groups) {
      const base = ENEMIES[group.enemy];
      for (let i = 0; i < group.count; i++) {
        const lane = pickLane(group.lane, i);
        entries.push({
          time: group.delay + i * group.interval,
          enemy: group.enemy,
          lane,
          hp: group.hp ?? Math.round(base.hp * def.hpMul),
          shield: group.shield ?? Math.round(base.shield * def.hpMul),
        });
      }
    }
    entries.sort((a, b) => a.time - b.time);
    return entries;
  }

  currentWaveSpawned(): boolean {
    return this.activeWaves.every((w) => w.spawnDone);
  }

  enemiesRemaining(): number {
    return this.enemies.length;
  }

  canEarlyCall(): boolean {
    return (
      this.phase === 'combat' &&
      this.wave < TOTAL_WAVES &&
      this.activeWaves.length > 0 &&
      this.currentWaveSpawned() &&
      this.enemies.length > 0
    );
  }

  earlyCallBonus(): number {
    return 20 + 5 * (this.wave + 1);
  }

  startWave(early = false): boolean {
    if (this.phase !== 'planning' && this.phase !== 'combat') return false;
    if (this.wave >= TOTAL_WAVES) return false;
    if (early) {
      if (!this.canEarlyCall()) return false;
      const bonus = this.earlyCallBonus();
      this.grantBonus(bonus);
      this.emit({ t: 'earlyCall', wave: this.wave + 1 });
    }
    this.wave++;
    this.activeWaves.push({
      wave: this.wave,
      entries: this.buildSpawnEntries(this.wave),
      next: 0,
      elapsed: 0,
      spawnDone: false,
    });
    this.phase = 'combat';
    this.emit({ t: 'waveStart', wave: this.wave });
    return true;
  }

  // -------------------------------------------------------------------- cards

  private drawOffer(): CardId[] {
    const pool = CARD_ORDER.filter((c) => !this.ownedCards.has(c));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 3);
  }

  openCardOffer(): void {
    this.cardOffer = this.drawOffer();
    this.cardVotes = [null, null];
    this.cardConflict = false;
    this.cardHighlight = [0, 0];
    this.cardDeadline = this.time + 8;
    this.phase = this.cardOffer.length > 0 ? 'card' : 'planning';
    if (this.cardOffer.length === 0) {
      this.pendingCards = 0;
    }
  }

  voteCard(player: 1 | 2, index: number): void {
    if (this.phase !== 'card') return;
    const card = this.cardOffer[index];
    if (!card) return;
    this.cardVotes[player - 1] = card;
    if (this.mode === 'solo') {
      this.commitCard(card, player);
      return;
    }
    const [a, b] = this.cardVotes;
    if (a && b) {
      if (a === b) this.commitCard(a, player);
      else {
        this.cardConflict = true;
        this.cardDeadline = Math.min(this.cardDeadline, this.time + 2.5);
      }
    }
  }

  /** Tie-break: wave commander's vote wins. Called by the engine on timeout. */
  resolveCardConflict(): void {
    if (this.phase !== 'card' || !this.cardConflict) return;
    const vote = this.cardVotes[this.commander - 1];
    if (vote) this.commitCard(vote, this.commander);
    else {
      const fallback = this.cardOffer[this.cardHighlight[this.commander - 1]] ?? this.cardOffer[0];
      if (fallback) this.commitCard(fallback, this.commander);
    }
  }

  private commitCard(card: CardId, player: 1 | 2): void {
    this.ownedCards.add(card);
    this.pendingCards = Math.max(0, this.pendingCards - 1);
    this.emit({ t: 'cardPick', card, owner: player });
    this.commander = this.commander === 1 ? 2 : 1;
    if (this.pendingCards > 0) {
      this.openCardOffer();
    } else {
      this.phase = 'planning';
      this.cardOffer = [];
    }
  }

  /** Engine calls this exactly once per cleared wave. */
  completeWave(wave: number): void {
    const def = WAVES[wave - 1];
    if (!def) return;
    this.stats.wavesCleared++;
    this.grantBonus(def.reward);
    if (CARD_WAVES.has(wave)) this.pendingCards++;
    this.emit({ t: 'waveClear', wave });
  }

  resolveCardDeadline(): void {
    if (this.phase !== 'card' || this.time < this.cardDeadline) return;
    const card =
      this.cardVotes[this.commander - 1] ??
      this.cardOffer[this.cardHighlight[this.commander - 1]] ??
      this.cardOffer[0];
    if (card) this.commitCard(card, this.commander);
  }

  /** Called by the engine when every active wave and every enemy is gone. */
  onCombatFinished(): void {    if (this.phase === 'victory' || this.phase === 'defeat') return;
    if (this.wave >= TOTAL_WAVES) {
      this.phase = 'victory';
      this.stats.duration = this.time;
      this.emit({ t: 'gameOver', victory: true });
      return;
    }
    if (this.pendingCards > 0) {
      this.openCardOffer();
      return;
    }
    this.phase = 'planning';
  }

  // ---------------------------------------------------------------- abilities

  abilityFor(player: 1 | 2): AbilityId {
    return player === 1 ? 'orbital' : 'overclock';
  }

  canUseAbility(player: 1 | 2, ability: AbilityId): boolean {
    if (this.phase !== 'combat') return false;
    if (this.mode === 'coop' && ability !== this.abilityFor(player)) return false;
    return this.players[player - 1].energy >= 100;
  }

  useAbility(player: 1 | 2, ability: AbilityId): boolean {
    if (!this.canUseAbility(player, ability)) return false;
    const p = this.players[player - 1];
    p.energy = 0;
    const x = p.cursorX;
    const y = p.cursorY;
    if (ability === 'orbital') {
      this.orbitals.push({ id: this.nextId++, x, y, fireAt: this.time + 0.6, owner: player });
    } else {
      this.buffs.push({
        id: this.nextId++,
        kind: 'overclock',
        x,
        y,
        radius: 2.2,
        until: this.time + 6,
      });
      for (const tower of this.towers) {
        if (tower.type === 'railgun' && Math.hypot(tower.x - x, tower.y - y) <= 2.2) {
          tower.cooldown = 0;
        }
      }
      if (this.hasCard('capacitor')) this.shockwave(x, y, 2.4);
    }
    if (ability === 'orbital' && this.hasCard('capacitor')) this.shockwave(x, y, 1.9);
    this.emit({ t: 'ability', ability, x, y, owner: player });
    return true;
  }

  shockwave(x: number, y: number, radius: number): void {
    for (const e of this.enemies) {
      if (e.boss) continue;
      if (Math.hypot(e.x - x, e.y - y) <= radius) {
        e.dist = Math.max(0, e.dist - 0.75);
      }
    }
  }

  // ------------------------------------------------------------------- damage

  markTowerDamage(tower: Tower, amount: number): void {
    tower.damageDealt += amount;
    this.stats.damageByTower[tower.type] += amount;
    this.stats.playerDamage[tower.owner] += amount;
    this.players[tower.owner - 1].damage += amount;
  }

  markAbilityDamage(player: 1 | 2, amount: number): void {
    this.stats.playerDamage[player] += amount;
    this.players[player - 1].damage += amount;
  }

  registerKill(enemy: Enemy, owner: 1 | 2): void {
    const towerOwner: 1 | 2 = this.mode === 'solo' ? 1 : owner;
    this.players[towerOwner - 1].kills++;
    this.stats.playerKills[towerOwner]++;
    this.grantReward(towerOwner, enemy.reward, this.time < enemy.overloadedUntil);
    this.addEnergy(towerOwner, enemy.boss ? 25 : 4);
    this.emit({ t: 'kill', x: enemy.x, y: enemy.y, enemy: enemy.type, owner: towerOwner });
  }

  damageBase(amount: number): void {
    this.baseHp = Math.max(0, this.baseHp - amount);
    this.emit({ t: 'baseHit', damage: amount });
    if (this.baseHp <= 0) {
      this.phase = 'defeat';
      this.stats.duration = this.time;
      this.emit({ t: 'gameOver', victory: false });
    }
  }

  // -------------------------------------------------------------------- utils

  emit(event: SimEvent): void {
    this.events.push(event);
  }

  deny(x: number, y: number, reason: string): void {
    this.emit({ t: 'denied', x, y, reason });
  }

  cardDef(index: number) {
    const id = this.cardOffer[index];
    return id ? CARDS[id] : undefined;
  }

  clearEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  enemiesInRange(x: number, y: number, range: number): Enemy[] {
    const out: Enemy[] = [];
    const r2 = range * range;
    for (const e of this.enemies) {
      const dx = e.x - x;
      const dy = e.y - y;
      if (dx * dx + dy * dy <= r2) out.push(e);
    }
    return out;
  }

  cursorTile(player: 1 | 2): { tx: number; ty: number } {
    const p = this.players[player - 1];
    return { tx: Math.floor(p.cursorX), ty: Math.floor(p.cursorY) };
  }
}

function pickLane(choice: LaneChoice, index: number): Lane {
  if (choice === 'both') return index % 2 === 0 ? 'upper' : 'lower';
  return choice;
}

export { CARD_WAVES };
