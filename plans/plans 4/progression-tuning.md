# Progression tuning: per-level points, compounding profit, payout haste, streak profit, free auto-spin

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/config.ts`, `src/game.ts`, `src/upgrades.ts`,
`src/question.ts`, `src/slots.ts`, `src/ui.ts`, `src/types.ts`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

Five small, independent progression changes bundled because each is a few lines.
Do them in order; none depends on another.

## A. Starting level points scale with the level

Later levels currently start with the same 1 point as level 1
(`CONFIG.level.startingPoints`, used at `src/game.ts:72`), so deep runs open with
a starvation phase that no longer teaches anything. Level N should start with N
points — the release that matches the level's bigger squeeze.

- `src/config.ts`: replace `startingPoints: 1` with `pointsPerLevel: 1` and update
  the comment: level N starts with `N * pointsPerLevel` points (drafts still grant
  more mid-level).
- `src/game.ts` `startLevel`: `g.points = CONFIG.level.startingPoints` →
  `g.points = g.level * CONFIG.level.pointsPerLevel`.
- Grep `startingPoints` — no other references may remain.

## B. Profit upgrade becomes multiplicative ×1.2

`resourceGenMult` (`src/upgrades.ts`) is additive: `1 + buys * 0.25`. Wanted:
each "Resource generation" buy multiplies income by 1.2 (compounding).

- `src/config.ts` `economy`: replace `resourceGenPerBuy: 0.25` with
  `resourceGenMultPerBuy: 1.2` (comment: compounding ×1.2 per buy, multiplier mode).
- `src/upgrades.ts` `resourceGenMult`: return
  `Math.pow(CONFIG.economy.resourceGenMultPerBuy, g.buys["resourceGen"] ?? 0)`.
- Shop item desc (`resourceGen` in `SHOP_ITEMS`): "×1.2 currency income per buy
  (compounding)."
- The trickle mode branch and `resourceGenTricklePerBuy` stay untouched.

## C. New currency upgrade: correct answers skip 0.25s of the timer

The payout only fires when the ring completes — answering early is pure waiting.
New repeatable economy item: each buy makes a correct answer immediately skip
0.25s of the remaining cycle, so payouts (and spin-toggle spins) arrive sooner.

- `src/config.ts` `shop`: `answerHaste: { base: 25, growth: 1.5, per: 0.25, capSec: 2.5 }`
  (capSec caps the total skip — min timer window is 5s, so the skip can never
  cover more than half of it).
- `src/upgrades.ts` `SHOP_ITEMS`: `item("answerHaste", "Quick payout",
  "Correct answers skip 0.25s of the timer per buy (payout lands sooner).",
  "economy", "softenProfit", always, maxed-when-buys*per >= capSec,
  () => CONFIG.shop.answerHaste)`.
- `src/question.ts` `submitAnswer`, correct branch (right after `q.answered = true`):
  ```ts
  const skip = Math.min((g.buys["answerHaste"] ?? 0) * CONFIG.shop.answerHaste.per, CONFIG.shop.answerHaste.capSec);
  if (skip > 0) q.elapsed = Math.min(q.window, q.elapsed + skip);
  ```
  (Jumping `elapsed` to `window` just means `updateQuestion` pays out next frame —
  no other handling needed; the ring visibly jumps forward, which IS the feedback.)

## D. Streak boosts question profit

The streak currently only feeds the slots streak node. It should also scale the
currency-cycle payout so holding a streak is an economy squeeze in itself.

- `src/config.ts` `economy`: add `streakProfitPer: 0.03, streakProfitCap: 0.6`
  (+3% per consecutive correct answer, capped at +60%).
- `src/upgrades.ts` `currencyCyclePayout`: multiply by
  `1 + Math.min(g.streak * CONFIG.economy.streakProfitPer, CONFIG.economy.streakProfitCap)`.
  Deliberate consequence (note in a comment): the cash slot symbol pays "a full
  currency-cycle payout", so streaks amplify it too — consistent, keep it.
- HUD feedback (`src/ui.ts` `refreshUI`, the streak line): when the bonus is > 0,
  render `streak 7 (+21%$)` — compute from the same config values so the label
  never lies.

## E. Auto-spin no longer costs a point to turn on

Auto-spin currently starts OFF (tier 0) and the first point buy enables it at
every-5. Wanted: as soon as `slots.base` is unlocked, auto-spin runs at every-5
for free; the point tiers only shorten the cadence (5 → 4 → 3 → 2).

- `src/config.ts` `timer`: `autoSpinCadences: [5, 4, 3, 2]` keeps its values but
  the meaning shifts — index = current tier (tier 0 free). `autoSpinPointCosts`
  becomes `[1, 2, 3]` (three upgrade steps). Update both comments.
- `src/slots.ts` `autoSpinTick`: drop the `g.autoSpinTier === 0 ||` early-out
  (keep the `!has(g, "slots.base")` guard); reset uses
  `CONFIG.timer.autoSpinCadences[g.autoSpinTier]` (no `- 1`).
- `src/upgrades.ts`:
  - `autoSpinCost`: maxed when `g.autoSpinTier >= CONFIG.timer.autoSpinCadences.length - 1`;
    otherwise `CONFIG.timer.autoSpinPointCosts[g.autoSpinTier]`.
  - `buyAutoSpinTier`: drop the `wasCounting` logic — the counter is always live
    now: `g.autoSpinTier++;
    g.autoSpinCd = Math.min(g.autoSpinCd, CONFIG.timer.autoSpinCadences[g.autoSpinTier]);`.
- `src/game.ts`: initialize `autoSpinCd: CONFIG.timer.autoSpinCadences[0]` in BOTH
  `createGame` and `startLevel` (currently 0).
- `src/ui.ts` auto-spin shop row: descriptions become
  tier < max ? `every ${cadences[tier]} → every ${cadences[tier + 1]} answers`
  : `every ${cadences[tier]} answers (max)`; slot-info countdown shows whenever the
  slot box is visible (drop the `g.autoSpinTier > 0` condition).
- `src/types.ts`: update the `autoSpinTier` comment (0..3, tier 0 = free base cadence).

## Docs
- `COMPONENTS.md`: no structural changes — only touch it if a row mentions the
  changed semantics (auto-spin tiers, starting points).

## Constraints
- No `CONFIG_VERSION` bump (saves only store meta progress).
- `npm run build` clean.

## Verification (do all of it)
1. `npm run dev` (Browser pane may be hidden — use `td.*` hooks / `javascript_tool`;
   answers can be submitted by setting the input value + dispatching Enter).
2. **A**: start level 1 → 1 point. Set `td.state().meta.level = 3`, die/win, start
   level 3 → 3 points in the skill-tree header.
3. **B**: buy Resource generation twice → cycle payout reads 12 × 1.44 ≈ 17
   (`td.state().currency` delta after a cycle).
4. **C**: buy Quick payout ×2 → a correct answer visibly jumps the ring 0.5s
   forward; MAX appears after 10 buys (2.5s cap).
5. **D**: build a 10-streak → HUD shows `(+30%$)` and a cycle pays 12 × 1.3
   (× any resourceGen mult). A wrong answer resets both streak and bonus.
6. **E**: unlock Slots, buy zero auto-spin tiers → every 5th correct answer queues
   a spin, countdown visible in the slot box. First tier buy costs 1 pt → every 4.
   MAX after the third buy (every 2). `startLevel` resets tier to 0 (every 5).
7. `npm run build` clean.
