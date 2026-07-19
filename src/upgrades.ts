// Level-point upgrade trees (§4) and the in-game currency shop (§9).
// Every node must be UNLOCKED with level points, then ACTIVATED with currency.
import { CONFIG } from "./config";
import type { Game } from "./types";
import { addPlusProj } from "./slots";
import { slotCap } from "./path";

export type SystemId = "slots" | "towers" | "troops";

export interface TreeNode {
  id: string;
  system: SystemId;
  depth: number; // 0 = system unlock; 1..3 = binary choices (cost 1/2/3 points)
  parent: string | null;
  exGroup: string | null; // at most one unlocked node per exclusivity group
  icon: string; // emoji shown on the skill-tree node
  name: string;
  desc: string;
}

const N = (
  id: string,
  system: SystemId,
  depth: number,
  parent: string | null,
  exGroup: string | null,
  icon: string,
  name: string,
  desc: string
): TreeNode => ({ id, system, depth, parent, exGroup, icon, name, desc });

export const NODES: TreeNode[] = [
  // ---- Slots (strictly one path — every binary pair is exclusive) ----
  N("slots.base", "slots", 0, null, null, "🎰", "Slot Machine", "Off-map weapon. Spins fire projectiles at the enemy nearest the base."),
  N("slots.r5", "slots", 1, "slots.base", "slots.c1", "5️⃣", "Numbers 1–5", "Small pool: frequent jackpots. +1 projectile buys can hit twice."),
  N("slots.r15", "slots", 1, "slots.base", "slots.c1", "🔢", "Numbers 1–15", "Large pool: bigger payloads, access to special symbols."),
  N("slots.r5.aoe", "slots", 2, "slots.r5", "slots.c2a", "💥", "Small AoE", "All slot projectiles gain splash damage."),
  N("slots.r5.dot", "slots", 2, "slots.r5", "slots.c2a", "☠️", "DoT replaces 2", "The 2 becomes a symbol applying a stacking damage-over-time."),
  N("slots.r5.aoe.match", "slots", 3, "slots.r5.aoe", "slots.c3a", "🎲", "Better matches", "Jackpot multipliers are amplified."),
  N("slots.r5.aoe.streak", "slots", 3, "slots.r5.aoe", "slots.c3a", "🔥", "Answer streak", "Consecutive correct answers stack slot damage (capped, resets on a miss)."),
  N("slots.r5.dot.longer", "slots", 3, "slots.r5.dot", "slots.c3b", "⏳", "Longer stacks", "DoT stacks last longer."),
  N("slots.r5.dot.stack", "slots", 3, "slots.r5.dot", "slots.c3b", "🧪", "Stack damage", "More damage per active stack (bonus damage triggers no on-hit effects)."),
  N("slots.r15.cash", "slots", 2, "slots.r15", "slots.c2b", "💰", "Cash replaces 1", "Cash reels pay a full currency-cycle payout."),
  N("slots.r15.rico", "slots", 2, "slots.r15", "slots.c2b", "🪃", "Ricochet specials", "11–13 ricochet on hit; 14 splits and ricochets."),
  N("slots.r15.cash.vuln", "slots", 3, "slots.r15.cash", "slots.c3c", "💢", "Shot vulnerability", "Hits add stacks increasing damage taken (pool shared with the tower version)."),
  N("slots.r15.cash.kill", "slots", 3, "slots.r15.cash", "slots.c3c", "🤑", "Cash kills", "Kills from cash-icon volleys generate currency."),
  N("slots.r15.rico.crit", "slots", 3, "slots.r15.rico", "slots.c3d", "⚡", "Crit chance", "Slot projectiles can crit."),
  N("slots.r15.rico.nuke", "slots", 3, "slots.r15.rico", "slots.c3d", "☢️", "15 → Nuke", "The 15 becomes a nuke damaging every enemy on screen."),

  // ---- Towers (no locking — every branch may be developed) ----
  // Depth 1 buys a tower TYPE (placeable, no secondary upgrades); depth 2/3 add
  // upgrades on top of it.
  N("towers.base", "towers", 0, null, null, "🏰", "Towers", "Opens the tower branch — buy a tower type next."),
  N("towers.proj", "towers", 1, "towers.base", null, "🏹", "Projectile tower", "Single-target tower. Placeable once unlocked."),
  N("towers.proj.crit", "towers", 2, "towers.proj", null, "🎯", "Projectile: Crit", "Chance to crit; projectiles can ricochet; chance and bounces scale in the shop."),
  N("towers.proj.crit.exec", "towers", 3, "towers.proj.crit", null, "🗡️", "Execute", "Instantly kill enemies at low HP (threshold upgradable)."),
  N("towers.proj.crit.share", "towers", 3, "towers.proj.crit", null, "📡", "Share range", "Share towers can attack enemies inside any other Share tower's range."),
  N("towers.proj.heavy", "towers", 2, "towers.proj", null, "🔨", "Projectile: Heavy", "Huge single-target damage, low fire rate."),
  N("towers.proj.heavy.boulder", "towers", 3, "towers.proj.heavy", null, "🪨", "Friendly boulder", "Periodically rolls a piercing boulder up the path. Grinds against enemy boulders. Crushes your troops."),
  N("towers.proj.heavy.vuln", "towers", 3, "towers.proj.heavy", null, "💉", "Shot vulnerability", "Hits add stacks increasing damage taken (pool shared with the slot version)."),
  N("towers.aoe", "towers", 1, "towers.base", null, "🌀", "AoE tower", "Pulses damage around itself. Placeable once unlocked."),
  N("towers.aoe.heal", "towers", 2, "towers.aoe", null, "💚", "AoE: Healer", "Heals troops in radius instead of attacking."),
  N("towers.aoe.heal.mark", "towers", 3, "towers.aoe.heal", null, "✴️", "Crit marks", "Troop attacks in radius mark enemies for amplified crit damage."),
  N("towers.aoe.heal.armor", "towers", 3, "towers.aoe.heal", null, "🦺", "Troop armor", "Troops in radius take reduced damage."),
  N("towers.aoe.chain", "towers", 2, "towers.aoe", null, "⛓️", "AoE: Chain", "Chains blasted enemies together to share partial damage (AoE triggers the chain once)."),
  N("towers.aoe.chain.slow", "towers", 3, "towers.aoe.chain", null, "🐌", "Death slow", "A chained death applies a stacking slow to the others."),
  N("towers.aoe.chain.full", "towers", 3, "towers.aoe.chain", null, "➿", "Full share", "Chains share full damage; AoE can trigger the chain repeatedly."),

  // ---- Troops (depth 1 buys Barracks or Spend-to-spawn; then sub-trees) ----
  N("troops.base", "troops", 0, null, null, "⚔️", "Troops", "Opens the troop branch — buy Barracks or Spend-to-spawn next."),
  N("troops.bar", "troops", 1, "troops.base", null, "🏕️", "Barracks", "Auto-spawns a troop in front of the base on every correct answer."),
  N("troops.bar.merge", "troops", 2, "troops.bar", "troops.bar1", "🔗", "Barracks: Merge", "A troop that lands a kill merges with a nearby same-level troop. No level cap."),
  N("troops.bar.merge.wizard", "troops", 3, "troops.bar.merge", "troops.bar2m", "🧙", "Wizards", "Merged units become ranged wizards; higher tiers gain perks."),
  N("troops.bar.merge.burst", "troops", 3, "troops.bar.merge", "troops.bar2m", "🎆", "Merge bursts", "Merges emit an AoE burst and detonate nearby DoT stacks."),
  N("troops.bar.sac", "troops", 2, "troops.bar", "troops.bar1", "🩸", "Barracks: Sacrifice", "Troops anchor ricochets (free bounce, kills the troop) and feed the friendly boulder."),
  N("troops.bar.sac.cur", "troops", 3, "troops.bar.sac", "troops.bar2s", "🪙", "Blood money", "Troops killed by friendly sources grant currency."),
  N("troops.bar.sac.pool", "troops", 3, "troops.bar.sac", "troops.bar2s", "🕳️", "Damage pools", "Troops killed by friendly sources leave damage pools."),
  N("troops.spend", "troops", 1, "troops.base", null, "🪖", "Spend to spawn", "Adds a button to spawn a basic troop for currency; unlocks the Health/Fast units."),
  N("troops.health", "troops", 2, "troops.spend", null, "🛡️", "Health unit", "Spend-to-spawn tanky troop."),
  N("troops.health.stun", "troops", 3, "troops.health", "troops.h2", "💫", "Stun attack", "Slow AoE stun attack."),
  N("troops.health.aggro", "troops", 3, "troops.health", "troops.h2", "🧲", "Aggro", "Draws ranged fire and gains even more HP."),
  N("troops.fast", "troops", 2, "troops.spend", null, "👟", "Fast unit", "Spend-to-spawn extremely fast troop."),
  N("troops.fast.vuln", "troops", 3, "troops.fast", "troops.f2", "🏷️", "Vulnerable mark", "Marks targets: take extra damage and are always crit."),
  N("troops.fast.bomb", "troops", 3, "troops.fast", "troops.f2", "💣", "Suicide bomber", "Explodes on death; kills Split enemies outright (no children)."),
];

export const NODE_MAP = new Map(NODES.map((n) => [n.id, n]));

const CHILDREN_MAP = new Map<string, TreeNode[]>();
for (const n of NODES) {
  if (!n.parent) continue;
  const arr = CHILDREN_MAP.get(n.parent);
  if (arr) arr.push(n);
  else CHILDREN_MAP.set(n.parent, [n]);
}

export function childrenOf(id: string): TreeNode[] {
  return CHILDREN_MAP.get(id) ?? [];
}

export const nodePointCost = (n: TreeNode) => n.depth;

/** Gameplay gate: unlocking a node with points turns its effect on immediately. */
export const has = (g: Game, id: string) => g.unlocked.has(id);

// "active" = owned/unlocked (name kept so skill-tree CSS keys off st-active).
export type NodeStatus = "active" | "available" | "locked";

export function nodeStatus(g: Game, id: string): NodeStatus {
  if (g.unlocked.has(id)) return "active";
  const n = NODE_MAP.get(id)!;
  if (n.parent && !g.unlocked.has(n.parent)) return "locked";
  // Path exclusivity: a sibling in the same group already chosen locks this node.
  if (n.exGroup) {
    for (const other of NODES) {
      if (other.exGroup === n.exGroup && other.id !== id && g.unlocked.has(other.id)) return "locked";
    }
  }
  return "available";
}

export function unlockNode(g: Game, id: string): boolean {
  const n = NODE_MAP.get(id);
  if (!n || nodeStatus(g, id) !== "available") return false;
  const cost = nodePointCost(n);
  if (g.points < cost) return false;
  g.points -= cost;
  g.unlocked.add(id);
  return true;
}

/** Effective value of a node-scaled stat: unlock base + buys, clamped toward cap. */
export function upVal(g: Game, id: string): number {
  const c = CONFIG.nodeShop[id];
  const v = c.start + (g.buys[id] ?? 0) * c.per;
  return c.per >= 0 ? Math.min(v, c.cap) : Math.max(v, c.cap);
}

// ---------------------------------------------------------------------------
// In-game currency shop (repeatable upgrades, geometric cost curves that meta
// upgrades can soften).
// ---------------------------------------------------------------------------

export type ShopCat = "economy" | "towers" | "slots" | "troops";

export interface ShopItem {
  id: string;
  name: string;
  desc: string;
  cat: ShopCat; // shop-panel section
  soften: string | null; // meta tier key softening this curve
  visible: (g: Game) => boolean;
  maxed: (g: Game) => boolean;
  cost: (g: Game) => number;
  buy: (g: Game) => void;
}

// Two-phase "knee" curve: buys 0..knee grow by `growth` (cheap — priced at the
// DPS they add), buys past the knee grow by `growth2` (deliberately beyond
// in-run income; the metaProfit meta tiers are the intended answer). Soften
// metas flatten BOTH phases, each clamped at minCostGrowth.
interface CostCurve { base: number; growth: number; knee?: number; growth2?: number }
function curveCost(g: Game, id: string, cfg: CostCurve, soften: string | null): number {
  const count = g.buys[id] ?? 0;
  const knee = cfg.knee ?? Infinity;
  let gr = cfg.growth;
  let gr2 = cfg.growth2 ?? cfg.growth;
  if (soften) {
    const tier = g.meta.tiers[soften] ?? 0;
    const per = (CONFIG.meta.upgrades as any)[soften]?.per ?? 0;
    gr = Math.max(CONFIG.meta.minCostGrowth, gr - tier * per);
    gr2 = Math.max(CONFIG.meta.minCostGrowth, gr2 - tier * per);
  }
  return Math.round(cfg.base * Math.pow(gr, Math.min(count, knee)) * Math.pow(gr2, Math.max(0, count - knee)));
}

const item = (
  id: string,
  name: string,
  desc: string,
  cat: ShopCat,
  soften: string | null,
  visible: (g: Game) => boolean,
  maxed: (g: Game) => boolean,
  cfg: () => CostCurve,
  effect?: (g: Game) => void
): ShopItem => ({
  id,
  name,
  desc,
  cat,
  soften,
  visible,
  maxed,
  cost: (g) => curveCost(g, id, cfg(), soften),
  buy: (g) => {
    g.buys[id] = (g.buys[id] ?? 0) + 1;
    effect?.(g);
  },
});

const slotsOn = (g: Game) => has(g, "slots.base");
const towersOn = (g: Game) => has(g, "towers.base");
const troopsOn = (g: Game) => has(g, "troops.base");
const always = () => true;
const never = () => false;

// Barracks-as-buildings (deterministic answer cadence, no chance involved).
// Defined here (not troops.ts) so both troops.ts and the shop items below can
// use them without upgrades.ts importing troops.ts (troops.ts already imports
// from upgrades.ts — importing the other way would cycle).
export const barracksCount = (g: Game) => (has(g, "troops.bar") ? 1 + (g.buys["barracksBuilding"] ?? 0) : 0);
export const barracksCadence = (g: Game) =>
  Math.max(CONFIG.troops.barracks.cadenceMin, CONFIG.troops.barracks.cadenceStart - (g.buys["barracksCadence"] ?? 0));

export const SHOP_ITEMS: ShopItem[] = [
  item("resourceGen", "Resource generation", "×1.2 currency income per buy (compounding).", "economy", "softenProfit", always, never, () => CONFIG.shop.resourceGen),
  item(
    "answerHaste", "Quick payout", "Correct answers skip 0.25s of the timer per buy (payout lands sooner).",
    "economy", "softenProfit", () => CONFIG.timer.timerEnabled,
    (g) => (g.buys["answerHaste"] ?? 0) * CONFIG.shop.answerHaste.per >= CONFIG.shop.answerHaste.capSec,
    () => CONFIG.shop.answerHaste
  ),
  item(
    "fastBonus", "Quick thinker", "Answering faster pays more — up to +10% per buy at an instant answer.",
    "economy", "softenProfit", always, never, () => CONFIG.shop.fastBonus
  ),
  item("baseHp", "Base health", `+HP to the base (also heals).`, "economy", null, always, never, () => CONFIG.shop.baseHp, (g) => {
    g.baseMaxHp += CONFIG.shop.baseHp.hpPerBuy;
    g.baseHp += CONFIG.shop.baseHp.hpPerBuy;
  }),
  item("towerRange", "Range", "All towers and the base gain +10% range.", "towers", "softenTower", towersOn, never, () => CONFIG.shop.towerRange),
  item("towerRate", "Fire rate", "All towers and the base fire +10% faster.", "towers", "softenTower", towersOn, never, () => CONFIG.shop.towerRate),
  item(
    "towerSlot", "Tower slot", "Unlocks the next tower slot on the map (resets each level).",
    "towers", "softenTower", towersOn,
    (g) => (g.buys["towerSlot"] ?? 0) >= slotCap(g.meta.tiers["towerSlots"] ?? 0),
    () => CONFIG.shop.towerSlot
  ),
  item("slotProj", "+1 projectile", "A random number symbol fires +1 projectile (1–5 pool: chance to hit twice).", "slots", "softenSlots", slotsOn, never, () => CONFIG.shop.slotProj, (g) => addPlusProj(g)),
  item(
    "slotReel", "More reels", "Adds a reel (max 5).", "slots", "softenSlots", slotsOn,
    (g) => g.slots.reels.length >= CONFIG.shop.slotReel.max,
    () => CONFIG.shop.slotReel,
    (g) => { if (g.slots.reels.length < CONFIG.shop.slotReel.max) g.slots.reels.push({ symbol: "?", stopped: true }); }
  ),
  item(
    "slotRespin", "Free respin", "+6% chance a spin immediately fires a bonus spin.", "slots", "softenSlots", slotsOn,
    (g) => (g.buys["slotRespin"] ?? 0) * CONFIG.shop.slotRespin.per >= CONFIG.shop.slotRespin.cap,
    () => CONFIG.shop.slotRespin
  ),
  item(
    "troopSpawn2", "Double spawn", "Chance spend-to-spawn spawns 2.", "troops", "softenTroop",
    (g) => troopsOn(g) && (has(g, "troops.health") || has(g, "troops.fast")),
    (g) => (g.buys["troopSpawn2"] ?? 0) * CONFIG.shop.troopSpawn2.per >= CONFIG.shop.troopSpawn2.cap,
    () => CONFIG.shop.troopSpawn2
  ),
  item(
    "troopSpawn5", "Barracks surge", "Chance the barracks spawns 5.", "troops", "softenTroop", troopsOn,
    (g) => (g.buys["troopSpawn5"] ?? 0) * CONFIG.shop.troopSpawn5.per >= CONFIG.shop.troopSpawn5.cap,
    () => CONFIG.shop.troopSpawn5
  ),
  item(
    "barracksBuilding", "Barracks building", "+1 barracks — each building spawns a troop when the cadence fires.",
    "troops", "softenTroop", (g) => has(g, "troops.bar"),
    (g) => barracksCount(g) >= CONFIG.troops.barracks.maxBuildings,
    () => CONFIG.shop.barracksBuilding
  ),
  item(
    "barracksCadence", "Barracks drill", "Barracks fire 1 answer sooner (every 5 → 4 → …).",
    "troops", "softenTroop", (g) => has(g, "troops.bar"),
    (g) => barracksCadence(g) <= CONFIG.troops.barracks.cadenceMin,
    () => CONFIG.shop.barracksCadence,
    (g) => { g.barracksCd = Math.min(g.barracksCd, barracksCadence(g)); } // buying mid-countdown feels immediate
  ),
];

// --- Node-scaling shop items (§ squeeze-and-release): each appears once its node
// is unlocked and steps its stat by nodeShop[id].per per buy, up to cap. The
// generator handles soften keying and cap-maxed logic; `orNode` lets an item
// straddle two gate nodes (shared vuln pool); `soften` overrides the automatic
// system-prefix soften key when an item doesn't belong to a single system.
interface NodeItemDef {
  id: string; node: string; orNode?: string; soften?: string | null; cat?: ShopCat;
  name: string; desc: string; hideIf?: (g: Game) => boolean;
}
const NODE_ITEMS: NodeItemDef[] = [
  // Slots
  { id: "ricoBounces", node: "slots.r15.rico", name: "Ricochet bounces", desc: "+1 ricochet bounce per buy." },
  { id: "slotCrit", node: "slots.r15.rico.crit", name: "Slot crit chance", desc: "+5% slot crit chance per buy." },
  { id: "nukeDmg", node: "slots.r15.rico.nuke", name: "Nuke damage", desc: "+15 nuke damage per buy." },
  { id: "slotAoeRadius", node: "slots.r5.aoe", name: "Splash radius", desc: "+7 slot splash radius per buy." },
  { id: "slotDotDps", node: "slots.r5.dot", name: "DoT damage", desc: "+1 damage-per-second per buy." },
  { id: "slotMatchAmp", node: "slots.r5.aoe.match", name: "Match amplifier", desc: "+15% jackpot amplification per buy." },
  { id: "slotStreakCap", node: "slots.r5.aoe.streak", name: "Streak cap", desc: "+3 max streak stacks per buy." },
  { id: "slotDotDur", node: "slots.r5.dot.longer", name: "DoT duration", desc: "+1.5s DoT stack duration per buy." },
  { id: "slotDotStack", node: "slots.r5.dot.stack", name: "Stack damage bonus", desc: "+0.15 bonus dps per active stack, per buy." },
  { id: "cashKill", node: "slots.r15.cash.kill", name: "Cash kill income", desc: "+1 currency per cash-volley kill, per buy." },
  // Shared vulnerability (§11): one item, two possible gate nodes, soften is
  // hardcoded null since it straddles the slots/towers systems; cat pinned to
  // towers (arbitrary but consistent single home for the shop section).
  { id: "vulnStack", node: "slots.r15.cash.vuln", orNode: "towers.proj.heavy.vuln", soften: null, cat: "towers", name: "Vulnerability stack", desc: "+0.5% damage taken per vulnerability stack, per buy." },
  // Towers
  { id: "towerCrit", node: "towers.proj.crit", name: "Crit chance", desc: "+5% tower crit chance per buy." },
  { id: "towerCritBounces", node: "towers.proj.crit", name: "Crit ricochet bounces", desc: "+1 ricochet bounce per buy." },
  { id: "execThreshold", node: "towers.proj.crit.exec", name: "Execute threshold", desc: "+2% HP execute cutoff per buy." },
  { id: "shareRange", node: "towers.proj.crit.share", name: "Shared range bonus", desc: "+5% range for Share towers per buy." },
  { id: "heavyDmg", node: "towers.proj.heavy", name: "Heavy damage", desc: "+0.5× heavy damage multiplier per buy." },
  { id: "boulderRate", node: "towers.proj.heavy.boulder", name: "Boulder cooldown", desc: "Launches 1.5s sooner per buy." },
  { id: "healRate", node: "towers.aoe.heal", name: "Heal rate", desc: "+2 HP/sec healed per buy." },
  { id: "markMult", node: "towers.aoe.heal.mark", name: "Crit mark multiplier", desc: "+0.5× crit damage on marked enemies per buy." },
  { id: "troopArmor", node: "towers.aoe.heal.armor", name: "Troop armor", desc: "+5% damage reduction for troops in radius per buy." },
  // Full share overrides the fraction to 100%, making this item dead weight
  // once Full share is owned.
  { id: "chainShare", node: "towers.aoe.chain", name: "Chain share", desc: "+5% shared chain damage per buy.", hideIf: (g) => has(g, "towers.aoe.chain.full") },
  { id: "chainSlow", node: "towers.aoe.chain.slow", name: "Chain death slow", desc: "+2% slow per stack, per buy." },
  // Troops
  { id: "mergePower", node: "troops.bar.merge", name: "Merge power", desc: "+0.1× merge damage multiplier per buy (HP scales along)." },
  { id: "burstDmg", node: "troops.bar.merge.burst", name: "Merge burst damage", desc: "+4 burst damage per merge tier, per buy." },
  { id: "sacCur", node: "troops.bar.sac.cur", name: "Blood money", desc: "+1 currency per friendly-killed troop, per buy." },
  { id: "poolDps", node: "troops.bar.sac.pool", name: "Pool damage", desc: "+3 damage-pool dps per buy." },
  { id: "stunDur", node: "troops.health.stun", name: "Stun duration", desc: "+0.25s stun duration per buy." },
  { id: "aggroHp", node: "troops.health.aggro", name: "Aggro HP", desc: "+0.2× aggro HP multiplier per buy." },
  { id: "fastVuln", node: "troops.fast.vuln", name: "Vulnerable damage", desc: "+5% damage taken while marked, per buy." },
  { id: "bombDmg", node: "troops.fast.bomb", name: "Bomb damage", desc: "+10 suicide-bomb damage per buy." },
];
const softenFor = (node: string) =>
  node.startsWith("slots") ? "softenSlots" : node.startsWith("towers") ? "softenTower" : "softenTroop";
const catFor = (node: string): ShopCat =>
  node.startsWith("slots") ? "slots" : node.startsWith("towers") ? "towers" : "troops";
for (const d of NODE_ITEMS) {
  SHOP_ITEMS.push(item(
    d.id, d.name, d.desc, d.cat ?? catFor(d.node), d.soften !== undefined ? d.soften : softenFor(d.node),
    (g) => (has(g, d.node) || (d.orNode !== undefined && has(g, d.orNode))) && !(d.hideIf?.(g) ?? false),
    (g) => { const c = CONFIG.nodeShop[d.id]; const v = c.start + (g.buys[d.id] ?? 0) * c.per;
             return c.per >= 0 ? v >= c.cap : v <= c.cap; },
    () => CONFIG.nodeShop[d.id]
  ));
}

// --- Timer-window purchases: LEVEL POINTS spent inside the currency menu (§4) ---
export function timerTierCost(g: Game): number | null {
  if (g.timerTier >= CONFIG.timer.windowTiers.length - 1) return null;
  return CONFIG.timer.tierPointCosts[g.timerTier];
}

export function buyTimerTier(g: Game): boolean {
  const cost = timerTierCost(g);
  if (cost === null || g.points < cost) return false;
  g.points -= cost;
  g.timerTier++;
  return true;
}

// --- Auto-spin cadence: LEVEL POINTS, same purchase shape as the timer tier. ---
export function autoSpinCost(g: Game): number | null {
  if (g.autoSpinTier >= CONFIG.timer.autoSpinCadences.length - 1) return null;
  return CONFIG.timer.autoSpinPointCosts[g.autoSpinTier];
}

export function buyAutoSpinTier(g: Game): boolean {
  const cost = autoSpinCost(g);
  if (cost === null || g.points < cost) return false;
  g.points -= cost;
  g.autoSpinTier++;
  g.autoSpinCd = Math.min(g.autoSpinCd, CONFIG.timer.autoSpinCadences[g.autoSpinTier]);
  return true;
}

// Helpers for economy math used across systems.
export function resourceGenMult(g: Game): number {
  if (CONFIG.economy.resourceGenMode !== "multiplier") return 1;
  return Math.pow(CONFIG.economy.resourceGenMultPerBuy, g.buys["resourceGen"] ?? 0);
}

/** Meta profit tiers compound over every currency income source. */
export function incomeMult(g: Game): number {
  return Math.pow(1 + CONFIG.meta.upgrades.metaProfit.per, g.meta.tiers["metaProfit"] ?? 0);
}

export function currencyCyclePayout(g: Game): number {
  // The cash slot symbol pays "a full currency-cycle payout" (§ slots.r15.cash),
  // so streak amplifies it too — deliberate, consistent, keep it.
  const streakMult = 1 + Math.min(g.streak * CONFIG.economy.streakProfitPer, CONFIG.economy.streakProfitCap);
  return CONFIG.timer.currencyPerCycle * resourceGenMult(g) * streakMult * incomeMult(g);
}

export function towerRangeMult(g: Game): number {
  return 1 + (g.buys["towerRange"] ?? 0) * CONFIG.shop.towerRange.per;
}

export function towerRateMult(g: Game): number {
  return 1 + (g.buys["towerRate"] ?? 0) * CONFIG.shop.towerRate.per;
}
