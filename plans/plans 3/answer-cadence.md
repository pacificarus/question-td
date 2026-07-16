# Deterministic answer cadence: barracks buildings + slot auto-spin tiers

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/troops.ts`, `src/slots.ts`, `src/question.ts`,
`src/upgrades.ts`, `src/ui.ts`, `src/types.ts`, `src/game.ts`, `src/config.ts`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

**Ordering:** written against the post–`no-activation` codebase (`has()` = unlocked),
but every gate below uses `has(g, id)`, so it also applies cleanly before those
plans. If run before them, one collision: they may not exist yet — skip nothing,
everything here is self-contained.

## Problem / design intent

Barracks currently spawns a troop on EVERY correct answer from the moment
`troops.bar` is owned — full power instantly, nothing to look forward to.

New model, and the key design rule: **cadence is deterministic, never chance-based**
— the player must be able to see "next troop in 2 answers" and feel the step from
"every 5" to "every 4" as a concrete purchased improvement:

- **Barracks is a building.** Owning the `troops.bar` node grants building #1.
  More buildings are bought with currency. Each building spawns 1 troop every time
  the shared cadence counter fires — 2 buildings = 2 troops per fire.
- **Cadence starts at every 5th correct answer** and is bought down (5 → 4 → 3 → 2 → 1)
  with currency.
- **Slots get the same mechanic via LEVEL POINTS**: a sequential point purchase in
  the Upgrades panel (next to the existing "Shorter question timer" row) adds an
  auto-spin every Nth correct answer — independent of the payout toggle, so it
  stacks with currency payouts. Tier 1 = every 5 answers, tier 4 = every 2.
- **Anticipation UI**: both counters are always visible and tick down per answer.

Deliberate choice: wrong answers do NOT reset the cadence counters (only the streak
resets — the wasted cycle is already the penalty). If playtesting wants the harsher
"in a row" rule, it's a one-line change in `onCorrectAnswer` — leave a comment
saying so.

## Tasks

### 1. `src/config.ts`
- Under `troops`, add:
  ```ts
  barracks: {
    cadenceStart: 5, // troops spawn every Nth correct answer
    cadenceMin: 1,
    maxBuildings: 4, // total, including the free one from the node unlock
  },
  ```
- Under `shop`, add:
  ```ts
  barracksBuilding: { base: 35, growth: 1.8 }, // buildings 2..maxBuildings
  barracksCadence: { base: 30, growth: 1.9 }, // -1 answer per buy, floor cadenceMin
  ```
- Under `timer`, add:
  ```ts
  autoSpinCadences: [5, 4, 3, 2], // tier 1..4; tier 0 = no auto-spin
  autoSpinPointCosts: [1, 2, 3, 4], // sequential, like tierPointCosts
  ```

### 2. State (`src/types.ts`, `src/game.ts`)
- `Game` gains: `barracksCd: number` (answers until next barracks fire),
  `autoSpinTier: number`, `autoSpinCd: number`.
- `createGame` + `startLevel`: `barracksCd: CONFIG.troops.barracks.cadenceStart`,
  `autoSpinTier: 0`, `autoSpinCd: 0`.

### 3. `src/troops.ts` — barracks as buildings
- `export const barracksCount = (g: Game) =>
    has(g, "troops.bar") ? 1 + (g.buys["barracksBuilding"] ?? 0) : 0;`
- `export const barracksCadence = (g: Game) =>
    Math.max(CONFIG.troops.barracks.cadenceMin,
             CONFIG.troops.barracks.cadenceStart - (g.buys["barracksCadence"] ?? 0));`
- Replace `barracksSpawn` with `barracksAnswerTick(g)`:
  - `if (barracksCount(g) === 0) return;`
  - `g.barracksCd--; if (g.barracksCd > 0) return;`
  - `g.barracksCd = barracksCadence(g);`
  - For each building: roll the existing `troopSpawn5` surge chance (per building)
    → `makeTroop(g, "basic")` ×5 or ×1.
  - Float text near the base (`BASE_POS` is importable from `./path`; a fixed
    x/y near the barracks spawn point is fine): `+N troops` so the payoff lands
    visibly.
- A cadence buy mid-countdown: clamp in the shop-item effect (Task 5) —
  `g.barracksCd = Math.min(g.barracksCd, barracksCadence(g))` so the improvement is
  felt immediately.

### 4. `src/slots.ts` + `src/question.ts` — auto-spin + wiring
- `src/slots.ts`: `export function autoSpinTick(g: Game): void` — if
  `g.autoSpinTier === 0 || !has(g, "slots.base")` return; `g.autoSpinCd--`; at ≤0:
  `queueSpin(g)`, float "auto-spin!", reset
  `g.autoSpinCd = CONFIG.timer.autoSpinCadences[g.autoSpinTier - 1]`.
- `src/question.ts` `submitAnswer`: replace the `barracksSpawn(g)` call with
  `barracksAnswerTick(g); autoSpinTick(g);` (keep the comment: cadence ticks fire
  on correct answers regardless of the payout toggle; wrong answers deliberately
  don't reset them).

### 5. `src/upgrades.ts` — purchases
- Two currency shop items (after `troopSpawn5`):
  - `barracksBuilding` — "Barracks building": "+1 barracks — each building spawns a
    troop when the cadence fires." Visible `has(g, "troops.bar")`; maxed when
    `barracksCount(g) >= CONFIG.troops.barracks.maxBuildings`; curve from
    `CONFIG.shop.barracksBuilding`; soften `softenTroop`.
  - `barracksCadence` — "Barracks drill": "Barracks fire 1 answer sooner (every
    5 → 4 → …)." Visible `has(g, "troops.bar")`; maxed when
    `barracksCadence(g) <= cadenceMin`; effect: the `barracksCd` clamp from Task 3.
    Soften `softenTroop`. (Import the two helpers from `./troops` — troops.ts
    already imports `has` from upgrades, so instead define both helpers in
    `upgrades.ts` and have troops.ts import them from there, avoiding the cycle.
    upgrades.ts must not import troops.ts.)
- Point purchase, mirroring `timerTierCost`/`buyTimerTier`:
  ```ts
  export function autoSpinCost(g: Game): number | null; // null when maxed
  export function buyAutoSpinTier(g: Game): boolean;    // points -= cost; tier++; autoSpinCd = new cadence (or min-clamp if already counting)
  ```

### 6. `src/ui.ts` — point row + anticipation UI
- `buildShopPanel`: below the "Shorter question timer" block, an "Auto-spin" row
  built the same way, shown only when `has(g, "slots.base")` — desc reads
  `off → every 5 answers` / `every 5 → every 4` etc.; button charges points via
  `buyAutoSpinTier`. Rebuild trigger: extend `shopSig(g)` to append
  `has(g, "slots.base")` so the row appears when Slots is unlocked mid-panel.
- Anticipation indicators (`refreshUI`):
  - Spawn row (or a small line directly under it): when `barracksCount(g) > 0`,
    show `🏕️ ×{count} — next troop{s} in {g.barracksCd} answer{s}`; give it a
    highlight class when `barracksCd === 1` ("one more!").
  - Slot info line (`slot-box .slot-info`): when `autoSpinTier > 0`, append
    ` · auto-spin in {g.autoSpinCd}`.

### 7. Docs
- `COMPONENTS.md`: `src/troops.ts` row (barracks = buildings on a deterministic
  answer cadence) and `src/question.ts` row (correct answers tick cadence counters).

## Constraints
- **No randomness in cadence.** The `troopSpawn5`/`troopSpawn2` surge chances are
  pre-existing bonuses layered on top and stay as-is.
- The payout toggle behavior in `updateQuestion` is untouched — auto-spin is
  additive, not a replacement for toggle-to-spin.
- No `CONFIG_VERSION` bump. `npm run build` clean.

## Verification (do all of it)
1. `npm run dev` (Browser pane may be hidden — use `td.*` hooks; answers can be
   submitted by setting the input value + Enter via `javascript_tool`).
2. Unlock Troops → Barracks. Indicator shows `🏕️ ×1 — next troop in 5 answers`.
   Answer correctly 5 times → exactly 1 troop spawns on the 5th, counter resets
   to 5. A wrong answer in between does NOT reset the countdown (streak does).
3. Buy "Barracks drill" → indicator immediately shows the shorter countdown;
   spawns now every 4. Buy to floor → MAX at every 1.
4. Buy "Barracks building" ×2 → next fire spawns 3 troops (one float `+3 troops`);
   MAX at 4 buildings total.
5. Slots: before unlocking Slots, no Auto-spin row. Unlock Slots → row appears;
   buy tier 1 (1 pt) → with toggle on **Currency**, every 5th correct answer still
   queues a spin AND the currency payout keeps flowing. `slot-info` shows the
   countdown. Tier 2 costs 2 pts → every 4.
6. `startLevel` reset: die or win → next level starts tier 0, ×1 barracks (if
   re-unlocked), counters full.
7. `npm run build` clean.
