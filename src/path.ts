// The single fixed enemy path and fixed tower slot positions.
// Enemies spawn at d=0 (top) and walk to d=PATH_LENGTH (the base, bottom).
import { CONFIG } from "./config";

// Snaking polyline from the top-left down to the base at the bottom center.
export const WAYPOINTS: [number, number][] = [
  [60, -20],
  [60, 110],
  [860, 110],
  [860, 250],
  [90, 250],
  [90, 400],
  [860, 400],
  [860, 520],
  [470, 520],
  [470, 585],
];

const segLens: number[] = [];
let total = 0;
for (let i = 0; i < WAYPOINTS.length - 1; i++) {
  const [x1, y1] = WAYPOINTS[i];
  const [x2, y2] = WAYPOINTS[i + 1];
  const l = Math.hypot(x2 - x1, y2 - y1);
  segLens.push(l);
  total += l;
}
export const PATH_LENGTH = total;

// Position at distance d along the path.
export function posAt(d: number): { x: number; y: number } {
  let rem = Math.max(0, Math.min(d, PATH_LENGTH));
  for (let i = 0; i < segLens.length; i++) {
    if (rem <= segLens[i]) {
      const [x1, y1] = WAYPOINTS[i];
      const [x2, y2] = WAYPOINTS[i + 1];
      const t = segLens[i] === 0 ? 0 : rem / segLens[i];
      return { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t };
    }
    rem -= segLens[i];
  }
  const [x, y] = WAYPOINTS[WAYPOINTS.length - 1];
  return { x, y };
}

export const BASE_POS = posAt(PATH_LENGTH);

// All possible tower slot positions; the first CONFIG.map.baseTowerSlots are
// available by default, the rest unlock via the meta "towerSlots" upgrade.
export const TOWER_SLOTS: [number, number][] = [
  [250, 180],
  [600, 180],
  [250, 325],
  [600, 325],
  [430, 180],
  [430, 325],
  [250, 465],
  [600, 465],
];

export function availableSlotCount(metaSlotTier: number): number {
  return Math.min(TOWER_SLOTS.length, CONFIG.map.baseTowerSlots + metaSlotTier);
}
