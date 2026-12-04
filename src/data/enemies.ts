import type { EnemyType } from '../sim/types';

export interface EnemyDef {
  type: EnemyType;
  name: string;
  hp: number;
  shield: number;
  armor: number;
  /** Tiles per second. */
  speed: number;
  reward: number;
  /** Base integrity damage when it reaches the core. */
  coreDamage: number;
  /** Visual/collision radius in tiles. */
  radius: number;
  boss: boolean;
}

export const ENEMIES: Record<EnemyType, EnemyDef> = {
  swarm: {
    type: 'swarm',
    name: 'Swarm Drone',
    hp: 35,
    shield: 0,
    armor: 0,
    speed: 1.85,
    reward: 7,
    coreDamage: 1,
    radius: 0.26,
    boss: false,
  },
  striker: {
    type: 'striker',
    name: 'Striker',
    hp: 90,
    shield: 0,
    armor: 20,
    speed: 1.15,
    reward: 12,
    coreDamage: 1,
    radius: 0.32,
    boss: false,
  },
  aegis: {
    type: 'aegis',
    name: 'Aegis Mech',
    hp: 220,
    shield: 120,
    armor: 80,
    speed: 0.7,
    reward: 28,
    coreDamage: 3,
    radius: 0.46,
    boss: false,
  },
  dreadnought: {
    type: 'dreadnought',
    name: 'Dreadnought',
    hp: 1400,
    shield: 600,
    armor: 100,
    speed: 0.48,
    reward: 150,
    coreDamage: 10,
    radius: 0.7,
    boss: true,
  },
};

export const ENEMY_ORDER: EnemyType[] = ['swarm', 'striker', 'aegis', 'dreadnought'];
