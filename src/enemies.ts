// Enemy spawner (continuous stream, ramping rate), special-effect layering,
// and per-frame enemy behavior: walking, fighting troops, piling at the base,
// healer auras, boulder crushing, DoT/slow/chain bookkeeping (§8).
import { CONFIG } from "./config";
import type { Enemy, EnemyEffect, Game, Troop } from "./types";
import { chance, clamp, lerp, pick, pickN, randInt, uid } from "./util";
import { posOnLane, PATH_LENGTH } from "./path";
import { damageEnemy, enemySpeed, killEnemy } from "./combat";
import { damageTroop } from "./troops";
import { upVal } from "./upgrades";

export const SPECIAL_POOL: EnemyEffect[] = [
  "shieldSlot", "shieldTroop", "shieldTower",
  "fast", "split", "tank", "healer", "highDamage", "ranged", "boulder", "turret",
];

export const EFFECT_LABELS: Record<EnemyEffect, string> = {
  shieldSlot: "Shielded (vs slots)",
  shieldTroop: "Shielded (vs troops)",
  shieldTower: "Shielded (vs towers)",
  fast: "Fast",
  split: "Split",
  tank: "Tank",
  healer: "Healer",
  highDamage: "High-damage",
  ranged: "Ranged",
  boulder: "Boulder",
  turret: "Turret (deploys on death)",
  turretForm: "Deployed turret",
};

export const EFFECT_ICONS: Record<EnemyEffect, string> = {
  shieldSlot: "🛡🎰", shieldTroop: "🛡⚔", shieldTower: "🛡🏰",
  fast: "💨", split: "🧬", tank: "🦏", healer: "💚",
  highDamage: "💢", ranged: "🏹", boulder: "🪨",
  turret: "🗼", turretForm: "🗼",
};
export const EFFECT_DESCS: Record<EnemyEffect, string> = {
  shieldSlot: "Takes 65% less damage from slot projectiles.",
  shieldTroop: "Takes 65% less damage from troops.",
  shieldTower: "Takes 65% less damage from towers and the base.",
  fast: "Much faster but frailer; arrives in packs.",
  split: "Splits into two smaller enemies on death (twice).",
  tank: "Hugely more HP, slightly slower; towers prioritize it.",
  healer: "Periodically heals nearby enemies.",
  highDamage: "Hits troops and the base 2.5× harder.",
  ranged: "Stops at range and shoots troops (denies strike-first).",
  boulder: "Rolling mass that crushes troops and enemies alike.",
  turret: "Deploys into a stationary turret when killed.",
  turretForm: "Stationary ranged turret; must be destroyed.",
};

export function levelEnemyHp(level: number): number {
  return CONFIG.enemies.baseHp * Math.pow(CONFIG.enemies.hpGrowthPerLevel, level - 1);
}

export function spawnEnemy(g: Game, effects: EnemyEffect[], opts: { d?: number; hp?: number; splitDepth?: number; lane?: number } = {}): Enemy {
  const c = CONFIG.enemies;
  let hp = opts.hp ?? levelEnemyHp(g.level);
  let speed = c.speed;
  let dmg = c.dmg;
  let radius = c.radius;
  if (effects.includes("fast")) { hp *= c.fast.hpMult; speed *= c.fast.speedMult; }
  if (effects.includes("tank")) { hp *= c.tank.hpMult; speed *= c.tank.speedMult; }
  if (effects.includes("highDamage")) dmg *= c.highDamage.dmgMult;
  if (effects.includes("ranged")) dmg *= c.ranged.dmgMult;
  if (effects.includes("boulder")) { hp *= c.boulder.hpMult; speed = c.speed; radius = c.boulder.radius; }
  // Deployed turret: stationary (speed 0 → all walk branches advance 0) ranged form.
  // hp comes from opts.hp at the transform site, so no hp line here.
  if (effects.includes("turretForm")) { speed = 0; radius = c.radius + c.turret.radiusBonus; dmg *= c.turret.dmgMult; }
  const d = opts.d ?? 0;
  // Boulders span the full path width and stay centered rather than on a lane.
  const lane = effects.includes("boulder") ? Math.floor(c.lanes / 2) : opts.lane ?? randInt(0, c.lanes - 1);
  const pos = posOnLane(d, lane);
  const e: Enemy = {
    id: uid(), dead: false, effects, hp, maxHp: hp, radius, speed, d, lane,
    x: pos.x, y: pos.y, state: "walk", atkCd: c.atkInterval, dmg,
    slowStacks: 0, slowT: 0, dots: [], vulnStacks: 0, fastMarkT: 0, critMarkT: 0,
    chainId: 0, splitDepth: opts.splitDepth ?? (effects.includes("split") ? c.split.maxDepth : 0),
    healCd: 1, blockedBy: null, standoffWith: null,
  };
  g.enemies.push(e);
  return e;
}

export function spawnSplitChildren(g: Game, parent: Enemy): void {
  const c = CONFIG.enemies.split;
  const lanes = CONFIG.enemies.lanes;
  for (let i = 0; i < c.children; i++) {
    spawnEnemy(g, parent.effects, {
      d: Math.max(0, parent.d - 6 + i * 12),
      hp: parent.maxHp * c.childHpFrac,
      splitDepth: parent.splitDepth - 1,
      lane: (parent.lane + i) % lanes, // fan out across lanes instead of overlapping
    });
  }
}

function specialChance(g: Game): number {
  const c = CONFIG.enemies;
  const t = clamp((g.time - CONFIG.level.specialsStartSec) / (g.duration - CONFIG.level.specialsStartSec), 0, 1);
  return lerp(c.specialChanceStart, c.specialChanceEnd, t);
}

function rollEffects(g: Game): EnemyEffect[] {
  if (g.time < CONFIG.level.specialsStartSec || g.draftPool.length === 0) return [];
  if (!chance(specialChance(g))) return [];
  const p = clamp((g.time - CONFIG.level.specialsStartSec) / (g.duration - CONFIG.level.specialsStartSec), 0, 1);
  // Effect layering ramps with level progress; the final enemies of a level
  // carry ALL drafted effects simultaneously.
  if (p > 0.92) return [...g.draftPool];
  const maxK = 1 + Math.floor(Math.pow(p, CONFIG.enemies.layerRampPow) * (g.draftPool.length - 1) + 0.5);
  const k = randInt(1, Math.max(1, Math.min(maxK, g.draftPool.length)));
  return pickN(g.draftPool, k);
}

function groupSize(effects: EnemyEffect[]): number {
  const c = CONFIG.enemies;
  const shields = effects.filter((e) => e.startsWith("shield")).length;
  const has = (e: EnemyEffect) => effects.includes(e);
  if (has("boulder")) return 1;
  if (has("fast") && !has("split") && !has("tank") && shields === 0) return randInt(c.fast.groupMin, c.fast.groupMax);
  if (has("split")) return Math.max(1, c.split.group - shields - (has("tank") ? 1 : 0));
  if (has("tank")) return Math.max(1, 2 - shields - 1);
  return 1;
}

export function updateSpawner(g: Game, dt: number): void {
  if (g.spawnerStopped) return;
  if (g.time >= g.duration) {
    g.spawnerStopped = true; // round timer ended: the spawner stops (§2)
    return;
  }
  g.spawnCd -= dt;
  if (g.spawnCd > 0) return;
  const c = CONFIG.enemies;
  const interval = lerp(c.spawnIntervalStart, c.spawnIntervalEnd, g.time / g.duration);
  g.spawnCd = interval;
  const effects = rollEffects(g);
  const n = effects.length > 0 ? groupSize(effects) : 1;
  const lanes = c.lanes;
  // Actual groups (n > 1) spread across lanes at the same d; groups bigger
  // than the lane count form ranks. Solo spawns (the common case before
  // specials kick in) keep spawnEnemy's random lane pick rather than always
  // landing on lane 0 (i % lanes for i=0 is always 0).
  for (let i = 0; i < n; i++) spawnEnemy(g, effects, n > 1 ? { lane: i % lanes, d: -Math.floor(i / lanes) * 26 } : {});
}

// ---------------------------------------------------------------------------

function nearestTroopInRange(g: Game, e: Enemy, range: number): Troop | null {
  let best: Troop | null = null;
  let bestDist = range;
  const preferAggro = g.unlocked.has("troops.health.aggro");
  for (const t of g.troops) {
    if (t.hp <= 0) continue;
    const dd = Math.abs(t.d - e.d);
    if (dd <= range) {
      if (preferAggro && t.kind === "health" && (!best || best.kind !== "health")) { best = t; bestDist = dd; continue; }
      if (dd < bestDist && (!best || !(preferAggro && best.kind === "health"))) { best = t; bestDist = dd; }
    }
  }
  return best;
}

export function updateEnemies(g: Game, dt: number): void {
  const c = CONFIG.enemies;
  const baseContact = PATH_LENGTH - 8;

  for (const e of g.enemies) {
    if (e.dead) continue;

    // Timers
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowStacks = 0; }
    if (e.fastMarkT > 0) e.fastMarkT -= dt;
    if (e.critMarkT > 0) e.critMarkT -= dt;

    // DoT stacks (slot DoT symbol). "More damage per stack" adds bonus dps per
    // active stack; that bonus triggers no on-hit effects (fromDot).
    if (e.dots.length > 0) {
      let dps = 0;
      for (const s of e.dots) { s.t -= dt; dps += s.dps; }
      if (g.unlocked.has("slots.r5.dot.stack")) dps += e.dots.length * upVal(g, "slotDotStack") * e.dots.length;
      e.dots = e.dots.filter((s) => s.t > 0);
      if (dps > 0) damageEnemy(g, e, dps * dt, { source: "slot", fromDot: true });
      if (e.dead) continue;
    }

    // Healer enemy: periodic heal pulse
    if (e.effects.includes("healer")) {
      e.healCd -= dt;
      if (e.healCd <= 0) {
        e.healCd = 1;
        for (const o of g.enemies) {
          if (!o.dead && o !== e && Math.abs(o.d - e.d) < c.healer.radius && o.hp < o.maxHp) {
            o.hp = Math.min(o.maxHp, o.hp + c.healer.healPerSec);
          }
        }
      }
    }

    // Boulder: crushes everything it rolls over (troops AND other enemies)
    if (e.effects.includes("boulder")) {
      if (e.standoffWith !== null) continue; // held by a friendly boulder (projectiles.ts)
      for (const o of g.enemies) {
        if (!o.dead && o !== e && !o.effects.includes("boulder") && Math.abs(o.d - e.d) < e.radius + o.radius) {
          killEnemy(g, o, { crushed: true, noReward: true });
        }
      }
      for (const t of g.troops) {
        if (t.hp > 0 && Math.abs(t.d - e.d) < e.radius + 10) damageTroop(g, t, 9999, "enemy");
      }
      if (e.d >= baseContact) { e.state = "base"; } else { e.d += enemySpeed(g, e) * dt; }
      if (e.state === "base") g.baseHp -= c.baseDps * (e.effects.includes("highDamage") ? c.highDamage.dmgMult : 1) * dt;
      const pos = posOnLane(e.d, e.lane); e.x = pos.x; e.y = pos.y;
      continue;
    }

    // At the base: pile up and deal continuous damage until killed (§8)
    if (e.d >= baseContact) {
      e.state = "base";
      g.baseHp -= c.baseDps * (e.effects.includes("highDamage") ? c.highDamage.dmgMult : 1) * dt;
      const pos = posOnLane(PATH_LENGTH, e.lane); e.x = pos.x; e.y = pos.y;
      continue;
    }

    // Fighting a blocking troop
    const isTurretForm = e.effects.includes("turretForm");
    const isRanged = e.effects.includes("ranged") || isTurretForm;
    const rangedRange = isTurretForm ? c.turret.range : c.ranged.range;
    let blocker: Troop | null = null;
    if (e.blockedBy !== null) {
      blocker = g.troops.find((t) => t.id === e.blockedBy && t.hp > 0) ?? null;
      if (!blocker) { e.blockedBy = null; e.state = "walk"; }
    }
    if (!blocker && isRanged) {
      // Ranged enemies stop and shoot any troop in range (denies strike-first)
      blocker = nearestTroopInRange(g, e, rangedRange);
      if (blocker) e.blockedBy = blocker.id;
    }

    if (blocker) {
      const gap = Math.abs(blocker.d - e.d);
      const stopRange = isRanged ? rangedRange : CONFIG.troops.meleeRange;
      if (gap <= stopRange) {
        e.state = "fight";
        e.atkCd -= dt;
        if (e.atkCd <= 0) {
          e.atkCd = c.atkInterval;
          damageTroop(g, blocker, e.dmg, "enemy");
        }
      } else {
        e.state = "walk";
        e.d += enemySpeed(g, e) * dt;
      }
    } else {
      e.state = "walk";
      e.atkCd = Math.max(e.atkCd, c.atkInterval * 0.4);
      e.d += enemySpeed(g, e) * dt;
    }

    const pos = posOnLane(Math.max(0, e.d), e.lane);
    e.x = pos.x; e.y = pos.y;
  }

  // Chain group timers
  for (const [id, group] of g.chains) {
    group.t -= dt;
    if (group.t <= 0) {
      for (const mid of group.members) {
        const m = g.enemies.find((x) => x.id === mid);
        if (m && m.chainId === id) m.chainId = 0;
      }
      g.chains.delete(id);
    }
  }
}

/** Draft: add one enemy type to the spawn pool. Returns undrafted options. */
export function draftOptions(g: Game, count: number): EnemyEffect[] {
  const remaining = SPECIAL_POOL.filter((e) => !g.draftPool.includes(e));
  return pickN(remaining, Math.min(count, remaining.length));
}
