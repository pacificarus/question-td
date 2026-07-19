// Troops (§7): walk the enemy path from the base end, physically block
// enemies, strike first vs melee. Barracks auto-spawns on correct answers;
// Health/Fast units are spend-to-spawn. Merge & sacrifice paths.
import { CONFIG } from "./config";
import type { Enemy, Game, Troop, TroopKind } from "./types";
import { chance, uid } from "./util";
import { posOnLane, PATH_LENGTH, BASE_POS } from "./path";
import { damageEnemy, killEnemy } from "./combat";
import { has, upVal, barracksCount, barracksCadence, incomeMult } from "./upgrades";
import { healerAurasAt } from "./towers";
import { newBullet } from "./projectiles";

const BARRACKS_D = PATH_LENGTH - 45; // auto-placed directly in front of the base

let spawnLane = 0; // round-robin so barracks streams fill lanes evenly

function makeTroop(g: Game, kind: TroopKind, mergeLevel = 0): Troop | null {
  if (g.troops.length >= CONFIG.troops.maxTroops) return null;
  const c = CONFIG.troops;
  const stats = kind === "health" ? c.health : kind === "fast" ? c.fast : c.basic;
  let hp = stats.hp;
  let dmg = stats.dmg * (1 + (g.meta.tiers["troopDmg"] ?? 0) * CONFIG.meta.upgrades.troopDmg.per);
  let speed = stats.speed;
  if (kind === "health" && has(g, "troops.health.aggro")) hp *= upVal(g, "aggroHp");
  if (mergeLevel > 0) {
    const mergeDmgMult = upVal(g, "mergePower");
    const mergeHpMult = 1 + (mergeDmgMult - 1) * 0.75; // HP scales in step with damage power
    dmg *= Math.pow(mergeDmgMult, mergeLevel);
    hp *= Math.pow(mergeHpMult, mergeLevel);
  }
  if (kind === "wizard") { dmg *= c.wizard.dmgMult; hp *= c.wizard.hpMult; }
  const d = BARRACKS_D;
  const lane = spawnLane;
  spawnLane = (spawnLane + 1) % CONFIG.enemies.lanes;
  const pos = posOnLane(d, lane);
  const t: Troop = {
    id: uid(), kind, hp, maxHp: hp, dmg,
    atkInterval: (stats as any).atkInterval ?? c.basic.atkInterval,
    atkCd: 0, speed, d, lane, x: pos.x, y: pos.y, mergeLevel,
    engagedWith: null, struckFirst: false,
  };
  g.troops.push(t);
  return t;
}

/**
 * Barracks: deterministic answer cadence, ticked on every correct answer
 * regardless of the payout toggle. Each owned building fires 1 troop (with a
 * chance of a x5 surge, pre-existing bonus) whenever the shared cadence
 * counter reaches 0. Wrong answers do NOT reset the counter — only the streak
 * does (the wasted cycle is already the penalty). To make wrong answers reset
 * it too, add `g.barracksCd = barracksCadence(g);` in submitAnswer's wrong branch.
 */
export function barracksAnswerTick(g: Game): void {
  const count = barracksCount(g);
  if (count === 0) return;
  g.barracksCd--;
  if (g.barracksCd > 0) return;
  g.barracksCd = barracksCadence(g);
  let total = 0;
  for (let i = 0; i < count; i++) {
    const p5 = (g.buys["troopSpawn5"] ?? 0) * CONFIG.shop.troopSpawn5.per;
    const n = chance(Math.min(p5, CONFIG.shop.troopSpawn5.cap)) ? 5 : 1;
    for (let j = 0; j < n; j++) makeTroop(g, "basic");
    total += n;
  }
  g.floats.push({ x: BASE_POS.x, y: BASE_POS.y - 24, t: 1.0, text: `+${total} troop${total > 1 ? "s" : ""}`, color: "#7dd3fc" });
}

export function spendSpawnCost(kind: "basic" | "health" | "fast"): number {
  return kind === "basic" ? CONFIG.troops.basic.cost
    : kind === "health" ? CONFIG.troops.health.cost
    : CONFIG.troops.fast.cost;
}

export function spendSpawn(g: Game, kind: "basic" | "health" | "fast"): boolean {
  // Basic is gated on the Spend-to-spawn node; Health/Fast on their own nodes.
  const gate = kind === "basic" ? "troops.spend" : `troops.${kind}`;
  if (!has(g, gate)) return false;
  const cost = spendSpawnCost(kind);
  if (g.currency < cost) return false;
  g.currency -= cost;
  const p2 = (g.buys["troopSpawn2"] ?? 0) * CONFIG.shop.troopSpawn2.per;
  const n = chance(Math.min(p2, CONFIG.shop.troopSpawn2.cap)) ? 2 : 1;
  for (let i = 0; i < n; i++) makeTroop(g, kind);
  return true;
}

/** All troop damage funnels here. source 'friendly' feeds the sacrifice path. */
export function damageTroop(g: Game, t: Troop, dmg: number, source: "enemy" | "friendly"): void {
  if (t.hp <= 0) return;
  if (source === "enemy") {
    // Healer tower armor: troops in radius take reduced damage
    if (has(g, "towers.aoe.heal.armor") && healerAurasAt(g).some((a) => Math.hypot(t.x - a.x, t.y - a.y) <= a.radius)) {
      dmg *= 1 - upVal(g, "troopArmor");
    }
  }
  t.hp -= dmg;
  if (t.hp <= 0) onTroopDeath(g, t, source);
}

export function onTroopDeath(g: Game, t: Troop, source: "enemy" | "friendly"): void {
  t.hp = 0;
  // Fast 2b: suicide bomber — explodes on death; kills Split enemies outright
  if (t.kind === "fast" && has(g, "troops.fast.bomb")) {
    const c = CONFIG.troops;
    for (const e of g.enemies) {
      if (e.dead || Math.hypot(e.x - t.x, e.y - t.y) > c.bombRadius) continue;
      if (e.effects.includes("split")) killEnemy(g, e, { noSplit: true });
      else damageEnemy(g, e, upVal(g, "bombDmg"), { source: "troop" });
    }
    g.floats.push({ x: t.x, y: t.y, t: 0.5, text: "boom", color: "#f87171" });
  }
  if (source === "friendly") onFriendlyKillBenefits(g, t);
}

/** Sacrifice path (§7): friendly-killed troops grant currency / damage pools. */
export function onFriendlyKillBenefits(g: Game, t: Troop): void {
  if (!has(g, "troops.bar.sac")) return;
  if (has(g, "troops.bar.sac.cur")) {
    const amt = Math.round(upVal(g, "sacCur") * incomeMult(g));
    g.currency += amt;
    g.floats.push({ x: t.x, y: t.y, t: 0.7, text: `+${amt}$`, color: "#fbbf24" });
  }
  if (has(g, "troops.bar.sac.pool")) {
    g.pools.push({ x: t.x, y: t.y, t: CONFIG.troops.poolDurSec, dps: upVal(g, "poolDps"), radius: CONFIG.troops.poolRadius });
  }
}

/** Merge path: troop that landed a kill merges with a nearby same-level troop. */
export function tryMerge(g: Game, killerId: number): void {
  const killer = g.troops.find((t) => t.id === killerId && t.hp > 0);
  if (!killer || (killer.kind !== "basic" && killer.kind !== "wizard")) return;
  const partner = g.troops.find(
    (t) => t.id !== killer.id && t.hp > 0 && t.mergeLevel === killer.mergeLevel &&
      (t.kind === "basic" || t.kind === "wizard") &&
      Math.hypot(t.x - killer.x, t.y - killer.y) <= CONFIG.troops.mergeRange
  );
  if (!partner) return;
  const level = killer.mergeLevel + 1;
  const at = killer.d;
  killer.hp = 0; partner.hp = 0; // consumed, not "killed" (no sac/bomb triggers)
  const kind: TroopKind = has(g, "troops.bar.merge.wizard") ? "wizard" : "basic";
  const merged = makeTroop(g, kind, level);
  if (merged) { merged.d = at; merged.lane = killer.lane; const p = posOnLane(at, merged.lane); merged.x = p.x; merged.y = p.y; }
  g.floats.push({ x: killer.x, y: killer.y - 10, t: 0.8, text: `merge L${level}`, color: "#c084fc" });

  // Merge bursts: AoE burst + detonate DoT stacks on nearby enemies
  if (has(g, "troops.bar.merge.burst")) {
    const c = CONFIG.troops;
    for (const e of g.enemies) {
      if (e.dead || Math.hypot(e.x - killer.x, e.y - killer.y) > c.burstRadius) continue;
      let dmg = upVal(g, "burstDmg") * level;
      if (e.dots.length > 0) {
        dmg += e.dots.reduce((s, dot) => s + dot.dps * dot.t, 0); // remaining DoT as instant damage
        e.dots = [];
      }
      damageEnemy(g, e, dmg, { source: "troop" });
    }
  }
}

function troopAttack(g: Game, t: Troop, e: Enemy): void {
  const inHealAura = healerAurasAt(g).some((a) => Math.hypot(t.x - a.x, t.y - a.y) <= a.radius);
  damageEnemy(g, e, t.dmg, { source: "troop", killerTroopId: t.id });
  // Healer 2a: troop attacks within the radius mark enemies for 3x crit damage
  if (!e.dead && inHealAura && has(g, "towers.aoe.heal.mark")) e.critMarkT = CONFIG.towers.healMarkDurSec;
  // Fast 2a: mark targets Vulnerable
  if (!e.dead && t.kind === "fast" && has(g, "troops.fast.vuln")) e.fastMarkT = CONFIG.troops.fastMarkDurSec;
  // Health 2a: slow AoE stun attack
  if (t.kind === "health" && has(g, "troops.health.stun")) {
    for (const o of g.enemies) {
      if (!o.dead && Math.abs(o.d - t.d) < 40) o.atkCd = Math.max(o.atkCd, upVal(g, "stunDur"));
    }
  }
}

export function updateTroops(g: Game, dt: number): void {
  const c = CONFIG.troops;
  for (const t of g.troops) {
    if (t.hp <= 0) continue;
    t.atkCd -= dt;

    // Wizards are ranged: hold position at range and shoot (they do not block)
    if (t.kind === "wizard") {
      let target: Enemy | null = null;
      let bestD = Infinity;
      for (const e of g.enemies) {
        if (e.dead) continue;
        const dd = Math.abs(e.d - t.d);
        if (dd < bestD) { bestD = dd; target = e; }
      }
      if (target && bestD <= c.wizard.range) {
        if (t.atkCd <= 0) {
          t.atkCd = t.atkInterval;
          const tier = t.mergeLevel;
          const shots = tier >= c.wizardMultiTier ? c.wizardMultiCount : 1;
          for (let i = 0; i < shots; i++) {
            const b = newBullet(g, t.x, t.y, target.id, {
              dmg: t.dmg, source: "troop", speed: c.wizard.projSpeed, delay: i * 0.08,
              aoe: tier >= c.wizardAoeTier ? c.wizardAoeRadius : 0,
              wizardSlow: tier >= c.wizardSlowTier,
              killerTroopId: t.id,
            });
            void b;
          }
        }
      } else if (target && target.d < t.d) {
        t.d = Math.max(20, t.d - t.speed * dt);
      }
      const p = posOnLane(t.d, t.lane); t.x = p.x; t.y = p.y;
      continue;
    }

    // Melee troops: find / walk to / fight their engaged enemy
    let target: Enemy | null = null;
    if (t.engagedWith !== null) {
      target = g.enemies.find((e) => e.id === t.engagedWith && !e.dead) ?? null;
      if (!target) { t.engagedWith = null; t.struckFirst = false; }
    }
    if (!target) {
      // Claim the nearest unblocked, non-boulder enemy
      let bestD = Infinity;
      for (const e of g.enemies) {
        if (e.dead || e.effects.includes("boulder") || e.state === "base") continue;
        if (e.blockedBy !== null && e.blockedBy !== t.id) continue;
        const dd = Math.abs(e.d - t.d);
        if (dd < bestD) { bestD = dd; target = e; }
      }
      if (target) {
        t.engagedWith = target.id;
        t.lane = target.lane; // slide onto the enemy's lane so the fight looks aligned
        if (!target.effects.includes("ranged")) target.blockedBy = t.id;
        // Strike-first (§7): melee enemies wait before their first hit
        if (!target.effects.includes("ranged")) {
          target.atkCd = Math.max(target.atkCd, CONFIG.enemies.atkInterval + c.strikeFirstDelay);
        }
        t.struckFirst = false;
      }
    }

    if (target) {
      const gap = Math.abs(target.d - t.d);
      if (gap <= c.meleeRange) {
        if (!t.struckFirst) { t.struckFirst = true; t.atkCd = 0; } // troops strike first
        if (t.atkCd <= 0) {
          t.atkCd = t.atkInterval;
          troopAttack(g, t, target);
        }
      } else {
        const dir = Math.sign(target.d - t.d);
        t.d = Math.max(20, Math.min(PATH_LENGTH - 10, t.d + dir * t.speed * dt));
      }
    } else if (t.d > PATH_LENGTH * 0.25) {
      t.d -= t.speed * 0.5 * dt; // drift up the path looking for work
    }

    const p = posOnLane(t.d, t.lane); t.x = p.x; t.y = p.y;
  }

  // Damage pools tick (they hurt enemies)
  for (const pool of g.pools) {
    pool.t -= dt;
    for (const e of g.enemies) {
      if (!e.dead && Math.hypot(e.x - pool.x, e.y - pool.y) <= pool.radius) {
        damageEnemy(g, e, pool.dps * dt, { source: "troop" });
      }
    }
  }
  g.pools = g.pools.filter((p) => p.t > 0);
}
