/**
 * Sector 01 — 16x9 tactical grid (1920x1080 at 120 px tiles).
 *
 * All simulation coordinates are expressed in TILES (1 unit = 120 px).
 * Tile (tx, ty) has its centre at (tx + 0.5, ty + 0.5).
 *
 * Enemy movement is a fixed waypoint route with one tactical fork in the
 * middle of the map. No pathfinding, no path blocking in co-op.
 */
import type { Lane } from '../sim/types';

export const GRID_W = 16;
export const GRID_H = 9;
export const TILE = 120;
export const WORLD_W = GRID_W * TILE;
export const WORLD_H = GRID_H * TILE;

export interface Pt {
  x: number;
  y: number;
}

const tail: Pt[] = [
  { x: 10.5, y: 4.5 },
  { x: 15.1, y: 4.5 },
];

/** Each lane starts off-screen, shares the central approach, then forks. */
export const ROUTES: Record<Lane, Pt[]> = {
  upper: [
    { x: -1.4, y: 4.5 },
    { x: 7.5, y: 4.5 },
    { x: 7.5, y: 2.5 },
    { x: 10.5, y: 2.5 },
    { x: 10.5, y: 4.5 },
    ...tail,
  ],
  lower: [
    { x: -1.4, y: 4.5 },
    { x: 7.5, y: 4.5 },
    { x: 7.5, y: 6.5 },
    { x: 10.5, y: 6.5 },
    { x: 10.5, y: 4.5 },
    ...tail,
  ],
};

export const BASE = { tx: 15, ty: 4, x: 15.5, y: 4.5 };

/** Plateau tiles (high ground: +20% range, +15% damage with Command Elevation card). */
const HIGH_GROUND_LIST: Array<[number, number]> = [
  [1, 1], [2, 1], [3, 1], [4, 1],
  [1, 2], [2, 2], [3, 2], [4, 2],
  [1, 6], [2, 6], [3, 6], [4, 6],
  [1, 7], [2, 7], [3, 7], [4, 7],
  [11, 1], [12, 1], [13, 1], [14, 1],
  [11, 2], [12, 2], [13, 2], [14, 2],
  [11, 6], [12, 6], [13, 6], [14, 6],
  [11, 7], [12, 7], [13, 7], [14, 7],
];

export const HIGH_GROUND: Set<number> = new Set(
  HIGH_GROUND_LIST.map(([x, y]) => y * GRID_W + x),
);

export const tileKey = (tx: number, ty: number): number => ty * GRID_W + tx;

export const isHighGround = (tx: number, ty: number): boolean =>
  HIGH_GROUND.has(tileKey(tx, ty));

/** Mark every tile the route corridor passes through (corridor width ~= 1 tile). */
function buildPathTiles(): Set<number> {
  const tiles = new Set<number>();
  for (const route of Object.values(ROUTES)) {
    for (let i = 0; i < route.length - 1; i++) {
      const a = route[i];
      const b = route[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const steps = Math.max(1, Math.ceil(len / 0.08));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = a.x + (b.x - a.x) * t;
        const y = a.y + (b.y - a.y) * t;
        const tx = Math.floor(x);
        const ty = Math.floor(y);
        if (tx >= 0 && tx < GRID_W && ty >= 0 && ty < GRID_H) {
          tiles.add(tileKey(tx, ty));
        }
      }
    }
  }
  return tiles;
}

export const PATH_TILES: Set<number> = buildPathTiles();

export const isPath = (tx: number, ty: number): boolean =>
  PATH_TILES.has(tileKey(tx, ty));

export const isBaseTile = (tx: number, ty: number): boolean =>
  tx === BASE.tx && ty === BASE.ty;

export const isInside = (tx: number, ty: number): boolean =>
  tx >= 0 && tx < GRID_W && ty >= 0 && ty < GRID_H;

/** Towers can be built on any inside tile that is neither corridor nor the base. */
export const isBuildable = (tx: number, ty: number): boolean =>
  isInside(tx, ty) && !isPath(tx, ty) && !isBaseTile(tx, ty);

/** Sample every route once so renderer + sim agree on lane geometry. */
export function lanePoints(lane: Lane): Pt[] {
  return ROUTES[lane];
}

/** Decorative map seed for deterministic terrain texture variation. */
export const tileVariant = (tx: number, ty: number): number =>
  (tx * 7 + ty * 13 + ((tx * ty) % 5)) % 3;
