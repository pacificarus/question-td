// Projectile simulation: homing bullets, splash, chains, global ricochet
// rules (§5) including troop bounce-anchors, and the friendly boulder (§6).
import { CONFIG } from "./config";
import type { Enemy, Game, Projectile, SourceTag } from "./types";
import { uid } from "./util";
import { posAt, PATH_LENGTH } from "./path";
import { damageEnemy, applyDotStack, addVulnStack, killEnemy } from "./combat";
import { has } from "./upgrades";
import { damageTroop } from "./troops";

export interface BulletOpts {
  dmg: number;
  source: SourceTag;
  speed?: number;
  aoe?: number;
  bounces?: number;
  critChance?: number;
  critMult?: number;
  applyDot?: boolean;
  addVuln?: boolean;
  execute?: boolean;
  cashVolley?: boolean;
  splitOnHit?: boolean;
  chainType?: "none" | "partial" | "full";
  delay?: number;
  wizardSlow?: boolean;
  killerTroopId?: number | null;
}

export function newBullet(g: Game, x: number, y: number, targetId: number, o: BulletOpts): Projectile {
  const p: Projectile = {
    id: uid(), kind: "bullet", x, y,
    speed: o.speed ?? 340, dmg: o.dmg, source: o.source, targetId,
    aoe: o.aoe ?? 0, bouncesLeft: o.bounces ?? 0, bounceCount: 0,
    critChance: o.critChance ?? 0, critMult: o.critMult ?? 2,
    applyDot: o.applyDot ?? false, addVuln: o.addVuln ?? false,
    execute: o.execute ?? false, cashVolley: o.cashVolley ?? false,
    splitOnHit: o.splitOnHit ?? false, chainType: o.chainType ?? "none",
    delay: o.delay ?? 0, hitIds: [], sizeHp: 0, d: 0, dead: false,
  };
  (p as any).wizardSlow = o.wizardSlow ?? false;
  (p as any).killerTroopId = o.killerTroopId ?? null;
  g.projectiles.push(p);
  return p;
}

export function launchFriendlyBoulder(g: Game): void {
  const c = CONFIG.towers.boulder;
  const start = posAt(PATH_LENGTH - 20);
  const p: Projectile = {
    id: uid(), kind: "fboulder", x: start.x, y: start.y,
    speed: c.speed, dmg: c.dmg, source: "tower", targetId: null,
    aoe: 0, bouncesLeft: 0, bounceCount: 0, critChance: 0, critMult: 2,
    applyDot: false, addVuln: false, execute: false, cashVolley: false,
    splitOnHit: false, chainType: "none", delay: 0, hitIds: [],
    sizeHp: c.size, d: PATH_LENGTH - 20, dead: false,
  };
  g.projectiles.push(p);
}

function findEnemy(g: Game, id: number | null): Enemy | null {
  if (id === null) return null;
  return g.enemies.find((e) => e.id === id && !e.dead) ?? null;
}

function nearestEnemy(g: Game, x: number, y: number, range: number, exclude: number[]): Enemy | null {
  let best: Enemy | null = null;
  let bd = range;
  for (const e of g.enemies) {
    if (e.dead || exclude.includes(e.id)) continue;
    const dd = Math.hypot(e.x - x, e.y - y);
    if (dd <= bd) { bd = dd; best = e; }
  }
  return best;
}

/** Ricochet rules (§5, global): bounce range is small, damage grows per
 * successive bounce, and with the sacrifice path troops act as free bounce
 * anchors — the projectile paths to them first, but the bounce kills them. */
function ricochet(g: Game, p: Projectile, from: Enemy): boolean {
  const c = CONFIG.slots;
  if (p.bouncesLeft <= 0) return false;

  // Friendly troops as bounce anchors: free bounce (doesn't consume a count),
  // extends effective range, kills the troop.
  if (has(g, "troops.bar.sac")) {
    let anchor = null as null | { x: number; y: number; troop: any };
    let bd = c.ricoRange;
    for (const t of g.troops) {
      if (t.hp <= 0) continue;
      const dd = Math.hypot(t.x - from.x, t.y - from.y);
      if (dd <= bd) { bd = dd; anchor = { x: t.x, y: t.y, troop: t }; }
    }
    if (anchor) {
      damageTroop(g, anchor.troop, 99999, "friendly"); // the bounce kills the troop
      const next = nearestEnemy(g, anchor.x, anchor.y, c.ricoRange, p.hitIds);
      if (next) {
        p.x = anchor.x; p.y = anchor.y;
        p.bounceCount++;
        p.dmg *= 1 + c.ricoDmgGrowth;
        p.targetId = next.id;
        return true;
      }
      return false;
    }
  }

  const next = nearestEnemy(g, from.x, from.y, c.ricoRange, p.hitIds);
  if (!next) return false;
  p.bouncesLeft--;
  p.bounceCount++;
  p.dmg *= 1 + c.ricoDmgGrowth;
  p.targetId = next.id;
  return true;
}

function impact(g: Game, p: Projectile, e: Enemy): void {
  p.hitIds.push(e.id);
  const killerTroopId = (p as any).killerTroopId ?? null;

  if (p.aoe > 0) {
    // Splash: damage everything in radius; AoE triggers a chain only once.
    const gate = { used: false };
    const hitList: Enemy[] = [];
    for (const o of g.enemies) {
      if (!o.dead && Math.hypot(o.x - e.x, o.y - e.y) <= p.aoe + o.radius) hitList.push(o);
    }
    // Chain-on-splash: enemies blasted together become chained (§6). The AoE
    // tower now pulses (and chains) at fire time in towers.ts — this path is
    // only reachable via wizard AoE shots, which always pass chainType "none",
    // so it's effectively dormant. Left in place as the chain-creation pattern.
    if (p.chainType !== "none" && hitList.length >= 2) {
      const chainId = uid();
      g.chains.set(chainId, { t: CONFIG.towers.chain.durSec, members: hitList.map((o) => o.id) });
      for (const o of hitList) o.chainId = chainId;
    }
    for (const o of hitList) {
      damageEnemy(g, o, p.dmg, {
        source: p.source, critChance: p.critChance, critMult: p.critMult,
        execute: p.execute, cashVolley: p.cashVolley, killerTroopId,
        aoeChainGate: gate,
      });
    }
  } else {
    damageEnemy(g, e, p.dmg, {
      source: p.source, critChance: p.critChance, critMult: p.critMult,
      execute: p.execute, cashVolley: p.cashVolley, killerTroopId,
    });
  }

  if (p.applyDot) applyDotStack(g, e);
  if (p.addVuln && !e.dead) addVulnStack(e);
  if ((p as any).wizardSlow && !e.dead) { e.slowStacks++; e.slowT = CONFIG.troops.wizardSlowDur; }

  // Symbol 14: split and ricochet
  if (p.splitOnHit) {
    for (let i = 0; i < CONFIG.slots.ricoSplitCount; i++) {
      const t2 = nearestEnemy(g, e.x, e.y, CONFIG.slots.ricoRange, [e.id]);
      if (t2) {
        newBullet(g, e.x, e.y, t2.id, {
          dmg: p.dmg, source: p.source, speed: p.speed,
          bounces: Math.max(0, p.bouncesLeft - 1),
          critChance: p.critChance, critMult: p.critMult, cashVolley: p.cashVolley,
        });
      }
    }
    p.dead = true;
    return;
  }

  if (!ricochet(g, p, e)) p.dead = true;
}

export function updateProjectiles(g: Game, dt: number): void {
  for (const p of g.projectiles) {
    if (p.dead) continue;
    if (p.delay > 0) { p.delay -= dt; continue; }

    // ---- Friendly boulder: rolls up the path with infinite pierce ----
    if (p.kind === "fboulder") {
      const c = CONFIG.towers.boulder;
      const sizeFrac = p.sizeHp / c.size;

      // Standoff: grind against an enemy boulder while both shrink (§6)
      const foe = g.enemies.find(
        (e) => !e.dead && e.effects.includes("boulder") && Math.abs(e.d - p.d) < e.radius + 14
      );
      if (foe) {
        foe.standoffWith = p.id;
        damageEnemy(g, foe, c.grindRate * dt * Math.max(0.5, sizeFrac), { source: "tower" });
        p.sizeHp -= c.grindRate * dt;
        if (foe.dead) foe.standoffWith = null;
        if (p.sizeHp <= 0) {
          p.dead = true;
          if (!foe.dead) foe.standoffWith = null;
        }
        continue;
      }

      p.d -= p.speed * dt;
      if (p.d <= 0) { p.dead = true; continue; }
      const pos = posAt(p.d); p.x = pos.x; p.y = pos.y;

      // Crush friendly troops it rolls over — feeds the sacrifice path and
      // grows the boulder (§6/§7)
      for (const t of g.troops) {
        if (t.hp > 0 && Math.abs(t.d - p.d) < 16) {
          damageTroop(g, t, 99999, "friendly");
          if (has(g, "troops.bar.sac")) p.sizeHp += c.growPerTroop;
        }
      }
      // Pierce through enemies, damaging each once (damage scales with size)
      for (const e of g.enemies) {
        if (!e.dead && !p.hitIds.includes(e.id) && Math.abs(e.d - p.d) < e.radius + 12) {
          p.hitIds.push(e.id);
          damageEnemy(g, e, c.dmg * Math.max(0.5, sizeFrac), { source: "tower" });
        }
      }
      continue;
    }

    // ---- Homing bullet ----
    let target = findEnemy(g, p.targetId);
    if (!target) {
      target = nearestEnemy(g, p.x, p.y, 240, p.hitIds);
      if (!target) { p.dead = true; continue; }
      p.targetId = target.id;
    }
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const dd = Math.hypot(dx, dy);
    const step = p.speed * dt;
    if (dd <= step + target.radius) {
      impact(g, p, target);
    } else {
      p.x += (dx / dd) * step;
      p.y += (dy / dd) * step;
    }
  }
  g.projectiles = g.projectiles.filter((p) => !p.dead);
}
