// Level-point upgrade trees (§4) and the in-game currency shop (§9).
// Every node must be UNLOCKED with level points, then ACTIVATED with currency.
import { CONFIG } from "./config";
import type { Game } from "./types";
import { addPlusProj, addSpecialSymbol } from "./slots";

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
  N("towers.proj", "towers", 1, "towers.base", null, "🏹", "Projectile tower", "Single-target tower. Placeable once activated."),
  N("towers.proj.crit", "towers", 2, "towers.proj", null, "🎯", "Projectile: Crit", "Chance to crit; projectiles ricochet 3 times."),
  N("towers.proj.crit.exec", "towers", 3, "towers.proj.crit", null, "🗡️", "Execute", "Instantly kill enemies at 10% HP."),
  N("towers.proj.crit.share", "towers", 3, "towers.proj.crit", null, "📡", "Share range", "All towers gain bonus range while this tower is placed."),
  N("towers.proj.heavy", "towers", 2, "towers.proj", null, "🔨", "Projectile: Heavy", "Huge single-target damage, low fire rate."),
  N("towers.proj.heavy.boulder", "towers", 3, "towers.proj.heavy", null, "🪨", "Friendly boulder", "Periodically rolls a piercing boulder up the path. Grinds against enemy boulders. Crushes your troops."),
  N("towers.proj.heavy.vuln", "towers", 3, "towers.proj.heavy", null, "💉", "Shot vulnerability", "Hits add stacks increasing damage taken (pool shared with the slot version)."),
  N("towers.aoe", "towers", 1, "towers.base", null, "🌀", "AoE tower", "Pulses damage around itself. Placeable once activated."),
  N("towers.aoe.heal", "towers", 2, "towers.aoe", null, "💚", "AoE: Healer", "Heals troops in radius instead of attacking."),
  N("towers.aoe.heal.mark", "towers", 3, "towers.aoe.heal", null, "✴️", "Crit marks", "Troop attacks in radius mark enemies for 3× crit damage."),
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
  N("troops.fast.vuln", "troops", 3, "troops.fast", "troops.f2", "🏷️", "Vulnerable mark", "Marks targets: +20% damage taken, 100% crit rate against them."),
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

export const nodePointCost = (n: TreeNode) => (n.depth === 0 ? 1 : n.depth);

export function nodeCurrencyCost(n: TreeNode): number {
  const arr = CONFIG.activation[n.system];
  return arr[Math.min(n.depth, arr.length - 1)];
}

/** Gameplay checks use this: a node only has an effect once activated. */
export const has = (g: Game, id: string) => g.activated.has(id);

export type NodeStatus = "active" | "unlocked" | "available" | "locked";

export function nodeStatus(g: Game, id: string): NodeStatus {
  if (g.activated.has(id)) return "active";
  if (g.unlocked.has(id)) return "unlocked";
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

export function activateNode(g: Game, id: string): boolean {
  const n = NODE_MAP.get(id);
  if (!n || nodeStatus(g, id) !== "unlocked") return false;
  const cost = nodeCurrencyCost(n);
  if (g.currency < cost) return false;
  g.currency -= cost;
  g.activated.add(id);
  return true;
}

// ---------------------------------------------------------------------------
// In-game currency shop (repeatable upgrades, geometric cost curves that meta
// upgrades can soften).
// ---------------------------------------------------------------------------

export interface ShopItem {
  id: string;
  name: string;
  desc: string;
  soften: string | null; // meta tier key softening this curve
  visible: (g: Game) => boolean;
  maxed: (g: Game) => boolean;
  cost: (g: Game) => number;
  buy: (g: Game) => void;
}

function curveCost(g: Game, id: string, base: number, growth: number, soften: string | null): number {
  const count = g.buys[id] ?? 0;
  let gr = growth;
  if (soften) {
    const tier = g.meta.tiers[soften] ?? 0;
    const per = (CONFIG.meta.upgrades as any)[soften]?.per ?? 0;
    gr = Math.max(CONFIG.meta.minCostGrowth, growth - tier * per);
  }
  return Math.round(base * Math.pow(gr, count));
}

const item = (
  id: string,
  name: string,
  desc: string,
  soften: string | null,
  visible: (g: Game) => boolean,
  maxed: (g: Game) => boolean,
  cfg: () => { base: number; growth: number },
  effect?: (g: Game) => void
): ShopItem => ({
  id,
  name,
  desc,
  soften,
  visible,
  maxed,
  cost: (g) => curveCost(g, id, cfg().base, cfg().growth, soften),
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

export const SHOP_ITEMS: ShopItem[] = [
  item("resourceGen", "Resource generation", "Increases currency income.", "softenProfit", always, never, () => CONFIG.shop.resourceGen),
  item("baseHp", "Base health", `+HP to the base (also heals).`, null, always, never, () => CONFIG.shop.baseHp, (g) => {
    g.baseMaxHp += CONFIG.shop.baseHp.hpPerBuy;
    g.baseHp += CONFIG.shop.baseHp.hpPerBuy;
  }),
  item("towerRange", "Range", "All towers and the base gain +10% range.", "softenTower", towersOn, never, () => CONFIG.shop.towerRange),
  item("towerRate", "Fire rate", "All towers and the base fire +10% faster.", "softenTower", towersOn, never, () => CONFIG.shop.towerRate),
  item("slotProj", "+1 projectile", "A random number symbol fires +1 projectile (1–5 pool: chance to hit twice).", "softenSlots", slotsOn, never, () => CONFIG.shop.slotProj, (g) => addPlusProj(g)),
  item("slotSpecial", "Special symbol", "A special symbol replaces a random number.", "softenSlots", slotsOn, never, () => CONFIG.shop.slotSpecial, (g) => addSpecialSymbol(g)),
  item(
    "slotReel", "More reels", "Adds a reel (max 5).", "softenSlots", slotsOn,
    (g) => g.slots.reels.length >= CONFIG.shop.slotReel.max,
    () => CONFIG.shop.slotReel,
    (g) => { if (g.slots.reels.length < CONFIG.shop.slotReel.max) g.slots.reels.push({ symbol: "?", stopped: true }); }
  ),
  item(
    "slotRespin", "Free respin", "+6% chance a spin immediately fires a bonus spin.", "softenSlots", slotsOn,
    (g) => (g.buys["slotRespin"] ?? 0) * CONFIG.shop.slotRespin.per >= CONFIG.shop.slotRespin.cap,
    () => CONFIG.shop.slotRespin
  ),
  item(
    "troopSpawn2", "Double spawn", "Chance spend-to-spawn spawns 2.", "softenTroop",
    (g) => troopsOn(g) && (has(g, "troops.health") || has(g, "troops.fast")),
    (g) => (g.buys["troopSpawn2"] ?? 0) * CONFIG.shop.troopSpawn2.per >= CONFIG.shop.troopSpawn2.cap,
    () => CONFIG.shop.troopSpawn2
  ),
  item(
    "troopSpawn5", "Barracks surge", "Chance the barracks spawns 5.", "softenTroop", troopsOn,
    (g) => (g.buys["troopSpawn5"] ?? 0) * CONFIG.shop.troopSpawn5.per >= CONFIG.shop.troopSpawn5.cap,
    () => CONFIG.shop.troopSpawn5
  ),
];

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

// Helpers for economy math used across systems.
export function resourceGenMult(g: Game): number {
  if (CONFIG.economy.resourceGenMode !== "multiplier") return 1;
  return 1 + (g.buys["resourceGen"] ?? 0) * CONFIG.economy.resourceGenPerBuy;
}

export function currencyCyclePayout(g: Game): number {
  return CONFIG.timer.currencyPerCycle * resourceGenMult(g);
}

export function towerRangeMult(g: Game): number {
  let m = 1 + (g.buys["towerRange"] ?? 0) * CONFIG.shop.towerRange.per;
  if (g.towers.some((t) => t && t.variant === "towers.proj.crit.share" && has(g, "towers.proj.crit.share")))
    m *= 1 + CONFIG.towers.shareRangeBonus;
  return m;
}

export function towerRateMult(g: Game): number {
  return 1 + (g.buys["towerRate"] ?? 0) * CONFIG.shop.towerRate.per;
}
