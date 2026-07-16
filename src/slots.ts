// Slot machine (§5): off-map weapon. Spins queue on correct "spin" cycles;
// reels stop left→right; the volley fires after the final reel stops.
// Symbols: numbers, D = DoT, $ = cash, R = ricochet, S = split-ricochet,
// N = nuke, W = wild (shop special with no branch specials).
import { CONFIG } from "./config";
import type { Enemy, Game } from "./types";
import { chance, pick, uid } from "./util";
import { has, currencyCyclePayout, upVal } from "./upgrades";
import { newBullet } from "./projectiles";
import { damageEnemy } from "./combat";

export function reelPool(g: Game): string[] {
  let pool: string[];
  if (has(g, "slots.r5")) pool = ["1", "2", "3", "4", "5"];
  else if (has(g, "slots.r15")) pool = Array.from({ length: 15 }, (_, i) => `${i + 1}`);
  else pool = CONFIG.slots.baseNumberPool.map((n) => `${n}`);

  pool = pool.map((sym) => {
    if (sym === "2" && has(g, "slots.r5.dot")) return "D";
    if (sym === "1" && has(g, "slots.r15.cash")) return "$";
    if (has(g, "slots.r15.rico")) {
      if (sym === "11" || sym === "12" || sym === "13") return "R";
      if (sym === "14") return "S";
      if (sym === "15" && has(g, "slots.r15.rico.nuke")) return "N";
    }
    if (g.slots.specialReplaced.includes(sym)) return branchSpecial(g);
    return sym;
  });
  return pool;
}

function branchSpecial(g: Game): string {
  if (has(g, "slots.r5.dot")) return "D";
  if (has(g, "slots.r15.cash")) return "$";
  if (has(g, "slots.r15.rico")) return "R";
  return "W";
}

/** Shop: +1 projectile to a random number (1–5 pool: chance it counts twice). */
export function addPlusProj(g: Game): void {
  const numbers = reelPool(g).filter((s) => /^\d+$/.test(s));
  const specials = reelPool(g).filter((s) => !/^\d+$/.test(s));
  const sym = numbers.length > 0 ? pick(numbers) : specials.length > 0 ? pick(specials) : null;
  if (!sym) return;
  const bonus = has(g, "slots.r5") && chance(CONFIG.slots.plusOneDoubleChance) ? 2 : 1;
  g.slots.plusProj[sym] = (g.slots.plusProj[sym] ?? 0) + bonus;
}

/** Shop: a special symbol replaces a random number. */
export function addSpecialSymbol(g: Game): void {
  const numbers = reelPool(g).filter((s) => /^\d+$/.test(s) && !g.slots.specialReplaced.includes(s));
  if (numbers.length === 0) return;
  g.slots.specialReplaced.push(pick(numbers));
}

export function queueSpin(g: Game): void {
  g.slots.queue++;
}

/**
 * Level-point auto-spin cadence: ticked on every correct answer, independent
 * of the payout toggle, so it stacks with currency payouts. Deterministic —
 * no chance involved.
 */
export function autoSpinTick(g: Game): void {
  if (g.autoSpinTier === 0 || !has(g, "slots.base")) return;
  g.autoSpinCd--;
  if (g.autoSpinCd > 0) return;
  queueSpin(g);
  g.floats.push({ x: 470, y: 60, t: 1.0, text: "auto-spin!", color: "#4da3ff" });
  g.autoSpinCd = CONFIG.timer.autoSpinCadences[g.autoSpinTier - 1];
}

function startSpin(g: Game): void {
  const pool = reelPool(g);
  g.slots.spinning = true;
  g.slots.spinT = 0;
  for (const reel of g.slots.reels) {
    reel.symbol = pick(pool);
    reel.stopped = false;
  }
}

function slotTarget(g: Game): Enemy | null {
  // Nearest enemy = furthest along the path (closest to the base)
  let best: Enemy | null = null;
  for (const e of g.enemies) {
    if (!e.dead && (!best || e.d > best.d)) best = e;
  }
  return best;
}

function resolveSpin(g: Game): void {
  const c = CONFIG.slots;
  const symbols = g.slots.reels.map((r) => r.symbol);
  g.slots.lastSymbols = [...symbols];

  // Jackpot: any >=2 reels with the same symbol; wilds join the best group.
  const counts: Record<string, number> = {};
  let wilds = 0;
  for (const s of symbols) s === "W" ? wilds++ : (counts[s] = (counts[s] ?? 0) + 1);
  let matchSym = "";
  let match = 0;
  for (const [s, n] of Object.entries(counts)) if (n > match) { match = n; matchSym = s; }
  match += wilds;
  if (match < 2) match = 0;
  g.slots.lastJackpot = match;

  let dmgMult = 1;
  let profitMult = 1;
  if (match >= 2) {
    const table = c.jackpotMults;
    const capped = Math.min(match, 5);
    let m = table[capped] ?? table[5] ?? 2;
    if (has(g, "slots.r5.aoe.match")) m *= upVal(g, "slotMatchAmp"); // jackpot synergy amplification
    dmgMult = m;
    if (matchSym === "$" && c.cashJackpotProfitMult) { profitMult = m; dmgMult = 1; }
    g.floats.push({ x: 470, y: 80, t: 1.2, text: `JACKPOT x${match}`, color: "#fbbf24" });
  }

  // Answer-streak damage booster
  if (has(g, "slots.r5.aoe.streak")) {
    dmgMult *= 1 + Math.min(g.streak, upVal(g, "slotStreakCap")) * c.streakPerAnswer;
  }

  const aoe = has(g, "slots.r5.aoe") ? upVal(g, "slotAoeRadius") : 0;
  const critChance = has(g, "slots.r15.rico.crit") ? upVal(g, "slotCrit") : 0;
  const cashVolley = symbols.includes("$");
  const dmg = c.projDmg * dmgMult;

  let projIndex = 0;
  const fire = (n: number, opts: { applyDot?: boolean; bounces?: number; splitOnHit?: boolean }) => {
    for (let i = 0; i < n; i++) {
      const target = slotTarget(g);
      if (!target) return;
      newBullet(g, 470, -10, target.id, {
        dmg, source: "slot", speed: c.projSpeed, aoe,
        critChance, critMult: c.critMult, cashVolley,
        applyDot: opts.applyDot, bounces: opts.bounces ?? 0, splitOnHit: opts.splitOnHit,
        delay: projIndex++ * c.volleyStaggerSec,
      });
    }
  };

  for (const sym of symbols) {
    const extra = g.slots.plusProj[sym] ?? 0;
    if (/^\d+$/.test(sym)) {
      fire(parseInt(sym, 10) + extra, {});
    } else if (sym === "D") {
      fire(1 + extra, { applyDot: true });
    } else if (sym === "$") {
      g.currency += currencyCyclePayout(g) * profitMult; // full currency-cycle payout
      fire(1 + extra, {});
    } else if (sym === "R") {
      fire(1 + extra, { bounces: Math.round(upVal(g, "ricoBounces")) });
    } else if (sym === "S") {
      fire(1 + extra, { bounces: Math.round(upVal(g, "ricoBounces")), splitOnHit: true });
    } else if (sym === "N") {
      const nukeDmg = upVal(g, "nukeDmg");
      for (const e of [...g.enemies]) {
        if (!e.dead) damageEnemy(g, e, nukeDmg * dmgMult, { source: "slot" });
      }
      g.floats.push({ x: 470, y: 120, t: 1.0, text: "NUKE", color: "#f87171" });
      fire(1 + extra, {});
    } else if (sym === "W") {
      fire(1 + extra, {});
    }
  }

  // Chance for a free respin: fire a bonus spin
  const respin = (g.buys["slotRespin"] ?? 0) * CONFIG.shop.slotRespin.per;
  if (respin > 0 && chance(Math.min(respin, CONFIG.shop.slotRespin.cap))) {
    g.slots.queue++;
    g.floats.push({ x: 470, y: 100, t: 0.8, text: "respin!", color: "#4da3ff" });
  }
}

export function updateSlots(g: Game, dt: number): void {
  const s = g.slots;
  if (!s.spinning) {
    if (s.queue > 0 && has(g, "slots.base")) {
      s.queue--;
      startSpin(g);
    }
    return;
  }
  s.spinT += dt;
  let allStopped = true;
  for (let i = 0; i < s.reels.length; i++) {
    if (!s.reels[i].stopped) {
      if (s.spinT >= (i + 1) * CONFIG.slots.reelStopIntervalSec) s.reels[i].stopped = true;
      else allStopped = false;
    }
  }
  if (allStopped) {
    s.spinning = false;
    resolveSpin(g); // the volley fires after the final reel stops (§5)
  }
}
