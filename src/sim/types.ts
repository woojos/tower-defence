import type { Pt } from '../data/map_sector01';

export type TowerType = 'autocannon' | 'railgun' | 'mortar' | 'emp';
export type EnemyType = 'swarm' | 'striker' | 'aegis' | 'dreadnought';
export type Lane = 'upper' | 'lower';
export type Priority = 'first' | 'strongest' | 'closest' | 'last';
export type GamePhase = 'menu' | 'planning' | 'combat' | 'card' | 'victory' | 'defeat';
export type GameMode = 'solo' | 'coop';
export type EconomyMode = 'split' | 'shared';
export type AbilityId = 'orbital' | 'overclock';
export type CardId =
  | 'ricochet'
  | 'highVoltage'
  | 'thermobaric'
  | 'overpenetration'
  | 'elevation'
  | 'salvage'
  | 'capacitor'
  | 'synergyGrid';

export interface Route {
  points: Pt[];
  cum: number[];
  total: number;
}

export interface PlayerState {
  id: 1 | 2;
  scrap: number;
  cursorX: number;
  cursorY: number;
  /** 0..100 tactical ability charge. */
  energy: number;
  ability: AbilityId;
  kills: number;
  damage: number;
  towersBuilt: number;
}

export interface Tower {
  id: number;
  type: TowerType;
  tier: number;
  owner: 1 | 2;
  tx: number;
  ty: number;
  x: number;
  y: number;
  cooldown: number;
  angle: number;
  recoil: number;
  priority: Priority;
  damageDealt: number;
  kills: number;
  builtWave: number;
  /** Total scrap invested (for 100%/75% sell refund). */
  invested: number;
}

export interface Enemy {
  id: number;
  type: EnemyType;
  wave: number;
  lane: Lane;
  dist: number;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  armor: number;
  baseSpeed: number;
  slowUntil: number;
  slowAmount: number;
  overloadedUntil: number;
  shatteredUntil: number;
  hitFlashUntil: number;
  reward: number;
  coreDamage: number;
  boss: boolean;
  kbVx: number;
  kbVy: number;
  alive: boolean;
}

export interface Projectile {
  id: number;
  alive: boolean;
  type: TowerType;
  owner: 1 | 2;
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  targetId: number;
  speed: number;
  damage: number;
  /** Mortar flight timer / visual arc height. */
  t: number;
  flightTime: number;
  aoe: number;
  towerId: number;
}

export interface BuffZone {
  id: number;
  kind: 'overclock';
  x: number;
  y: number;
  radius: number;
  until: number;
}

export interface OrbitalStrike {
  id: number;
  x: number;
  y: number;
  fireAt: number;
  owner: 1 | 2;
}

export type SimEvent =
  | { t: 'shot'; tower: TowerType; tier: number; x: number; y: number; angle: number; tx: number; ty: number; owner: 1 | 2 }
  | { t: 'beam'; x: number; y: number; angle: number; length: number; tier: number; owner: 1 | 2 }
  | { t: 'pulse'; x: number; y: number; radius: number; tier: number; owner: 1 | 2 }
  | { t: 'impact'; x: number; y: number; radius: number; kind: 'mortar' | 'orbital'; owner: 1 | 2 }
  | { t: 'hit'; x: number; y: number; kind: 'bullet' | 'rail' | 'mortar' | 'emp'; amount: number }
  | { t: 'kill'; x: number; y: number; enemy: EnemyType; owner: 1 | 2 }
  | { t: 'shieldBreak'; x: number; y: number }
  | { t: 'build'; x: number; y: number; tower: TowerType; owner: 1 | 2 }
  | { t: 'upgrade'; x: number; y: number; tower: TowerType; tier: number; owner: 1 | 2 }
  | { t: 'sell'; x: number; y: number; tower: TowerType; owner: 1 | 2 }
  | { t: 'waveStart'; wave: number }
  | { t: 'waveClear'; wave: number }
  | { t: 'earlyCall'; wave: number }
  | { t: 'ability'; ability: AbilityId; x: number; y: number; owner: 1 | 2 }
  | { t: 'cardPick'; card: CardId; owner: 1 | 2 }
  | { t: 'baseHit'; damage: number }
  | { t: 'gameOver'; victory: boolean }
  | { t: 'denied'; x: number; y: number; reason: string };

export interface RunStats {
  damageByTower: Record<TowerType, number>;
  playerDamage: Record<1 | 2, number>;
  playerKills: Record<1 | 2, number>;
  towersBuilt: number;
  wavesCleared: number;
  startedAt: number;
  duration: number;
}
