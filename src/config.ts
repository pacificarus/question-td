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
    // 2 so a fresh level can afford a full system base (system + one branch,
    // e.g. Troops + Barracks = 1+1). The tree restructure made each system's
    // base cost an extra point (barracks/tower-type are now their own tier),
    // so this compensates to keep level-1 access to one usable system.
    startingPoints: 2, // level points granted at level start
    draftPickTimeoutSec: 20, // auto-pick if the player ignores a draft choice
  },

  timer: {
    windowTiers: [10, 9, 8, 7, 5], // seconds per cycle, tier 0..4
    tierPointCosts: [1, 2, 3, 4], // level points for tier 1..4 (sequential)
    questionMin: 2,
    questionMax: 20, // a, b < 21
    currencyPerCycle: 12, // payout of a completed correct cycle on "currency"
    wrongFlashSec: 0.6,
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
    resourceGenPerBuy: 0.25, // +25% payouts per buy (multiplier mode)
    resourceGenTricklePerBuy: 1.0, // currency/sec per buy (trickle mode)
  },

  // In-game currency shop: base cost and geometric growth per purchase.
  shop: {
    resourceGen: { base: 40, growth: 1.55 },
    baseHp: { base: 25, growth: 1.3, hpPerBuy: 150 },
    towerRange: { base: 30, growth: 1.45, per: 0.1 },
    towerRate: { base: 30, growth: 1.45, per: 0.1 },
    slotProj: { base: 25, growth: 1.4 }, // +1 projectile to a random number (cheaper)
    slotSpecial: { base: 50, growth: 1.55 }, // special symbol replaces a random number
    slotReel: { base: 60, growth: 1.9, max: 5 },
    slotRespin: { base: 35, growth: 1.5, per: 0.06, cap: 0.5 },
    troopSpawn2: { base: 30, growth: 1.5, per: 0.08, cap: 0.8 }, // spend-to-spawn
    troopSpawn5: { base: 40, growth: 1.5, per: 0.05, cap: 0.5 }, // barracks
  },

  // Currency needed to ACTIVATE an unlocked path node, indexed by node depth
  // (0 = system unlock, 1..3 = tree choices).
  activation: {
    slots: [15, 25, 45, 80],
    towers: [15, 15, 25, 45], // depth 0..3 (0 = system, 1 = tower type, 2/3 = upgrades)
    troops: [15, 15, 25, 45], // depth 0..3 (0 = system, 1 = barracks/spend, 2/3 = upgrades)
  },

  slots: {
    projDmg: 6,
    projSpeed: 340,
    volleyStaggerSec: 0.06, // delay between projectiles of a volley
    reelStopIntervalSec: 0.35, // reels stop left to right
    baseNumberPool: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    jackpotMults: { 2: 1.6, 3: 2.5, 4: 4, 5: 7 } as Record<number, number>, // default jackpot damage boost by match count
    matchAmpMult: 1.6, // "matching numbers more effective" extra factor
    plusOneDoubleChance: 0.5, // 1-5 branch: chance the +1 projectile upgrade hits twice
    aoeRadius: 38, // small AoE choice
    streakPerAnswer: 0.05, // streak booster: +5% slot dmg per consecutive correct
    streakCap: 12, // max stacks
    dotDps: 3,
    dotDurSec: 4,
    dotDurLongSec: 8, // "stacks last longer"
    dotPerStackBonus: 0.6, // "more damage per stack count": +dps per active stack
    cashJackpotProfitMult: true, // cash jackpots multiply the currency too
    cashKillIncome: 3, // money-icon kill income upgrade: currency per kill
    ricoBounces: 3,
    ricoRange: 95, // small maximum bounce range
    ricoDmgGrowth: 0.3, // +30% damage per successive bounce (global ricochet rule)
    ricoSplitCount: 2, // symbol 14: splits into this many on hit
    critChance: 0.25,
    critMult: 2.2,
    nukeDmg: 60, // symbol 15 with nuke node: damage to ALL enemies
    respinDelaySec: 0.4,
  },

  towers: {
    proj: { dmg: 9, fireInterval: 0.9, range: 150 },
    heavy: { dmgMult: 4.5, intervalMult: 2.6 },
    crit: { chance: 0.2, mult: 2.0, bounces: 3 },
    executeThreshold: 0.1, // kill enemies at <= 10% HP
    shareRangeBonus: 0.25, // +25% range to all towers while one share tower is placed
    vulnPerStack: 0.02, // +2% damage taken per vulnerability stack
    vulnMaxStacks: 30,
    boulder: {
      interval: 12, // friendly boulder launch cooldown
      size: 45, // starting size (acts as HP in standoffs)
      dmg: 25, // damage dealt to each enemy it rolls through
      speed: 65,
      growPerTroop: 15, // size gained per friendly troop crushed
      grindRate: 12, // size/HP both boulders lose per second in a standoff
    },
    aoe: { dmg: 4, fireInterval: 1.6, ringRadius: 80, ringVisualSec: 0.35 }, // ring pulse: hits ALL enemies in radius; smaller reach & damage than proj
    healer: { healPerSec: 9, radius: 115 },
    healMarkDurSec: 3, // troop hits in radius mark enemies
    healMarkCritMult: 3, // marked enemies take 3x crit damage
    healArmor: 0.35, // troops in radius take 35% less damage
    chain: { shareFrac: 0.3, durSec: 6 },
    chainSlowPerStack: 0.08,
    chainSlowCap: 0.6,
    chainSlowDurSec: 3,
    chainFullShareFrac: 1.0,
  },

  troops: {
    basic: { hp: 45, dmg: 7, atkInterval: 0.8, speed: 55, cost: 8 }, // basic spend-to-spawn price
    health: { hp: 170, dmg: 6, atkInterval: 1.0, speed: 45, cost: 15 },
    fast: { hp: 26, dmg: 5, atkInterval: 0.55, speed: 140, cost: 12 },
    meleeRange: 16,
    strikeFirstDelay: 1.0, // melee enemies wait this long before their first hit
    stunDurSec: 1.3, // health 2a
    aggroHpMult: 1.6, // health 2b
    fastVulnPct: 0.2, // fast 2a: +20% damage taken
    fastMarkDurSec: 4,
    bombDmg: 45, // fast 2b
    bombRadius: 65,
    mergeRange: 70, // max distance to a same-level merge partner
    mergeDmgMult: 1.9,
    mergeHpMult: 1.45,
    wizard: { range: 130, projSpeed: 300, dmgMult: 1.3, hpMult: 0.7 },
    wizardSlowTier: 2, // merge tier granting slow-on-hit
    wizardAoeTier: 3, // merge tier granting AoE shots
    wizardMultiTier: 4, // merge tier granting multi-projectile
    wizardSlowFrac: 0.3,
    wizardSlowDur: 1.5,
    wizardAoeRadius: 40,
    wizardMultiCount: 3,
    burstDmgPerTier: 18, // merge burst AoE damage scales with merge tier
    burstRadius: 85,
    sacCurrency: 2, // 2a: currency per friendly-killed troop
    poolDps: 10, // 2b: damage pools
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
    spawnIntervalEnd: 0.5, // ramps linearly across the level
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
  },

  meta: {
    payPerKill: 0.15,
    payPerMinute: 1.2,
    levelBonusPerLevel: 0.3, // payout *= 1 + this * (level-1)
    upgrades: {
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
    baseTowerSlots: 4, // slots available with no meta upgrade (of 8 positions)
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
