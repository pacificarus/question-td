// Shared type definitions. The Game object lives here so systems can import
// it without circular type dependencies.

export type SourceTag = "slot" | "tower" | "troop" | "base";
export type PayoutToggle = "currency" | "spin";

export type EnemyEffect =
  | "shieldSlot"
  | "shieldTroop"
  | "shieldTower"
  | "fast"
  | "split"
  | "tank"
  | "healer"
  | "highDamage"
  | "ranged"
  | "boulder"
  | "turret"
  | "turretForm"; // turretForm is the deployed body, internal only (never drafted/rolled)

export interface Enemy {
  id: number;
  dead: boolean;
  effects: EnemyEffect[];
  hp: number;
  maxHp: number;
  radius: number;
  speed: number; // base speed before slows
  d: number; // distance along path (base is at the end)
  lane: number; // invisible parallel lane (rendering/position only)
  x: number;
  y: number;
  state: "walk" | "fight" | "base";
  atkCd: number;
  dmg: number;
  slowStacks: number;
  slowT: number;
  dots: { dps: number; t: number }[];
  vulnStacks: number; // consecutive-shot vulnerability (§11 shared pool)
  fastMarkT: number; // fast-troop Vulnerable mark
  critMarkT: number; // healer-tower crit mark
  chainId: number; // 0 = unchained
  splitDepth: number;
  healCd: number;
  blockedBy: number | null; // troop id
  standoffWith: number | null; // friendly boulder projectile id
}

export type TroopKind = "basic" | "health" | "fast" | "wizard";

export interface Troop {
  id: number;
  kind: TroopKind;
  hp: number;
  maxHp: number;
  dmg: number;
  atkInterval: number;
  atkCd: number;
  speed: number;
  d: number; // distance along path; troops walk from base end toward spawn
  lane: number; // invisible parallel lane (rendering/position only)
  x: number;
  y: number;
  mergeLevel: number;
  engagedWith: number | null; // enemy id
  struckFirst: boolean;
}

export type TowerVariant = string; // node id of the deepest chosen tree node, or 'proj'/'aoe' base

export interface TowerInstance {
  slot: number;
  type: "proj" | "aoe";
  variant: string; // deepest node id; ancestors implied
  fireCd: number;
  boulderCd: number;
}

export interface Projectile {
  id: number;
  kind: "bullet" | "fboulder";
  x: number;
  y: number;
  speed: number;
  dmg: number;
  source: SourceTag;
  targetId: number | null;
  aoe: number; // splash radius, 0 = none
  bouncesLeft: number;
  bounceCount: number; // successive bounces so far (damage growth)
  critChance: number;
  critMult: number;
  applyDot: boolean;
  addVuln: boolean;
  execute: boolean;
  cashVolley: boolean; // kills grant money-icon income
  splitOnHit: boolean; // slot symbol 14
  chainType: "none" | "partial" | "full"; // AoE tower chain behavior
  delay: number; // volley stagger before the projectile goes live
  hitIds: number[]; // for pierce (friendly boulder)
  sizeHp: number; // friendly boulder size (grows on troop crush)
  d: number; // friendly boulder path position
  dead: boolean;
}

export interface DamagePool {
  x: number;
  y: number;
  t: number;
  dps: number;
  radius: number;
}

export interface QuestionState {
  a: number;
  b: number;
  elapsed: number; // seconds into current cycle
  window: number; // current cycle window
  answered: boolean; // correct answer locked in this cycle
  wrongFlash: number; // seconds remaining of failure flash
  reveal: string; // display string for the last missed question ("" when none)
  speedFrac: number; // 0..1 speed of the last correct answer (1 = instant), captured at submit time
}

export interface SlotReel {
  symbol: string; // final symbol for this spin
  stopped: boolean;
}

export interface SlotState {
  spinning: boolean;
  reels: SlotReel[];
  spinT: number; // time into current spin
  lastSymbols: string[];
  lastJackpot: number; // match count of last spin (for UI)
  queue: number; // queued spins (respins etc.)
  plusProj: Record<string, number>; // symbol -> extra projectiles
}

export interface DraftOffer {
  options: EnemyEffect[];
  t: number; // countdown to auto-pick
  ordinal: number; // which draft this is (for points, already granted)
}

export interface MetaState {
  currency: number;
  tiers: Record<string, number>;
  level: number; // current level progress (1..10)
}

export interface FloatText {
  x: number;
  y: number;
  t: number;
  text: string;
  color: string;
}

export interface Game {
  phase: "combat" | "meta" | "victory";
  paused: boolean; // skill tree open — simulation halted, rendering/UI keep running
  level: number;
  time: number; // seconds into level
  duration: number;
  spawnerStopped: boolean;
  baseHp: number;
  baseMaxHp: number;
  baseFireCd: number;
  currency: number;
  points: number;
  kills: number;
  toggle: PayoutToggle;
  streak: number; // consecutive correct answers
  question: QuestionState;
  timerTier: number; // 0..4
  barracksCd: number; // correct answers remaining until barracks buildings fire
  autoSpinTier: number; // 0..3, level-point auto-spin cadence tier (tier 0 = free base cadence)
  autoSpinCd: number; // correct answers remaining until the next auto-spin
  slots: SlotState;
  unlocked: Set<string>; // level-point path unlocks (unlock = effect on)
  buys: Record<string, number>; // repeatable shop purchase counts
  draftPool: EnemyEffect[];
  draftsDone: number;
  draftOffer: DraftOffer | null;
  spawnCd: number;
  enemies: Enemy[];
  troops: Troop[];
  projectiles: Projectile[];
  pools: DamagePool[];
  towers: (TowerInstance | null)[];
  chains: Map<number, { t: number; members: number[] }>;
  floats: FloatText[];
  rings: { x: number; y: number; maxR: number; t: number; dur: number }[]; // AoE tower ring-pulse visuals
  meta: MetaState;
  lastOutcome: string; // message for the meta screen
  trickleAcc: number;
}
