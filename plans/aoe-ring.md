# AoE tower rework — ring pulse instead of AoE projectile

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/towers.ts`, `src/config.ts`, `src/types.ts`, `src/game.ts`, `src/render.ts`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.enemies()`, `td.config`.

## Problem

The AoE tower currently fires a homing projectile that explodes with splash (`fireTower` in `src/towers.ts` → `newBullet(... aoe: CONFIG.towers.aoe.radius, chainType ...)`, resolved in `impact()` in `src/projectiles.ts`). It should instead emit a **ring pulse**: on each fire tick it damages **every enemy inside a radius around the tower itself** — no projectile. The tower should also get **smaller range and damage** than before (it now hits everything at once, so it trades reach/DPS for guaranteed coverage).

## Background you need

- Tower firing lives in `fireTower` / `updateTowers` (`src/towers.ts`); stats in `towerStats` (returns `{dmg, interval, range}`, scaled by shop Range/Fire-rate mults and the meta tower-damage tier). The Healer variant of the AoE tower doesn't attack at all — leave it as is.
- The chain mechanic (AoE: Chain variant): enemies hit by one blast are grouped into `g.chains` and share damage; `aoeChainGate` in `combat.damageEnemy` makes one blast trigger the chain only once (unless the Full-share node is owned). Today the grouping happens in `impact()` in `src/projectiles.ts` — the ring must reproduce it at pulse time.
- All enemy damage must go through `damageEnemy` (`src/combat.ts`) so shields/vuln/marks apply (see COMPONENTS.md "Key cross-system rules").
- Note: depending on whether the tree-tiers restructure (`tree-tiers.md`) has run, the AoE tower's tree position may differ — irrelevant here; this task only touches firing behavior, stats, and visuals. `chainHas(t, "chain")` / `chainHas(t, "heal")` identify variants either way.

## Tasks

### 1. Config (`src/config.ts`)
Replace `towers.aoe: { dmg: 7, fireInterval: 1.6, range: 130, radius: 55 }` with:
```ts
aoe: { dmg: 4, fireInterval: 1.6, ringRadius: 80 }, // ring pulse: hits ALL enemies in radius; smaller reach & damage than proj
```
(One radius now serves as both "range" and "blast area". Placeholder values per the spec's tuning rule — live-editable in the playtest menu.)

### 2. Ring visual state
- `src/types.ts`: add to `Game`: `rings: { x: number; y: number; maxR: number; t: number; dur: number }[]`.
- `src/game.ts`: init `rings: []` in both `createGame` and `startLevel`; in `updateGame`'s cleanup block tick `t` up by `dt` and drop rings with `t >= dur`.

### 3. Firing (`src/towers.ts`)
- `towerStats` AoE branch: `range = CONFIG.towers.aoe.ringRadius * towerRangeMult(g)` (dmg/interval as before).
- In `fireTower`, replace the AoE `newBullet` branch with a pulse:
  - Collect live enemies within `stats.range` of the tower slot position (same distance check style as `pickTarget`). If none, **return without resetting `fireCd`** (mirrors the current behavior of holding fire with no target).
  - If the tower has the Chain variant and ≥2 enemies were hit: create a chain group exactly like `impact()` does today (new `uid()` id, `g.chains.set(id, { t: CONFIG.towers.chain.durSec, members })`, set each enemy's `chainId`) — copy that block, don't reinvent it.
  - Damage every collected enemy via `damageEnemy(g, e, stats.dmg, { source: "tower", aoeChainGate: gate })` with one shared `gate = { used: false }` for the whole pulse.
  - Push a ring: `g.rings.push({ x, y, maxR: stats.range, t: 0, dur: 0.35 })`.
- `src/projectiles.ts`: the `chainType` handling in `impact()` is now only reachable via wizard AoE shots, which always pass `chainType: "none"` — leave the code in place (it's the documented home of the chain-creation pattern) but update its comment to say the AoE tower now chains at pulse time in `towers.ts`.

### 4. Render (`src/render.ts`)
- Draw rings after projectiles: for each ring, `r = maxR * (t / dur)`, stroke a circle at (x, y) with `rgba(192,132,252, alpha)` where alpha fades `0.7 → 0` as `t → dur`; lineWidth ~2.5. (Purple matches the existing AoE tower square color.)
- The AoE tower's faint range circle already uses `towerStats(...).range` — confirm it now shows the smaller ring radius.

### 5. Docs
- `COMPONENTS.md`: in the `src/towers.ts` row mention the AoE ring pulse (chains created at pulse time); mention `Game.rings` wherever the render row is described.

## Constraints
- All damage through `combat.damageEnemy` — never subtract `hp` directly.
- No new magic numbers in logic: dmg/interval/ringRadius in config; the ring visual duration (0.35) may be a named constant in `towers.ts` or config — prefer config (`towers.aoe.ringVisualSec`).
- `npm run build` stays clean.

## Verification (do all of it)
1. `npm run dev`. (Harness Browser pane may be hidden — screenshots can fail; use `td.*` hooks and `javascript_tool` clicks.)
2. New level; playtest cheats (+5 pts, +500$); unlock/activate Towers → AoE tower (if `tree-tiers.md` ran, that's two purchases); place it on a slot near the path.
3. Watch: expanding purple rings pulse from the tower every ~1.6s **only when enemies are in radius**; multiple enemies inside all lose HP the same tick (check `td.enemies()` hp values before/after a pulse) — no projectile flies.
4. Range check: enemies just outside the ring radius take nothing; the drawn range circle matches where damage stops.
5. Chain variant: activate AoE: Chain, place it; after a pulse hits ≥2 enemies, `td.enemies()` shows them sharing a nonzero `chainId`… (chainId isn't in the debug snapshot — verify instead by damaging one chained enemy with the base tower and seeing the other's HP drop, or temporarily add chainId to `td.enemies()`).
6. Shop "Range" upgrade grows the ring; "Fire rate" speeds the pulse.
7. Healer variant still heals and never pulses damage.
8. Wizard AoE shots (merge tier 3+, if handy to test) still splash — `impact()` path unaffected.
9. `npm run build` clean.
