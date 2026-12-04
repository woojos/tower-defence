import type { EnemyType, Lane } from '../sim/types';

export type LaneChoice = Lane | 'both';

export interface SpawnGroup {
  enemy: EnemyType;
  count: number;
  lane: LaneChoice;
  /** Seconds between two spawns in this group. */
  interval: number;
  /** Seconds after wave start before the group begins spawning. */
  delay: number;
  /** Optional absolute overrides (used by bosses). */
  hp?: number;
  shield?: number;
}

export interface WaveDef {
  groups: SpawnGroup[];
  /** HP multiplier applied to groups without explicit hp. */
  hpMul: number;
  /** Flat scrap granted when the wave is cleared. */
  reward: number;
  hint: string;
}

export const TOTAL_WAVES = 10;

export const WAVES: WaveDef[] = [
  {
    hpMul: 1.0,
    reward: 30,
    hint: 'Rozgrzewka — roje wchodzą górną nitką.',
    groups: [
      { enemy: 'swarm', count: 8, lane: 'upper', interval: 0.8, delay: 0 },
      { enemy: 'striker', count: 2, lane: 'upper', interval: 2.2, delay: 6 },
    ],
  },
  {
    hpMul: 1.06,
    reward: 38,
    hint: 'Piechota testuje obie nitki. Postaw drugą wieżę.',
    groups: [
      { enemy: 'swarm', count: 12, lane: 'both', interval: 0.65, delay: 0 },
      { enemy: 'striker', count: 4, lane: 'both', interval: 1.8, delay: 4 },
    ],
  },
  {
    hpMul: 1.12,
    reward: 46,
    hint: 'Rozwidlenie aktywne — fale idą górą i dołem.',
    groups: [
      { enemy: 'swarm', count: 14, lane: 'both', interval: 0.55, delay: 0 },
      { enemy: 'striker', count: 6, lane: 'both', interval: 1.5, delay: 3 },
    ],
  },
  {
    hpMul: 1.18,
    reward: 54,
    hint: 'Aegis Mechy: EMP zdejmie tarczę, Mortar skruszy pancerz.',
    groups: [
      { enemy: 'aegis', count: 2, lane: 'both', interval: 3.2, delay: 0 },
      { enemy: 'swarm', count: 14, lane: 'both', interval: 0.45, delay: 2 },
      { enemy: 'striker', count: 5, lane: 'both', interval: 1.8, delay: 8 },
    ],
  },
  {
    hpMul: 1.24,
    reward: 80,
    hint: 'MINI-BOSS: Dreadnought. EMP + Mortar + Railgun.',
    groups: [
      { enemy: 'dreadnought', count: 1, lane: 'upper', interval: 1, delay: 0, hp: 1400, shield: 600 },
      { enemy: 'swarm', count: 18, lane: 'both', interval: 0.45, delay: 3 },
      { enemy: 'aegis', count: 1, lane: 'lower', interval: 1, delay: 8 },
    ],
  },
  {
    hpMul: 1.3,
    reward: 68,
    hint: 'Mieszane natarcie na obie nitki.',
    groups: [
      { enemy: 'aegis', count: 3, lane: 'both', interval: 4, delay: 0 },
      { enemy: 'striker', count: 10, lane: 'both', interval: 1.1, delay: 2 },
      { enemy: 'swarm', count: 18, lane: 'both', interval: 0.5, delay: 6 },
    ],
  },
  {
    hpMul: 1.36,
    reward: 76,
    hint: 'Gęstość rośnie — sprzedaj i przebuduj build.',
    groups: [
      { enemy: 'aegis', count: 4, lane: 'both', interval: 3.5, delay: 0 },
      { enemy: 'swarm', count: 24, lane: 'both', interval: 0.4, delay: 1 },
      { enemy: 'striker', count: 8, lane: 'both', interval: 1.3, delay: 5 },
    ],
  },
  {
    hpMul: 1.42,
    reward: 86,
    hint: 'Synergie na maksa — Overloaded + Shattered.',
    groups: [
      { enemy: 'aegis', count: 5, lane: 'both', interval: 3.0, delay: 0 },
      { enemy: 'striker', count: 12, lane: 'both', interval: 0.9, delay: 2 },
      { enemy: 'swarm', count: 26, lane: 'both', interval: 0.35, delay: 3 },
    ],
  },
  {
    hpMul: 1.5,
    reward: 96,
    hint: 'Test ciśnienia — Aegis wall + szybkie roje.',
    groups: [
      { enemy: 'aegis', count: 7, lane: 'both', interval: 2.4, delay: 0 },
      { enemy: 'swarm', count: 34, lane: 'both', interval: 0.3, delay: 1 },
      { enemy: 'striker', count: 12, lane: 'both', interval: 0.9, delay: 7 },
    ],
  },
  {
    hpMul: 1.6,
    reward: 120,
    hint: 'FINAŁ: dwa Dreadnoughthy i podwójna fala szturmowa.',
    groups: [
      { enemy: 'dreadnought', count: 1, lane: 'upper', interval: 1, delay: 0, hp: 3200, shield: 1400 },
      { enemy: 'dreadnought', count: 1, lane: 'lower', interval: 1, delay: 2, hp: 3200, shield: 1400 },
      { enemy: 'swarm', count: 44, lane: 'both', interval: 0.26, delay: 0 },
      { enemy: 'striker', count: 12, lane: 'both', interval: 0.9, delay: 4 },
      { enemy: 'aegis', count: 6, lane: 'both', interval: 2.6, delay: 6 },
    ],
  },
];

export function enemyCount(wave: number): number {
  const def = WAVES[wave - 1];
  if (!def) return 0;
  return def.groups.reduce((n, g) => n + g.count, 0);
}
