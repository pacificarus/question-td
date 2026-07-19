// Central damage pipeline. All damage to enemies flows through damageEnemy so
// cross-system rules (§11) — shared vulnerability stacks, shields, chains,
// crit marks, cash-kill income — apply uniformly.
import { CONFIG } from "./config";
import type { Enemy, Game, SourceTag } from "./types";
import { has, upVal, incomeMult } from "./upgrades";
import { chance } from "./util";
import { spawnSplitChildren, spawnEnemy } from "./enemies";
import { tryMerge } from "./troops";

export interface DmgOpts {
  source: SourceTag;
  critChance?: number;
  critMult?: number;
  fromChain?: boolean;
  fromDot?: boolean; // DoT bonus damage triggers no on-hit effects
  killerTroopId?: number | null;
  cashVolley?: boolean;
  execute?: boolean;
  aoeChainGate?: { used: boolean } | null; // "AoE sources trigger the chain only once"
}

function shieldFor(source: SourceTag): string {
  if (source === "slot") return "shieldSlot";
  if (source === "troop") return "shieldTroop";
  return "shieldTower"; // base counts as a tower for shields
}

export function damageEnemy(g: Game, e: Enemy, amount: number, opts: DmgOpts): number {
  if (e.dead || amount <= 0) return 0;
  let dmg = amount;

  // Shielded (per damage source)
  if (e.effects.includes(shieldFor(opts.source) as any)) dmg *= 1 - CONFIG.enemies.shieldResist;

  // Consecutive-shot vulnerability stacks (shared pool, §11)
  if (e.vulnStacks > 0) dmg *= 1 + Math.min(e.vulnStacks, CONFIG.towers.vulnMaxStacks) * upVal(g, "vulnStack");

  // Fast-troop Vulnerable mark: extra damage taken, 100% crit rate
  const fastMarked = e.fastMarkT > 0;
  if (fastMarked) dmg *= 1 + upVal(g, "fastVuln");

  // Crits
  const cc = opts.critChance ?? 0;
  if (!opts.fromDot && (cc > 0 || fastMarked)) {
    const crit = fastMarked ? cc > 0 || opts.source === "troop" : chance(cc);
    if (crit) {
      let mult = opts.critMult ?? 2;
      if (e.critMarkT > 0) mult *= upVal(g, "markMult"); // healer-tower mark: amplified crit damage
      dmg *= mult;
      g.floats.push({ x: e.x, y: e.y - 12, t: 0.6, text: "crit", color: "#fbbf24" });
    }
  }

  e.hp -= dmg;

  // Chain sharing
  if (!opts.fromChain && e.chainId !== 0) {
    const full = has(g, "towers.aoe.chain.full");
    const gate = opts.aoeChainGate;
    const allowed = !gate || full || !gate.used;
    if (allowed) {
      if (gate) gate.used = true;
      const frac = full ? CONFIG.towers.chainFullShareFrac : upVal(g, "chainShare");
      const group = g.chains.get(e.chainId);
      if (group) {
        for (const otherId of group.members) {
          if (otherId === e.id) continue;
          const other = g.enemies.find((x) => x.id === otherId && !x.dead);
          if (other) damageEnemy(g, other, dmg * frac, { source: opts.source, fromChain: true });
        }
      }
    }
  }

  // Execute: kill at low HP
  if (!e.dead && e.hp > 0 && opts.execute && e.hp <= e.maxHp * upVal(g, "execThreshold")) {
    g.floats.push({ x: e.x, y: e.y - 12, t: 0.6, text: "execute", color: "#f87171" });
    e.hp = 0;
  }

  if (e.hp <= 0 && !e.dead) {
    killEnemy(g, e, { killerTroopId: opts.killerTroopId, cashVolley: opts.cashVolley });
  }
  return dmg;
}

export interface KillOpts {
  crushed?: boolean; // enemy-boulder crush / friendly overwhelm: no split children
  noSplit?: boolean; // suicide bomber kills Split outright
  killerTroopId?: number | null;
  cashVolley?: boolean;
  noReward?: boolean; // crushed by the enemy boulder: no kill credit
}

export function killEnemy(g: Game, e: Enemy, opts: KillOpts = {}): void {
  if (e.dead) return;
  e.dead = true;
  e.hp = 0;
  if (!opts.noReward) g.kills++;

  // Split: spawn children on death (unless suppressed)
  if (e.effects.includes("split") && !opts.crushed && !opts.noSplit && e.splitDepth > 0) {
    spawnSplitChildren(g, e);
  }

  // Turret: the walker deploys as a stationary ranged form where it died.
  // Suppressed for crush kills (same rule as split children). The deployed form
  // gets ONLY turretForm — drafted extras (shields etc.) die with the walker.
  if (e.effects.includes("turret") && !opts.crushed) {
    spawnEnemy(g, ["turretForm"], { d: e.d, lane: e.lane, hp: e.maxHp * CONFIG.enemies.turret.formHpMult });
    g.floats.push({ x: e.x, y: e.y - 10, t: 0.9, text: "deployed!", color: "#f59e0b" });
  }

  // Money-icon kill income
  if (opts.cashVolley && has(g, "slots.r15.cash.kill")) {
    const income = Math.round(upVal(g, "cashKill") * incomeMult(g));
    g.currency += income;
    g.floats.push({ x: e.x, y: e.y, t: 0.7, text: `+${income}$`, color: "#fbbf24" });
  }

  // Chain-death stacking slow
  if (e.chainId !== 0 && has(g, "towers.aoe.chain.slow")) {
    const group = g.chains.get(e.chainId);
    if (group) {
      for (const otherId of group.members) {
        const other = g.enemies.find((x) => x.id === otherId && !x.dead);
        if (other) {
          other.slowStacks++;
          other.slowT = CONFIG.towers.chainSlowDurSec;
        }
      }
    }
  }

  // Merge path: the killing troop merges with a nearby same-level troop
  if (opts.killerTroopId != null && has(g, "troops.bar.merge")) {
    tryMerge(g, opts.killerTroopId);
  }
}

export function applyDotStack(g: Game, e: Enemy): void {
  if (e.dead) return;
  const dur = has(g, "slots.r5.dot.longer") ? upVal(g, "slotDotDur") : CONFIG.slots.dotDurSec;
  e.dots.push({ dps: upVal(g, "slotDotDps"), t: dur });
}

export function addVulnStack(e: Enemy): void {
  e.vulnStacks = Math.min(e.vulnStacks + 1, CONFIG.towers.vulnMaxStacks);
}

export function enemySpeed(g: Game, e: Enemy): number {
  const slow = Math.min(e.slowStacks * upVal(g, "chainSlow"), CONFIG.towers.chainSlowCap);
  return e.speed * (1 - (e.slowT > 0 ? slow : 0));
}
