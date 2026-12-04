import type { Lane, Route } from './types';
import { ROUTES } from '../data/map_sector01';

function buildRoute(lane: Lane): Route {
  const points = ROUTES[lane];
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    cum.push(total);
  }
  return { points, cum, total };
}

export const ROUTE_UPPER: Route = buildRoute('upper');
export const ROUTE_LOWER: Route = buildRoute('lower');

export function routeFor(lane: Lane): Route {
  return lane === 'upper' ? ROUTE_UPPER : ROUTE_LOWER;
}

/** Position (tile units) at travelled distance `dist`, clamped to the route. */
export function positionAt(route: Route, dist: number, out: { x: number; y: number }): { x: number; y: number; angle: number } {
  const d = Math.max(0, Math.min(route.total, dist));
  let i = 1;
  while (i < route.cum.length - 1 && route.cum[i] < d) i++;
  const a = route.points[i - 1];
  const b = route.points[i];
  const segLen = Math.max(0.0001, route.cum[i] - route.cum[i - 1]);
  const t = (d - route.cum[i - 1]) / segLen;
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  return { x: out.x, y: out.y, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}
