# QoL & economy floor: wrong-answer reveal, passive income, remove Special symbol

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/question.ts`, `src/ui.ts`, `src/game.ts`,
`src/config.ts`, `src/slots.ts`, `src/upgrades.ts`, `src/types.ts`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

Three small independent changes bundled. Do them in order; none depends on another.

## A. Wrong answer reveals the correct answer

A miss currently just flashes "✗ wrong — new question". Weaker players never learn
what the answer was, which turns misses into pure frustration instead of teaching.

- `src/types.ts` `QuestionState`: add `reveal: string` — the display string for the
  last missed question ("" when none).
- `src/game.ts` `createGame`: add `reveal: ""` to the `question: {...}` literal.
  (`newQuestion` builds fields individually and must NOT touch `reveal` — see order
  below.)
- `src/question.ts` `submitAnswer`, wrong branch: capture BEFORE `newQuestion(g)`
  runs, set after:
  ```ts
  const reveal = `${q.a} × ${q.b} = ${q.a * q.b}`;
  g.streak = 0;
  const flash = CONFIG.timer.wrongFlashSec;
  newQuestion(g);
  q.wrongFlash = flash;
  q.reveal = reveal;
  ```
- `src/ui.ts`, the shared `submit()` handler: wrong branch becomes
  `fb.textContent = `✗ wrong — ${g.question.reveal}`;` (color unchanged). The line
  persists until the next submit, which is exactly the read-and-absorb window.

## B. Small passive income per second

Players who can't answer quickly starve completely. A small flat trickle cushions
them without touching the skill ceiling — deliberately NOT scaled by resource
generation, streaks, or meta profit multipliers: it's a floor, not a scaling path
(leave a comment saying exactly that).

- `src/config.ts` `economy`: add `baseIncomePerSec: 0.5` (30$/min — roughly two
  extra cycle payouts over a 5-minute level).
- `src/game.ts` `updateGame`: restructure the existing trickle block (which
  currently only runs in `resourceGenMode === "trickle"`) so the accumulator always
  runs:
  ```ts
  let perSec = CONFIG.economy.baseIncomePerSec; // flat floor for struggling players
  if (CONFIG.economy.resourceGenMode === "trickle") {
    perSec += (g.buys["resourceGen"] ?? 0) * CONFIG.economy.resourceGenTricklePerBuy;
  }
  g.trickleAcc += perSec * dt;
  ```
  (whole-number payout part of the block is unchanged).

## C. Remove the "Special symbol" slot upgrade

The `slotSpecial` shop item (a special symbol replaces a random number) is being
cut. Remove the purchase path AND its dead state:

- `src/upgrades.ts`: delete the `slotSpecial` item from `SHOP_ITEMS`; drop
  `addSpecialSymbol` from the `./slots` import (keep `addPlusProj`).
- `src/config.ts`: delete `shop.slotSpecial`.
- `src/slots.ts`: delete `addSpecialSymbol` and `branchSpecial`; in `reelPool`,
  delete the `if (g.slots.specialReplaced.includes(sym)) return branchSpecial(g);`
  line.
- `src/types.ts` `SlotState`: remove `specialReplaced`; `src/game.ts`: remove the
  field from BOTH slots-state literals (createGame and startLevel).
- The `"W"` wild handling (jackpot wild counting in `resolveSpin`, the `sym === "W"`
  fire branch, the wild check in the `src/ui.ts` reel-jackpot highlight) becomes
  unreachable but stays — add one comment at the `resolveSpin` wild counter: wilds
  are currently unreachable (Special symbol removed); kept for future symbols.
- Sweep: `grep -rn "specialReplaced\|slotSpecial\|addSpecialSymbol" src/` → zero hits.

## Docs
- `COMPONENTS.md`: `src/slots.ts` row — drop the `addSpecialSymbol` mention.

## Constraints
- No `CONFIG_VERSION` bump (saves only store meta progress). `npm run build` clean.

## Verification (do all of it)
1. `npm run dev` (Browser pane may be hidden — use `td.*` hooks / `javascript_tool`).
2. **A**: answer wrongly (e.g. type 1) → feedback reads `✗ wrong — 7 × 8 = 56` with
   the actual question that was missed; next correct answer replaces the line.
3. **B**: stand idle with 0 upgrades → currency climbs ~1$ every 2s
   (`td.state().currency`). Buying Resource generation does NOT change the idle
   rate (multiplier mode multiplies payouts, not the floor).
4. **C**: Slots unlocked → shop's Slots section has no "Special symbol" row; buy
   several "+1 projectile" and reels never show D/$/R/W via replacement; existing
   branch symbols (DoT 2, cash 1, rico 11–15) still appear per their nodes.
5. `npm run build` clean; grep sweep from C passes.
