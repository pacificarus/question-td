// Meta currency & lasting upgrades (§9). Earned per attempt from kills and
// time survived; failed attempts pay proportionally.
import { CONFIG } from "./config";
import type { Game } from "./types";
import { saveMeta } from "./save";

export interface MetaUpgradeDef {
  id: string;
  name: string;
  desc: string;
}

export const META_UPGRADES: MetaUpgradeDef[] = [
  { id: "metaProfit", name: "Profit multiplier", desc: "×1.2 ALL currency income per tier (compounding). Funds deep runs." },
  { id: "towerDmg", name: "Tower damage", desc: "+10% universal tower damage per tier." },
  { id: "troopDmg", name: "Troop damage", desc: "+10% universal troop damage per tier." },
  { id: "softenTower", name: "Cheaper tower upgrades", desc: "Softens the in-game tower upgrade cost curve." },
  { id: "softenTroop", name: "Cheaper troop upgrades", desc: "Softens the in-game troop upgrade cost curve." },
  { id: "softenProfit", name: "Cheaper profit upgrades", desc: "Softens the resource generation cost curve." },
  { id: "softenSlots", name: "Cheaper slot upgrades", desc: "Softens the in-game slot upgrade cost curve." },
  { id: "draftChoice", name: "Wider draft choice", desc: "Pick incoming enemy types from a wider offer." },
  { id: "towerSlots", name: "Extra tower slots", desc: "+1 to the purchasable tower-slot cap per tier." },
];

export function metaTier(g: Game, id: string): number {
  return g.meta.tiers[id] ?? 0;
}

export function metaCost(g: Game, id: string): number | null {
  const cfg = (CONFIG.meta.upgrades as any)[id];
  const tier = metaTier(g, id);
  if (tier >= cfg.max) return null;
  return Math.round(cfg.base * Math.pow(cfg.growth, tier));
}

export function buyMeta(g: Game, id: string): boolean {
  const cost = metaCost(g, id);
  if (cost === null || g.meta.currency < cost) return false;
  g.meta.currency -= cost;
  g.meta.tiers[id] = metaTier(g, id) + 1;
  saveMeta(g.meta);
  return true;
}

/** Performance-based payout: kills and time survived (§9). */
export function attemptPayout(g: Game): number {
  const c = CONFIG.meta;
  const raw = g.kills * c.payPerKill + (g.time / 60) * c.payPerMinute;
  return Math.max(1, Math.round(raw * (1 + c.levelBonusPerLevel * (g.level - 1))));
}
