# Balance pass: meta profit as the engine, low-DPS path buffs, DPS-priced knee curves

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/config.ts`, `src/upgrades.ts`, `src/meta.ts`,
`src/combat.ts`, `src/troops.ts`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

**Ordering:** run AFTER the other `plans 5` plans (qol-economy, no-timer-mode,
share-range-network) — part 3 touches `curveCost`, which those plans' items flow
through, and the verification assumes their items exist. It still applies without
them; skip any table row whose key doesn't exist yet.

## Design intent (read this before touching numbers)

Three objectives, one arc: the in-run economy should feel **cheap and generous at
the front of every upgrade line** (release — early buys priced at the DPS they
actually add), then hit a **knee where costs outrun in-run income** (squeeze), and
the intended answer to that squeeze is **meta profit investment between runs** —
which compounds, so it matters more the deeper the player goes (enemy HP grows
×1.7/level; income must keep pace or the wall arrives).

1. Meta profit upgrades become the run-to-run engine (new compounding multiplier).
2. Low-DPS paths get buffed — nothing strong gets nerfed.
3. Costs get two-phase "knee" curves: cheap-for-long on low-impact lines (the
   user's example: +1 slot projectile stays cheap for ~8 buys), steep after; the
   post-knee phase is deliberately priced beyond in-run income without meta tiers.

## Part 1 — Meta profit multiplier (`metaProfit`)

- `src/config.ts` `meta.upgrades`: add
  `metaProfit: { base: 25, growth: 1.65, per: 0.2, max: 12 }` — compounding
  ×1.2 income per tier (tier 4 ≈ ×2.1, tier 8 ≈ ×4.3, tier 12 ≈ ×8.9).
- `src/meta.ts` `META_UPGRADES`: add
  `{ id: "metaProfit", name: "Profit multiplier", desc: "×1.2 ALL currency income per tier (compounding). Funds deep runs." }`
  as the FIRST row (it's the headline decision on the meta screen). `metaCost` /
  `buyMeta` are generic — no other code there.
- `src/upgrades.ts`: new helper next to `resourceGenMult`:
  ```ts
  /** Meta profit tiers compound over every currency income source. */
  export function incomeMult(g: Game): number {
    return Math.pow(1 + CONFIG.meta.upgrades.metaProfit.per, g.meta.tiers["metaProfit"] ?? 0);
  }
  ```
- Apply it at every income source EXCEPT the flat passive floor
  (`baseIncomePerSec` stays a floor — comment stays authoritative):
  - `currencyCyclePayout` (upgrades.ts): multiply in — this covers cycle payouts,
    the cash slot symbol, and the fast-answer bonus path automatically.
  - Cash-kill income (`src/combat.ts` `killEnemy`): amount becomes
    `Math.round(upVal(g, "cashKill") * incomeMult(g))` — use the same rounded
    value in the float text.
  - Blood money (`src/troops.ts` `onFriendlyKillBenefits`): same treatment for
    `sacCur`.
- NOT applied to: spend-to-spawn refunds (none exist), meta-currency payouts
  (`attemptPayout` — that's the other currency), the passive floor.

## Part 2 — Buff low-DPS paths (config values only, no code)

Strong lines stay untouched: `ricoBounces`, `nukeDmg`, `slotCrit`, `towerCrit`,
`towerCritBounces`, `execThreshold`, `heavyDmg`, `vulnStack`, `mergePower`.
Apply exactly these changes in `src/config.ts`:

| key | field | old → new |
|---|---|---|
| `nodeShop.slotDotDps` | per / cap | 1 → **2** / 8 → **16** |
| `nodeShop.slotDotStack` | per / cap | 0.15 → **0.3** / 1.2 → **2.4** |
| `nodeShop.slotDotDur` | cap | 12 → **16** |
| `nodeShop.slotAoeRadius` | cap | 52 → **64** |
| `nodeShop.slotMatchAmp` | per / cap | 0.15 → **0.2** / 2.2 → **2.6** |
| `nodeShop.chainShare` | cap | 0.50 → **0.70** |
| `nodeShop.chainSlow` | cap | 0.15 → **0.20** |
| `nodeShop.healRate` | per / cap | 2 → **3** / 16 → **24** |
| `nodeShop.markMult` | cap | 4 → **6** |
| `nodeShop.burstDmg` | per / cap | 4 → **6** / 32 → **48** |
| `nodeShop.poolDps` | per / cap | 3 → **4** / 18 → **28** |
| `nodeShop.bombDmg` | cap | 70 → **110** |
| `slots.dotDurSec` | | 4 → **5** |
| `towers.aoe.dmg` | | 4 → **5** |
| `troops.fast.dmg` | | 5 → **6** |

## Part 3 — Two-phase knee cost curves

### Mechanics (`src/upgrades.ts`)
- Extend `curveCost` to an optional knee: cost =
  `base * growth^min(n, knee) * growth2^max(0, n - knee)` where `knee`/`growth2`
  default to `Infinity`/`growth`. Soften metas subtract from BOTH growths
  (each clamped at `CONFIG.meta.minCostGrowth`). The `item(...)` factory's `cfg`
  type widens to `() => { base; growth; knee?; growth2? }` — the `NODE_ITEMS`
  generator passes `CONFIG.nodeShop[...]` entries through unchanged, so widening
  the `nodeShop` record type (`knee?: number; growth2?: number`) is enough.

### Cost table (`src/config.ts`)
Low-impact lines: cheap flat-ish early phase, hard ramp after the knee. Strong
lines keep their existing steep single-phase curves (no changes).

| key | old base/growth | new |
|---|---|---|
| `shop.slotProj` | 25 / 1.4 | **base 8, growth 1.12, knee 8, growth2 1.65** (8, 9, 10, 11, 13, 14, 16, 18, 20 … then ×1.65 — the user's "+1 stays cheap for a long period") |
| `shop.slotRespin` | 35 / 1.5 | **base 20, growth 1.25, knee 5, growth2 1.7** |
| `nodeShop.slotDotDps` | 20 / 1.6 | **base 10, growth 1.2, knee 6, growth2 1.8** |
| `nodeShop.slotDotStack` | 30 / 1.7 | **base 15, growth 1.25, knee 5, growth2 1.8** |
| `nodeShop.slotDotDur` | 20 / 1.5 | **base 10, growth 1.2, knee 5, growth2 1.7** |
| `nodeShop.slotAoeRadius` | 20 / 1.5 | **base 10, growth 1.2, knee 5, growth2 1.7** |
| `nodeShop.slotMatchAmp` | 30 / 1.7 | **base 15, growth 1.25, knee 5, growth2 1.8** |
| `nodeShop.healRate` | 25 / 1.6 | **base 12, growth 1.2, knee 5, growth2 1.7** |
| `nodeShop.markMult` | 30 / 1.7 | **base 15, growth 1.25, knee 4, growth2 1.8** |
| `nodeShop.troopArmor` | 30 / 1.7 | **base 15, growth 1.25, knee 4, growth2 1.8** |
| `nodeShop.chainShare` | 30 / 1.7 | **base 15, growth 1.25, knee 5, growth2 1.8** |
| `nodeShop.chainSlow` | 25 / 1.6 | **base 12, growth 1.2, knee 4, growth2 1.7** |
| `nodeShop.burstDmg` | 25 / 1.6 | **base 12, growth 1.2, knee 5, growth2 1.7** |
| `nodeShop.poolDps` | 25 / 1.6 | **base 12, growth 1.2, knee 5, growth2 1.7** |
| `nodeShop.sacCur` | 20 / 1.6 | **base 10, growth 1.2, knee 4, growth2 1.7** |
| `nodeShop.stunDur` | 25 / 1.6 | **base 12, growth 1.2, knee 4, growth2 1.7** |
| `nodeShop.aggroHp` | 25 / 1.6 | **base 12, growth 1.2, knee 4, growth2 1.7** |
| `nodeShop.fastVuln` | 25 / 1.6 | **base 12, growth 1.2, knee 4, growth2 1.7** |
| `nodeShop.bombDmg` | 25 / 1.6 | **base 12, growth 1.2, knee 5, growth2 1.7** |

Note the raised caps from Part 2 give these lines room to keep buying THROUGH the
knee — that post-knee stretch is exactly what `metaProfit` tiers are meant to fund.
Update the `nodeShop` header comment in config.ts to document `knee`/`growth2`.

## Docs
- `COMPONENTS.md`: `src/upgrades.ts` row — two-phase knee curves; meta profit
  multiplier over all income.

## Constraints
- No nerfs anywhere: every DPS-relevant number only goes up or stays; every cost
  in the table only goes down pre-knee.
- The playtest menu picks up `knee`/`growth2` fields automatically (generic
  flatten) — no playtest.ts changes.
- No `CONFIG_VERSION` bump (`meta.tiers` is a keyed record — a missing
  `metaProfit` key reads as tier 0 on old saves). `npm run build` clean.

## Verification (do all of it)
1. `npm run dev` (Browser pane may be hidden — use `td.*` hooks / `javascript_tool`).
2. **Meta profit**: meta screen lists "Profit multiplier" first at 25⭐. Buy 2
   tiers (`+100 meta` cheat) → in-run cycle payout reads 12 × 1.44 (× other
   mults); cash-kill and blood-money floats show multiplied amounts; idle floor
   income unchanged.
3. **Knee curve**: with Slots unlocked, "+1 projectile" costs 8, and stays under
   ~20 through eight buys (button shows the count); buy #9+ jumps ×1.65 each.
   `softenSlots` tiers still flatten both phases.
4. **Buffs**: DoT build (1–5 → DoT → stack) with maxed new caps visibly melts a
   tank-drafted enemy that the old caps couldn't; chainShare at 0.7 spreads most
   of a hit across a chained pack.
5. **The intended wall**: fresh save, no meta tiers, play level 1–2 — early shop
   feels generous, post-knee prices clearly outrun income. Set
   `metaProfit` to tier 4 via `td.state().meta.tiers.metaProfit = 4` → the same
   post-knee buys become reachable. That contrast IS the design — confirm it
   reads as squeeze → invest → release, not as a paywall on level 1.
6. `npm run build` clean.
