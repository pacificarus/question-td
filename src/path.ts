// The single fixed enemy path and fixed tower slot positions.
// Enemies spawn at d=0 (top) and walk to d=PATH_LENGTH (the base, bottom).
import { CONFIG } from "./config";
import type { Game } from "./types";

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

/** Unit normal to the path direction at d, via finite difference. */
export function normalAt(d: number): { x: number; y: number } {
  const a = posAt(Math.max(0, d - 2));
  const b = posAt(Math.min(PATH_LENGTH, d + 2));
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { x: 0, y: 1 };
  return { x: -dy / len, y: dx / len };
}

/**
 * Position at distance d, offset perpendicular to the path onto one of
 * CONFIG.enemies.lanes parallel invisible lanes (movement itself stays 1-D —
 * this only affects rendered/world x,y). Corners wobble slightly due to the
 * finite-difference normal; that's acceptable.
 */
export function posOnLane(d: number, lane: number): { x: number; y: number } {
  const p = posAt(d);
  const n = normalAt(d);
  const offset = (lane - (CONFIG.enemies.lanes - 1) / 2) * CONFIG.enemies.laneSpacing;
  return { x: p.x + n.x * offset, y: p.y + n.y * offset };
}

// All possible tower slot positions. Slots are bought in-run with currency (the
// "towerSlot" shop item, unlocked in index order); the meta "towerSlots" upgrade
// raises the purchasable cap. g.buys resets each level, so slots re-lock per run.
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

/** Max number of slots that can ever be purchased given the meta tier. */
export function slotCap(metaSlotTier: number): number {
  return Math.min(TOWER_SLOTS.length, CONFIG.map.baseTowerSlots + metaSlotTier);
}

/** Slots actually usable now: purchased so far, capped by the meta cap. */
export function availableSlotCount(g: Game): number {
  return Math.min(g.buys["towerSlot"] ?? 0, slotCap(g.meta.tiers["towerSlots"] ?? 0));
}
