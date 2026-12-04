import type { TowerType } from '../sim/types';

export interface TowerTier {
  cost: number;
  damage: number;
  fireRate: number;
  /** Railgun: how many enemies one beam can pierce. */
  pierce?: number;
  /** Mortar splash radius in tiles. */
  aoe?: number;
  /** EMP slow percentage (0.35 = -35% speed). */
  slow?: number;
  slowDuration?: number;
}

export interface TowerDef {
  type: TowerType;
  name: string;
  short: string;
  role: string;
  color: number;
  /** Range in tiles. Shared by all tiers, scaled by high ground / cards. */
  range: number;
  projectileSpeed: number;
  tiers: [TowerTier, TowerTier, TowerTier];
}

export const TOWERS: Record<TowerType, TowerDef> = {
  autocannon: {
    type: 'autocannon',
    name: 'Autocannon',
    short: 'AC',
    role: 'Szybki DPS na roje i lekkie cele. Świetny pod buffy szybkostrzelności.',
    color: 0xffb020,
    range: 2.6,
    projectileSpeed: 26,
    tiers: [
      { cost: 60, damage: 10, fireRate: 4.0 },
      { cost: 80, damage: 16, fireRate: 4.5 },
      { cost: 130, damage: 24, fireRate: 5.0 },
    ],
  },
  railgun: {
    type: 'railgun',
    name: 'Railgun',
    short: 'RG',
    role: 'Ignoruje pancerz, przebija 2 wrogów w linii (T3: 3). Niszczyciel Bossów.',
    color: 0x93c5fd,
    range: 4.5,
    projectileSpeed: 0,
    tiers: [
      { cost: 110, damage: 85, fireRate: 0.45, pierce: 2 },
      { cost: 140, damage: 130, fireRate: 0.5, pierce: 2 },
      { cost: 210, damage: 190, fireRate: 0.55, pierce: 3 },
    ],
  },
  mortar: {
    type: 'mortar',
    name: 'Mortar',
    short: 'MT',
    role: 'Obrażenia obszarowe. Kruszy pancerz (Shattered -50% na 4 s).',
    color: 0xfbbf24,
    range: 3.8,
    projectileSpeed: 9,
    tiers: [
      { cost: 95, damage: 45, fireRate: 0.65, aoe: 1.1 },
      { cost: 120, damage: 70, fireRate: 0.7, aoe: 1.2 },
      { cost: 180, damage: 105, fireRate: 0.75, aoe: 1.35 },
    ],
  },
  emp: {
    type: 'emp',
    name: 'EMP Pylon',
    short: 'EMP',
    role: 'Zdejmuje tarcze (3x dmg), spowalnia i nakłada Overloaded (+30% dmg).',
    color: 0xa855f7,
    range: 2.3,
    projectileSpeed: 0,
    tiers: [
      { cost: 85, damage: 12, fireRate: 0.8, slow: 0.35, slowDuration: 2.5 },
      { cost: 100, damage: 20, fireRate: 0.9, slow: 0.42, slowDuration: 2.8 },
      { cost: 150, damage: 30, fireRate: 1.0, slow: 0.5, slowDuration: 3.2 },
    ],
  },
};

export const TOWER_ORDER: TowerType[] = ['autocannon', 'railgun', 'mortar', 'emp'];

export const MAX_TIER = 3;

export function towerTierStats(type: TowerType, tier: number): TowerTier {
  return TOWERS[type].tiers[Math.min(MAX_TIER, Math.max(1, tier)) - 1];
}

/** Cost of the next tier upgrade (T1->T2 or T2->T3). */
export function upgradeCost(type: TowerType, currentTier: number): number {
  if (currentTier >= MAX_TIER) return 0;
  return TOWERS[type].tiers[currentTier].cost;
}
