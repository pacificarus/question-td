// Towers and the Base (§6). Towers sit on fixed slots; placing/swapping is
// free — power comes from level-point unlocks + currency activation.
import { CONFIG } from "./config";
import type { Enemy, Game, TowerInstance } from "./types";
import { NODE_MAP, has, towerRangeMult, towerRateMult, upVal } from "./upgrades";
import { TOWER_SLOTS, BASE_POS, PATH_LENGTH } from "./path";
import { newBullet, launchFriendlyBoulder } from "./projectiles";
import { damageEnemy } from "./combat";
import { uid } from "./util";

/** Full ancestor chain of node ids for a tower variant ('proj'/'aoe' = base). */
export function variantChain(variant: string): string[] {
  if (variant === "proj" || variant === "aoe") return [];
  const out: string[] = [];
  let cur: string | null = variant;
  while (cur && cur !== "towers.base") {
    out.push(cur);
    cur = NODE_MAP.get(cur)?.parent ?? null;
  }
  return out;
}

export const chainHas = (t: TowerInstance, frag: string) => variantChain(t.variant).some((id) => id.includes(frag));

/** Variants of a type the player can place right now (unlocked nodes only). */
export function placeableVariants(g: Game, type: "proj" | "aoe"): { variant: string; label: string }[] {
  if (!has(g, "towers.base")) return [];
  const out: { variant: string; label: string }[] = [];
  // The plain tower type is placeable only once its own type node is unlocked.
  if (has(g, `towers.${type}`)) out.push({ variant: type, label: type === "proj" ? "Projectile" : "AoE" });
  for (const id of g.unlocked) {
    if (id.startsWith(`towers.${type}.`)) out.push({ variant: id, label: NODE_MAP.get(id)!.name });
  }
  return out;
}

export function towerStats(g: Game, t: TowerInstance): { dmg: number; interval: number; range: number } {
  const metaDmg = 1 + (g.meta.tiers["towerDmg"] ?? 0) * CONFIG.meta.upgrades.towerDmg.per;
  if (t.type === "proj") {
    const c = CONFIG.towers.proj;
    let dmg = c.dmg * metaDmg;
    let interval = c.fireInterval;
    if (chainHas(t, "heavy")) { dmg *= upVal(g, "heavyDmg"); interval *= CONFIG.towers.heavy.intervalMult; }
    let range = c.range * towerRangeMult(g);
    if (chainHas(t, "share")) range *= 1 + upVal(g, "shareRange");
    return { dmg, interval: interval / towerRateMult(g), range };
  }
  const c = CONFIG.towers.aoe;
  return { dmg: c.dmg * metaDmg, interval: c.fireInterval / towerRateMult(g), range: c.ringRadius * towerRangeMult(g) };
}

export function slotPos(slot: number): { x: number; y: number } {
  const [x, y] = TOWER_SLOTS[slot];
  return { x, y };
}

/** Healer tower auras (used by troops for armor / crit-mark checks). */
export function healerAurasAt(g: Game): { x: number; y: number; radius: number }[] {
  const out: { x: number; y: number; radius: number }[] = [];
  for (const t of g.towers) {
    if (t && t.type === "aoe" && chainHas(t, "heal")) {
      const p = slotPos(t.slot);
      out.push({ x: p.x, y: p.y, radius: CONFIG.towers.healer.radius });
    }
  }
  return out;
}

function pickTarget(g: Game, x: number, y: number, range: number): Enemy | null {
  let best: Enemy | null = null;
  let bestScore = -Infinity;
  for (const e of g.enemies) {
    if (e.dead) continue;
    if (Math.hypot(e.x - x, e.y - y) > range + e.radius) continue;
    // Tanks draw tower shots toward themselves (§8); otherwise closest-to-base.
    const score = (e.effects.includes("tank") ? 1e6 : 0) + e.d;
    if (score > bestScore) { bestScore = score; best = e; }
  }
  return best;
}

/** Share network: best target inside ANY other Share tower's own circle. */
function pickShareTarget(g: Game, self: TowerInstance): Enemy | null {
  let best: Enemy | null = null;
  let bestScore = -Infinity;
  for (const o of g.towers) {
    if (!o || o === self || o.type !== "proj" || !chainHas(o, "share")) continue;
    const p = slotPos(o.slot);
    const r = towerStats(g, o).range;
    const cand = pickTarget(g, p.x, p.y, r);
    if (cand) {
      const score = (cand.effects.includes("tank") ? 1e6 : 0) + cand.d;
      if (score > bestScore) { bestScore = score; best = cand; }
    }
  }
  return best;
}

function fireTower(g: Game, t: TowerInstance): void {
  const p = slotPos(t.slot);
  const stats = towerStats(g, t);

  if (t.type === "proj") {
    let target = pickTarget(g, p.x, p.y, stats.range);
    if (!target && chainHas(t, "share")) target = pickShareTarget(g, t);
    if (!target) return;
    t.fireCd = stats.interval;
    const crit = chainHas(t, "crit");
    newBullet(g, p.x, p.y, target.id, {
      dmg: stats.dmg,
      source: "tower",
      speed: 380,
      critChance: crit ? upVal(g, "towerCrit") : 0,
      critMult: CONFIG.towers.crit.mult,
      bounces: crit ? Math.round(upVal(g, "towerCritBounces")) : 0,
      execute: chainHas(t, "exec"),
      addVuln: chainHas(t, "heavy.vuln"),
    });
    return;
  }

  // AoE tower: ring pulse — damages every live enemy in range around the
  // tower itself, no projectile. Holds fire (does not reset fireCd) with no
  // targets, same as the old single-target behavior.
  const hitList: Enemy[] = [];
  for (const e of g.enemies) {
    if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) <= stats.range + e.radius) hitList.push(e);
  }
  if (hitList.length === 0) return;
  t.fireCd = stats.interval;

  if (chainHas(t, "chain") && hitList.length >= 2) {
    const chainId = uid();
    g.chains.set(chainId, { t: CONFIG.towers.chain.durSec, members: hitList.map((e) => e.id) });
    for (const e of hitList) e.chainId = chainId;
  }
  const gate = { used: false };
  for (const e of hitList) {
    damageEnemy(g, e, stats.dmg, { source: "tower", aoeChainGate: gate });
  }
  g.rings.push({ x: p.x, y: p.y, maxR: stats.range, t: 0, dur: CONFIG.towers.aoe.ringVisualSec });
}

export function updateTowers(g: Game, dt: number): void {
  for (const t of g.towers) {
    if (!t) continue;
    t.fireCd -= dt;

    // Healer variant: heals troops in radius instead of attacking
    if (t.type === "aoe" && chainHas(t, "heal")) {
      const p = slotPos(t.slot);
      for (const tr of g.troops) {
        if (tr.hp > 0 && tr.hp < tr.maxHp && Math.hypot(tr.x - p.x, tr.y - p.y) <= CONFIG.towers.healer.radius) {
          tr.hp = Math.min(tr.maxHp, tr.hp + upVal(g, "healRate") * dt);
        }
      }
      continue;
    }

    // Friendly boulder launcher (Heavy 2a)
    if (t.type === "proj" && chainHas(t, "boulder")) {
      t.boulderCd -= dt;
      if (t.boulderCd <= 0) {
        t.boulderCd = upVal(g, "boulderRate");
        launchFriendlyBoulder(g);
      }
    }

    if (t.fireCd <= 0) fireTower(g, t);
  }

  // The Base: a single non-evolving projectile tower at the end of the path.
  // Inherits Range / Fire rate upgrades, has no tree, never changes type (§6).
  g.baseFireCd -= dt;
  if (g.baseFireCd <= 0) {
    const range = CONFIG.base.range * towerRangeMult(g);
    const target = pickTarget(g, BASE_POS.x, BASE_POS.y, range);
    if (target) {
      g.baseFireCd = CONFIG.base.fireInterval / towerRateMult(g);
      newBullet(g, BASE_POS.x, BASE_POS.y - 10, target.id, { dmg: CONFIG.base.dmg, source: "base", speed: 380 });
    }
  }
}
