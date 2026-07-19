// ============================================================================
// CONFIG — single source of truth for every tunable number in the game.
// No magic numbers in game logic (§12). All values are tuning placeholders
// (§13) and editable live from the playtest menu.
// ============================================================================

export const CONFIG_VERSION = 1;

export const CONFIG = {
  version: CONFIG_VERSION,

  // Global sim speed multiplier (playtesting aid).
  timeScale: 1,

  level: {
    maxLevel: 10,
    durationPerLevelSec: 300, // level N lasts durationPerLevelSec * (N + 1) seconds = 5*(N+1) min
    firstDraftSec: 240, // 4:00
    draftIntervalSec: 300, // every 5 min after
    specialsStartSec: 300, // specials trickle in from 5:00
    // System nodes (depth 0) unlock for free; 1 point buys a depth-1 branch
    // choice on a fresh level (e.g. Barracks vs Spend-to-spawn).
    pointsPerLevel: 1, // level N starts with N * pointsPerLevel points (drafts still grant more mid-level)
    draftPickTimeoutSec: 20, // auto-pick if the player ignores a draft choice
  },

  timer: {
    timerEnabled: true, // playtest toggle — false = untimed questions, instant payout on correct, timer upgrades hidden
    windowTiers: [10, 9, 8, 7, 5], // seconds per cycle, tier 0..4
    tierPointCosts: [1, 2, 3, 4], // level points for tier 1..4 (sequential)
    questionMin: 2,
    questionMax: 20, // a, b < 21
    currencyPerCycle: 12, // payout of a completed correct cycle on "currency"
    wrongFlashSec: 0.6,
    autoSpinCadences: [5, 4, 3, 2], // tier 0..3; tier 0 = free cadence once slots.base is unlocked, no point spend needed
    autoSpinPointCosts: [1, 2, 3], // sequential cost to advance from tier N to N+1 (three upgrade steps)
  },

  base: {
    hp: 400,
    dmg: 7,
    fireInterval: 1.0,
    range: 175,
  },

  economy: {
    // §9 implementation note: designer has not pinned down whether Resource
    // generation is a payout multiplier or a passive trickle. Flagged here.
    resourceGenMode: "multiplier" as "multiplier" | "trickle",
    resourceGenMultPerBuy: 1.2, // compounding ×1.2 per buy (multiplier mode)
    resourceGenTricklePerBuy: 1.0, // currency/sec per buy (trickle mode)
    baseIncomePerSec: 0.5, // flat passive income floor, always on (~30$/min)
    streakProfitPer: 0.03, // +3% currency-cycle payout per consecutive correct answer
    streakProfitCap: 0.6, // capped at +60%
  },

  // In-game currency shop: base cost and geometric growth per purchase.
  shop: {
    resourceGen: { base: 40, growth: 1.55 },
    answerHaste: { base: 25, growth: 1.5, per: 0.25, capSec: 2.5 }, // capSec caps the total skip — min timer window is 5s, so the skip can never cover more than half of it
    fastBonus: { base: 30, growth: 1.5, per: 0.10, refSec: 5 }, // +per×buys payout at an instant answer, linearly less until ref time; ref = current window when the timer is on, refSec when off
    baseHp: { base: 25, growth: 1.3, hpPerBuy: 150 },
    towerRange: { base: 30, growth: 1.45, per: 0.1 },
    towerRate: { base: 30, growth: 1.45, per: 0.1 },
    slotProj: { base: 8, growth: 1.12, knee: 8, growth2: 1.65 }, // +1 projectile to a random number — stays cheap for ~8 buys, then ramps
    slotReel: { base: 60, growth: 1.9, max: 5 },
    slotRespin: { base: 20, growth: 1.25, knee: 5, growth2: 1.7, per: 0.06, cap: 0.5 },
    troopSpawn2: { base: 30, growth: 1.5, per: 0.08, cap: 0.8 }, // spend-to-spawn
    troopSpawn5: { base: 40, growth: 1.5, per: 0.05, cap: 0.5 }, // barracks surge (chance of x5 per building)
    towerSlot: { base: 15, growth: 1.6 }, // per-slot unlock curve (1..8: 15,24,38,61,98,157,251,402)
    barracksBuilding: { base: 35, growth: 1.8 }, // buildings 2..maxBuildings
    barracksCadence: { base: 30, growth: 1.9 }, // -1 answer per buy, floor cadenceMin
  },

  // Per-node scaling upgrades: unlocked nodes expose these repeatable currency
  // buys in the shop. `start` = value granted by the node unlock itself; each buy
  // adds `per`, clamped at `cap` (cap works in per's direction, so per may be
  // negative for "lower is better" values). Steep growth = high-DPS effect.
  // Optional `knee`/`growth2`: two-phase cost curve — buys 0..knee grow by
  // `growth` (cheap, priced at the DPS they add), buys past the knee grow by
  // `growth2` (deliberately beyond in-run income; meta profit tiers fund them).
  nodeShop: {
    ricoBounces: { start: 1, per: 1, cap: 6, base: 40, growth: 2.0 },
    slotCrit:    { start: 0.10, per: 0.05, cap: 0.40, base: 35, growth: 1.9 },
    nukeDmg:     { start: 30, per: 15, cap: 999, base: 50, growth: 2.2 },
    // Slots
    slotAoeRadius: { start: 24, per: 7, cap: 64, base: 10, growth: 1.2, knee: 5, growth2: 1.7 },
    slotDotDps:    { start: 2, per: 2, cap: 16, base: 10, growth: 1.2, knee: 6, growth2: 1.8 },
    slotMatchAmp:  { start: 1.3, per: 0.2, cap: 2.6, base: 15, growth: 1.25, knee: 5, growth2: 1.8 },
    slotStreakCap: { start: 6, per: 3, cap: 18, base: 25, growth: 1.6 },
    slotDotDur:    { start: 6, per: 1.5, cap: 16, base: 10, growth: 1.2, knee: 5, growth2: 1.7 },
    slotDotStack:  { start: 0.3, per: 0.3, cap: 2.4, base: 15, growth: 1.25, knee: 5, growth2: 1.8 },
    cashKill:      { start: 2, per: 1, cap: 8, base: 25, growth: 1.6 },
    // Shared vulnerability (§11 shared pool) — no single system prefix, soften
    // handled as a special case in NODE_ITEMS.
    vulnStack:     { start: 0.01, per: 0.005, cap: 0.04, base: 35, growth: 1.8 },
    // Towers
    towerCrit:        { start: 0.10, per: 0.05, cap: 0.35, base: 35, growth: 1.9 },
    towerCritBounces: { start: 1, per: 1, cap: 4, base: 40, growth: 2.0 },
    execThreshold:    { start: 0.06, per: 0.02, cap: 0.16, base: 45, growth: 2.0 },
    shareRange:       { start: 0.15, per: 0.05, cap: 0.40, base: 25, growth: 1.6 },
    heavyDmg:         { start: 3.0, per: 0.5, cap: 6.5, base: 30, growth: 1.7 },
    boulderRate:      { start: 14, per: -1.5, cap: 6, base: 35, growth: 1.8 },
    healRate:         { start: 6, per: 3, cap: 24, base: 12, growth: 1.2, knee: 5, growth2: 1.7 },
    markMult:         { start: 2, per: 0.5, cap: 6, base: 15, growth: 1.25, knee: 4, growth2: 1.8 },
    troopArmor:       { start: 0.25, per: 0.05, cap: 0.50, base: 15, growth: 1.25, knee: 4, growth2: 1.8 },
    chainShare:       { start: 0.20, per: 0.05, cap: 0.70, base: 15, growth: 1.25, knee: 5, growth2: 1.8 },
    chainSlow:        { start: 0.05, per: 0.02, cap: 0.20, base: 12, growth: 1.2, knee: 4, growth2: 1.7 },
    // Troops
    mergePower: { start: 1.6, per: 0.1, cap: 2.4, base: 30, growth: 1.7 },
    burstDmg:   { start: 12, per: 6, cap: 48, base: 12, growth: 1.2, knee: 5, growth2: 1.7 },
    sacCur:     { start: 1, per: 1, cap: 5, base: 10, growth: 1.2, knee: 4, growth2: 1.7 },
    poolDps:    { start: 6, per: 4, cap: 28, base: 12, growth: 1.2, knee: 5, growth2: 1.7 },
    stunDur:    { start: 1.0, per: 0.25, cap: 2.5, base: 12, growth: 1.2, knee: 4, growth2: 1.7 },
    aggroHp:    { start: 1.4, per: 0.2, cap: 2.6, base: 12, growth: 1.2, knee: 4, growth2: 1.7 },
    fastVuln:   { start: 0.15, per: 0.05, cap: 0.40, base: 12, growth: 1.2, knee: 4, growth2: 1.7 },
    bombDmg:    { start: 30, per: 10, cap: 110, base: 12, growth: 1.2, knee: 5, growth2: 1.7 },
  } as Record<string, { start: number; per: number; cap: number; base: number; growth: number; knee?: number; growth2?: number }>,

  slots: {
    projDmg: 6,
    projSpeed: 340,
    volleyStaggerSec: 0.06, // delay between projectiles of a volley
    reelStopIntervalSec: 0.35, // reels stop left to right
    baseNumberPool: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    jackpotMults: { 2: 1.6, 3: 2.5, 4: 4, 5: 7 } as Record<number, number>, // default jackpot damage boost by match count
    matchAmpMult: 1.6, // "matching numbers more effective" extra factor
    plusOneDoubleChance: 0.5, // 1-5 branch: chance the +1 projectile upgrade hits twice
    streakPerAnswer: 0.05, // streak booster: +5% slot dmg per consecutive correct
    dotDurSec: 5, // base (short) DoT stack duration
    cashJackpotProfitMult: true, // cash jackpots multiply the currency too
    ricoRange: 95, // small maximum bounce range
    ricoDmgGrowth: 0.3, // +30% damage per successive bounce (global ricochet rule)
    ricoSplitCount: 2, // symbol 14: splits into this many on hit
    // ricoBounces / crit chance / nuke damage / aoeRadius / dotDps / matchAmpMult /
    // streakCap / dotDurLongSec / dotPerStackBonus / cashKillIncome now live in
    // nodeShop (unlock base + currency-scaled buys); critMult stays here.
    critMult: 2.2,
    respinDelaySec: 0.4,
  },

  towers: {
    proj: { dmg: 9, fireInterval: 0.9, range: 150 },
    heavy: { intervalMult: 2.6 }, // dmgMult now in nodeShop (heavyDmg)
    crit: { mult: 2.0 }, // chance/bounces now in nodeShop (towerCrit/towerCritBounces)
    vulnMaxStacks: 30, // vulnPerStack now in nodeShop (vulnStack)
    boulder: {
      // interval now in nodeShop (boulderRate)
      size: 45, // starting size (acts as HP in standoffs)
      dmg: 25, // damage dealt to each enemy it rolls through
      speed: 65,
      growPerTroop: 15, // size gained per friendly troop crushed
      grindRate: 12, // size/HP both boulders lose per second in a standoff
    },
    aoe: { dmg: 5, fireInterval: 1.6, ringRadius: 80, ringVisualSec: 0.35 }, // ring pulse: hits ALL enemies in radius; smaller reach & damage than proj
    healer: { radius: 115 }, // healPerSec now in nodeShop (healRate)
    healMarkDurSec: 3, // troop hits in radius mark enemies
    // healMarkCritMult / healArmor / chain.shareFrac / chainSlowPerStack now in
    // nodeShop (markMult / troopArmor / chainShare / chainSlow).
    chain: { durSec: 6 },
    chainSlowCap: 0.6,
    chainSlowDurSec: 3,
    chainFullShareFrac: 1.0,
  },

  troops: {
    basic: { hp: 45, dmg: 7, atkInterval: 0.8, speed: 55, cost: 8 }, // basic spend-to-spawn price
    health: { hp: 170, dmg: 6, atkInterval: 1.0, speed: 45, cost: 15 },
    fast: { hp: 26, dmg: 6, atkInterval: 0.55, speed: 140, cost: 12 },
    barracks: {
      cadenceStart: 5, // troops spawn every Nth correct answer
      cadenceMin: 1,
      maxBuildings: 4, // total, including the free one from the node unlock
    },
    meleeRange: 16,
    strikeFirstDelay: 1.0, // melee enemies wait this long before their first hit
    // stunDurSec / aggroHpMult / fastVulnPct / bombDmg / mergeDmgMult / poolDps /
    // sacCurrency / burstDmgPerTier now in nodeShop (stunDur / aggroHp / fastVuln /
    // bombDmg / mergePower / poolDps / sacCur / burstDmg). mergeHpMult is derived
    // from mergePower in makeTroop rather than an independent stat.
    fastMarkDurSec: 4,
    bombRadius: 65,
    mergeRange: 70, // max distance to a same-level merge partner
    wizard: { range: 130, projSpeed: 300, dmgMult: 1.3, hpMult: 0.7 },
    wizardSlowTier: 2, // merge tier granting slow-on-hit
    wizardAoeTier: 3, // merge tier granting AoE shots
    wizardMultiTier: 4, // merge tier granting multi-projectile
    wizardSlowFrac: 0.3,
    wizardSlowDur: 1.5,
    wizardAoeRadius: 40,
    wizardMultiCount: 3,
    burstRadius: 85,
    poolDurSec: 4,
    poolRadius: 32,
    maxTroops: 60,
  },

  enemies: {
    baseHp: 26,
    // Balance note: if playtesting shows the level-1 squeeze became too hard
    // after the lane/spawn-rate retune below, baseHp is the intended first
    // knob to pull down (26 → ~20). Not changed here.
    hpGrowthPerLevel: 1.7, // hp *= growth^(level-1); static within a level
    speed: 42,
    dmg: 7, // per hit vs troops
    atkInterval: 1.0,
    baseDps: 6, // continuous damage per enemy piled at the base
    radius: 6,
    lanes: 3, // parallel invisible lanes so enemies can walk side by side
    laneSpacing: 9, // px between adjacent lanes; lane offsets are (lane - (lanes-1)/2) * laneSpacing
    spawnIntervalStart: 2.2,
    spawnIntervalEnd: 0.35, // ramps linearly across the level
    specialChanceStart: 0.15,
    specialChanceEnd: 0.95,
    layerRampPow: 1.6, // higher = effect layering ramps later
    shieldResist: 0.65, // shielded: damage from that source reduced by this
    fast: { speedMult: 2.6, hpMult: 0.55, groupMin: 3, groupMax: 5 },
    split: { children: 2, childHpFrac: 0.45, maxDepth: 2, group: 2 },
    tank: { hpMult: 4, speedMult: 0.8 },
    healer: { healPerSec: 6, radius: 90 },
    highDamage: { dmgMult: 2.5 },
    ranged: { range: 90, dmgMult: 0.8 },
    boulder: { hpMult: 18, radius: 16 }, // moves at average (base) speed
    turret: {
      formHpMult: 2.2, // deployed HP = walker maxHp * this
      range: 110,      // deployed form's shooting range (walker fights melee)
      dmgMult: 1.0,    // deployed damage vs troops
      radiusBonus: 3,  // deployed form renders/hits a bit bigger
    },
  },

  meta: {
    payPerKill: 0.15,
    payPerMinute: 1.2,
    levelBonusPerLevel: 0.3, // payout *= 1 + this * (level-1)
    upgrades: {
      metaProfit: { base: 25, growth: 1.65, per: 0.2, max: 12 }, // compounding ×1.2 ALL currency income per tier (tier 4 ≈ ×2.1, tier 8 ≈ ×4.3, tier 12 ≈ ×8.9)
      towerDmg: { base: 20, growth: 1.6, per: 0.1, max: 10 },
      troopDmg: { base: 20, growth: 1.6, per: 0.1, max: 10 },
      softenTower: { base: 15, growth: 1.7, per: 0.06, max: 5 },
      softenTroop: { base: 15, growth: 1.7, per: 0.06, max: 5 },
      softenProfit: { base: 15, growth: 1.7, per: 0.06, max: 5 },
      softenSlots: { base: 15, growth: 1.7, per: 0.06, max: 5 },
      draftChoice: { base: 40, growth: 2.2, per: 1, max: 3 }, // tier N => pick from N+1 options
      towerSlots: { base: 30, growth: 1.8, per: 1, max: 4 }, // extra map slots
    },
    minCostGrowth: 1.12, // softeners can never push a curve below this
  },

  map: {
    width: 940,
    height: 620,
    pathWidth: 30,
    baseTowerSlots: 4, // purchasable slot cap with no meta upgrade (of 8 positions)
  },
};

export type Config = typeof CONFIG;

// Deep-merge runtime overrides (playtest menu edits) onto CONFIG.
export function applyConfigPatch(target: any, patch: any): void {
  for (const k of Object.keys(patch)) {
    if (patch[k] !== null && typeof patch[k] === "object" && !Array.isArray(patch[k])) {
      if (typeof target[k] === "object") applyConfigPatch(target[k], patch[k]);
    } else {
      target[k] = patch[k];
    }
  }
}
