// Game orchestrator: per-level lifecycle (§2), drafts (§8), the frame update,
// and win/lose handling. Beating a level and dying both fully reset the run
// economy — only level progress, meta currency, and meta upgrades persist.
import { CONFIG } from "./config";
import type { EnemyEffect, Game } from "./types";
import { loadMeta, saveMeta } from "./save";
import { TOWER_SLOTS } from "./path";
import { newQuestion, updateQuestion } from "./question";
import { updateSlots } from "./slots";
import { updateSpawner, updateEnemies, draftOptions, EFFECT_LABELS } from "./enemies";
import { updateTroops } from "./troops";
import { updateTowers } from "./towers";
import { updateProjectiles } from "./projectiles";
import { attemptPayout } from "./meta";

export function createGame(): Game {
  const g: Game = {
    phase: "meta",
    paused: false,
    level: 1,
    time: 0,
    duration: 0,
    spawnerStopped: false,
    baseHp: CONFIG.base.hp,
    baseMaxHp: CONFIG.base.hp,
    baseFireCd: 0,
    currency: 0,
    points: 0,
    kills: 0,
    toggle: "currency",
    streak: 0,
    question: { a: 2, b: 2, elapsed: 0, window: 10, answered: false, wrongFlash: 0, reveal: "", speedFrac: 0 },
    timerTier: 0,
    barracksCd: CONFIG.troops.barracks.cadenceStart,
    autoSpinTier: 0,
    autoSpinCd: CONFIG.timer.autoSpinCadences[0],
    slots: { spinning: false, reels: [{ symbol: "?", stopped: true }], spinT: 0, lastSymbols: [], lastJackpot: 0, queue: 0, plusProj: {} },
    unlocked: new Set(),
    buys: {},
    draftPool: [],
    draftsDone: 0,
    draftOffer: null,
    spawnCd: 1,
    enemies: [],
    troops: [],
    projectiles: [],
    pools: [],
    towers: new Array(TOWER_SLOTS.length).fill(null),
    chains: new Map(),
    floats: [],
    rings: [],
    meta: loadMeta(),
    lastOutcome: "",
    trickleAcc: 0,
  };
  g.level = g.meta.level;
  return g;
}

/** Full in-run reset (§2): every level/life starts the economy from scratch. */
export function startLevel(g: Game): void {
  g.phase = "combat";
  g.paused = true; // the skill tree opens (paused) at the start of every life
  g.level = g.meta.level;
  g.time = 0;
  g.duration = CONFIG.level.durationPerLevelSec * (g.level + 1);
  g.spawnerStopped = false;
  g.baseHp = CONFIG.base.hp;
  g.baseMaxHp = CONFIG.base.hp;
  g.baseFireCd = 0;
  g.currency = 0;
  g.points = g.level * CONFIG.level.pointsPerLevel;
  g.kills = 0;
  g.streak = 0;
  g.timerTier = 0;
  g.barracksCd = CONFIG.troops.barracks.cadenceStart;
  g.autoSpinTier = 0;
  g.autoSpinCd = CONFIG.timer.autoSpinCadences[0];
  g.slots = { spinning: false, reels: [{ symbol: "?", stopped: true }], spinT: 0, lastSymbols: [], lastJackpot: 0, queue: 0, plusProj: {} };
  g.unlocked = new Set();
  g.buys = {};
  g.draftPool = [];
  g.draftsDone = 0;
  g.draftOffer = null;
  g.spawnCd = 2;
  g.enemies = [];
  g.troops = [];
  g.projectiles = [];
  g.pools = [];
  g.towers = new Array(TOWER_SLOTS.length).fill(null);
  g.chains = new Map();
  g.floats = [];
  g.rings = [];
  g.trickleAcc = 0;
  newQuestion(g);
}

export function pickDraft(g: Game, effect: EnemyEffect): void {
  if (!g.draftPool.includes(effect)) g.draftPool.push(effect);
  if (g.draftOffer && g.draftOffer.options.length > 1) g.draftOffer = null;
}

function updateDrafts(g: Game, dt: number): void {
  // Pending multi-option offer: countdown to auto-pick
  if (g.draftOffer) {
    g.draftOffer.t -= dt;
    if (g.draftOffer.t <= 0) {
      if (g.draftOffer.options.length > 1) pickDraft(g, g.draftOffer.options[0]);
      g.draftOffer = null;
    }
  }
  // Level N contains N drafts at 4:00, 9:00, 14:00, ... (§2)
  if (g.draftsDone >= g.level) return;
  const nextAt = CONFIG.level.firstDraftSec + g.draftsDone * CONFIG.level.draftIntervalSec;
  if (g.time < nextAt) return;
  g.draftsDone++;
  g.points += g.draftsDone; // draft k grants k points (§4)
  g.floats.push({ x: 470, y: 300, t: 1.5, text: `+${g.draftsDone} level point${g.draftsDone > 1 ? "s" : ""}`, color: "#c084fc" });

  const choiceTier = g.meta.tiers["draftChoice"] ?? 0;
  const count = 1 + choiceTier; // tier 0 = notification only
  const options = draftOptions(g, count);
  if (options.length === 0) return;
  if (options.length === 1 || choiceTier === 0) {
    pickDraft(g, options[0]);
    g.draftOffer = { options: [options[0]], t: 6, ordinal: g.draftsDone }; // notification banner
  } else {
    g.draftOffer = { options, t: CONFIG.level.draftPickTimeoutSec, ordinal: g.draftsDone };
  }
}

function endAttempt(g: Game, won: boolean): void {
  const pay = attemptPayout(g);
  g.meta.currency += pay;
  if (won) {
    if (g.level >= CONFIG.level.maxLevel) {
      g.phase = "victory";
      g.lastOutcome = `You beat level ${g.level} and the game! +${pay} meta currency.`;
    } else {
      g.meta.level = g.level + 1;
      g.phase = "meta";
      g.lastOutcome = `Level ${g.level} cleared! +${pay} meta currency.`;
    }
  } else {
    g.phase = "meta";
    g.lastOutcome = `The base fell on level ${g.level} at ${Math.floor(g.time / 60)}:${String(Math.floor(g.time % 60)).padStart(2, "0")}. +${pay} meta currency.`;
  }
  saveMeta(g.meta);
}

export function updateGame(g: Game, dt: number): void {
  if (g.phase !== "combat") return;
  if (g.paused) return; // skill tree open — rendering and refreshUI keep running
  g.time += dt;

  updateQuestion(g, dt);
  updateSlots(g, dt);
  updateDrafts(g, dt);
  updateSpawner(g, dt);
  updateEnemies(g, dt);
  updateTroops(g, dt);
  updateTowers(g, dt);
  updateProjectiles(g, dt);

  // Passive income: a flat floor for players who can't answer fast enough,
  // plus the resource-gen trickle (config-flagged alternative, §9). The floor
  // is deliberately NOT scaled by resource generation, streaks, or meta
  // profit multipliers — it's a floor, not a scaling path.
  let perSec = CONFIG.economy.baseIncomePerSec;
  if (CONFIG.economy.resourceGenMode === "trickle") {
    perSec += (g.buys["resourceGen"] ?? 0) * CONFIG.economy.resourceGenTricklePerBuy;
  }
  g.trickleAcc += perSec * dt;
  if (g.trickleAcc >= 1) {
    const whole = Math.floor(g.trickleAcc);
    g.currency += whole;
    g.trickleAcc -= whole;
  }

  // Cleanup
  g.enemies = g.enemies.filter((e) => !e.dead);
  g.troops = g.troops.filter((t) => t.hp > 0);
  for (const f of g.floats) f.t -= dt;
  g.floats = g.floats.filter((f) => f.t > 0);
  for (const r of g.rings) r.t += dt;
  g.rings = g.rings.filter((r) => r.t < r.dur);

  // Lose: base HP reaching 0 ends the attempt (§2)
  if (g.baseHp <= 0) {
    endAttempt(g, false);
    return;
  }
  // Win: spawner stopped and every remaining enemy killed (§2)
  if (g.spawnerStopped && g.enemies.length === 0) {
    endAttempt(g, true);
  }
}

export const effectLabel = (e: EnemyEffect) => EFFECT_LABELS[e];
