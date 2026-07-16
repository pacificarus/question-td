# Free system-node unlocks, level points back to 1, faster max spawn rate

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/upgrades.ts`, `src/skilltree.ts`, `src/config.ts`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

Two independent tweaks bundled because both are small and touch `src/config.ts`.

## Problem A — first point should buy a real choice, not the system stub

The three depth-0 system nodes (`slots.base`, `towers.base`, `troops.base`) currently
cost 1 level point to unlock (`nodePointCost` in `src/upgrades.ts` returns 1 for
depth 0). Since the tier restructure they grant nothing directly — they only reveal
the depth-1 choices — so paying a point for them feels like a tax.
`CONFIG.level.startingPoints` was bumped to 2 purely to compensate (see the comment
above it in `src/config.ts`).

**Target behavior:** clicking a depth-0 system node unlocks it for **free** (0 points),
revealing its depth-1 children permanently. The player's first spent point goes on a
depth-1 binary choice (Numbers 1–5 vs 1–15, Projectile vs AoE tower, Barracks vs
Spend-to-spawn). `startingPoints` goes back to **1**. Depth-1..3 point costs and all
currency activation costs (including the 15$ activation of the system nodes themselves)
are unchanged.

Keep the click-to-reveal flow (the user likes "clicking into" a branch): do NOT
pre-unlock the system nodes in `startLevel`. The free unlock happens through the
existing detail-card button, exactly like a paid unlock but at cost 0.

### Tasks

1. `src/upgrades.ts` — `nodePointCost`:
   `(n) => (n.depth === 0 ? 1 : n.depth)` → `(n) => n.depth`
   (depth 0 = 0 pts; depth 1/2/3 stay 1/2/3). `unlockNode` already handles a 0 cost
   correctly (`g.points >= 0` always passes, `g.points -= 0` is a no-op) — no change.

2. `src/skilltree.ts` — `statusLine`: the `available` branch renders
   `Unlock: ${c} pt${c > 1 ? "s" : ""}`, which would read "Unlock: 0 pt". Special-case
   cost 0 to `"Unlock: free"`. The detail-card button (`refreshCard`) reuses
   `statusLine(...).text`, so it picks the new label up automatically; its `affordable`
   check (`g.points >= 0`) is trivially true — no change needed there. Same for the
   `st-afford` glow in `refreshSkillTree`.

3. `src/config.ts` — `level.startingPoints`: `2` → `1`, and replace the multi-line
   comment above it (it explains the old compensation) with a short note that system
   nodes unlock free, so 1 point buys one depth-1 branch choice on a fresh level.

## Problem B — permanently faster max spawn rate

The spawner ramps its interval linearly across the level from
`CONFIG.enemies.spawnIntervalStart` (2.2s) down to `spawnIntervalEnd` (0.5s)
(`updateSpawner` in `src/enemies.ts`). The end-of-level rate should be permanently
faster.

### Task

4. `src/config.ts` — `enemies.spawnIntervalEnd`: `0.5` → `0.35` (≈40% faster peak
   rate). One line; no logic changes. Leave `spawnIntervalStart` alone. Note: the
   balance comment above `enemies.baseHp` already names `baseHp` as the knob to pull
   if this makes level 1 too hard — leave it in place, do not touch `baseHp`.

## Constraints

- No node ids, tree topology, activation currency costs, or exclusivity groups change.
- No `CONFIG_VERSION` bump (saves only store meta progress).
- `npm run build` stays clean.

## Verification (do all of it)

1. `npm run dev`. (Harness Browser pane may be hidden — screenshots can fail; use
   `td.*` hooks and `javascript_tool` clicks.)
2. Start a level → skill tree opens with **1** point in the header. Click the Troops
   node → tooltip/card reads "Unlock: free"; clicking the card button unlocks it and
   sprouts Barracks + Spend-to-spawn **without the point count dropping** (still 1).
3. Unlock Barracks → costs the 1 point (header hits 0). Its depth-2 children read
   2 pts, depth-3 read 3 pts.
4. Unlock the other two system nodes too — still 0 points spent beyond the Barracks
   point. All three system nodes still require their 15$ currency **activation**
   before gameplay effects turn on (e.g. slots box stays hidden until `slots.base`
   is activated).
5. Spawn rate: `td.config.enemies.spawnIntervalEnd` reads `0.35`; optionally
   `td.state().time = <near duration>` and watch enemies stream in noticeably faster
   at end of level.
6. `npm run build` clean.
