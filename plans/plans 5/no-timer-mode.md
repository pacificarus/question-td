# No-timer mode (playtest toggle) + "Quick thinker" speed-bonus upgrade

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/question.ts`, `src/config.ts`, `src/ui.ts`,
`src/upgrades.ts`, `src/types.ts`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

## Problem / design intent

The question timer is the game's pacing spine, but some players want (or need) to
play without it. Two coupled features:

1. **`CONFIG.timer.timerEnabled` toggle** (edited live from the playtest menu —
   booleans already render there; filter "timerEnabled"). When OFF:
   - No cycle countdown: the player takes as long as they want per question.
   - A correct answer pays out IMMEDIATELY (currency or spin per the toggle) and
     the next question appears at once — no waiting for a ring that no longer exists.
   - Timer-related upgrades disappear: the "Shorter question timer" point row and
     the "Quick payout" (`answerHaste`) currency item.
   - Everything answer-count-based is untouched: barracks cadence, auto-spin
     cadence, streak, streak-profit.
2. **New repeatable currency item "Quick thinker" (`fastBonus`)**: answering faster
   pays more — up to +10% payout per buy at an instant answer, scaling linearly
   down to +0% at the reference time. Works in BOTH modes (with the timer on, the
   reference is the current window; with it off, a fixed `refSec`). This keeps a
   skill-speed incentive alive even in no-timer mode — squeeze by choice.

## Tasks

### 1. `src/config.ts`
- `timer`: add `timerEnabled: true` at the top of the section (comment: playtest
  toggle — false = untimed questions, instant payout on correct, timer upgrades
  hidden).
- `shop`: add `fastBonus: { base: 30, growth: 1.5, per: 0.10, refSec: 5 }`
  (comment: +per×buys payout at an instant answer, linearly less until
  ref time; ref = current window when the timer is on, refSec when off).

### 2. `src/types.ts`
- `QuestionState`: add `speedFrac: number` — 0..1 speed of the last correct answer
  (1 = instant), captured at submit time so the cycle-end payout can use it.
  Initialize `speedFrac: 0` in `createGame`'s question literal.

### 3. `src/question.ts` — the core rewiring
- Extract the payout into a helper used by both paths (module-local):
  ```ts
  function payoutCycle(g: Game): void {
    if (g.toggle === "spin" && has(g, "slots.base")) { queueSpin(g); return; }
    const fast = 1 + (g.buys["fastBonus"] ?? 0) * CONFIG.shop.fastBonus.per * g.question.speedFrac;
    g.currency += currencyCyclePayout(g) * fast;
  }
  ```
  (Deliberate: the fast bonus applies to currency payouts only — spin-toggle
  cycles queue a spin and get no bonus; note it in a comment. It also deliberately
  does NOT touch the cash slot symbol, which calls `currencyCyclePayout` on its
  own during spins.)
- `updateQuestion`: keep `wrongFlash` decay and `q.elapsed += dt` unconditionally
  (elapsed measures answer speed in both modes), but the whole
  `if (q.elapsed >= q.window)` completion block runs only when
  `CONFIG.timer.timerEnabled`; its payout line becomes `payoutCycle(g)`.
- `submitAnswer`, correct branch, in this order:
  1. `q.answered = true;`
  2. Capture speed BEFORE the haste skip mutates elapsed:
     `const ref = CONFIG.timer.timerEnabled ? q.window : CONFIG.shop.fastBonus.refSec;`
     `q.speedFrac = Math.max(0, 1 - q.elapsed / ref);`
  3. The existing `answerHaste` skip — only when `CONFIG.timer.timerEnabled`
     (it's meaningless untimed).
  4. streak++, cadence ticks (unchanged).
  5. NEW: `if (!CONFIG.timer.timerEnabled) { payoutCycle(g); newQuestion(g); }`
     (instant payout + next question; `newQuestion` resets `answered`, so the
     "locked" state never occurs untimed — correct).

### 4. `src/upgrades.ts`
- New shop item after `answerHaste`:
  `item("fastBonus", "Quick thinker", "Answering faster pays more — up to +10% per buy at an instant answer.", "economy", "softenProfit", always, never, () => CONFIG.shop.fastBonus)`.
- `answerHaste` item: change its `visible` from `always` to
  `() => CONFIG.timer.timerEnabled`.

### 5. `src/ui.ts`
- `buildShopPanel`: wrap the "Shorter question timer" row block in
  `if (CONFIG.timer.timerEnabled) { ... }` (the auto-spin row stays — it's
  answer-count based). Adjust the "Level points" badge count to skip the timer
  row when disabled.
- `shopSig`: append `(CONFIG.timer.timerEnabled ? "1" : "0")` so flipping the
  playtest toggle rebuilds the panel (this also re-evaluates `answerHaste`'s
  visibility, which sits in the item bitmap already).
- `refreshUI` ring block: when `!CONFIG.timer.timerEnabled` — dashoffset for
  frac 0 (empty ring), `ring-time` shows `∞`, ring class keeps the
  correct/wrong flash classes (they still communicate).
- Submit feedback in `initUI`'s `submit()`: correct message becomes conditional —
  timer on: existing "✓ correct — payout when the ring completes"; timer off:
  "✓ correct — paid out". (The "already answered" branch stays; it's unreachable
  untimed but harmless.)

### 6. Docs
- `COMPONENTS.md`: `src/question.ts` row — note the untimed mode + instant payout
  path.

## Constraints
- Flipping `timerEnabled` mid-run must not crash or soft-lock: an in-flight
  answered cycle (timer on → off) simply never completes via the timer path; the
  next correct answer flows through the instant path. Points already spent on
  timer tiers stay spent (playtest tool — acceptable; note it).
- No `CONFIG_VERSION` bump. `npm run build` clean.

## Verification (do all of it)
1. `npm run dev` (Browser pane may be hidden — use `td.*` hooks / `javascript_tool`).
2. Timer ON baseline: buy "Quick thinker" ×2, answer instantly → cycle pays
   ~12 × 1.2; answer at the last second → ~12 × 1.0. `td.state().question.speedFrac`
   confirms capture.
3. Playtest menu → filter "timerEnabled" → set false. Ring empties and shows ∞;
   a correct answer pays instantly and a new question appears immediately; wrong
   answers still flash (and reveal, if the QoL plan is applied).
4. Timer OFF: shop's Level-points section has no "Shorter question timer" row;
   "Quick payout" is gone from Economy; "Quick thinker" remains and still scales
   with speed (answer within ~1s vs. after 10s — compare payouts; after refSec=5s
   the bonus is 0).
5. Auto-spin and barracks cadence still fire every Nth correct answer untimed;
   streak profit still applies.
6. Flip back to true mid-run → ring resumes on the next question, timer rows
   return (panel rebuilds via shopSig).
7. `npm run build` clean.
