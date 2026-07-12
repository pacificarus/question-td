# Enemy lanes — side-by-side enemies, faster spawns, smaller enemies

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first — it maps every module. Key files for this task: `src/path.ts`, `src/enemies.ts`, `src/troops.ts`, `src/types.ts`, `src/config.ts`.
Dev: `npm run dev` (http://localhost:5173) · Typecheck/build: `npm run build` · Console hooks: `td.state()`, `td.enemies()`, `td.config`.

## Goal

Enemies currently walk single-file down one polyline path (scalar `d` distance; `posAt(d)` in `src/path.ts` gives x/y). Change this so enemies travel on **multiple invisible lanes** — parallel offsets of the same path — so they can walk next to each other. This supports a **higher spawn rate** without enemies stacking on one point, and enemies become **visually smaller**. The map, waypoints, and all combat logic keyed on `d` stay the same.

## Design (do it this way)

- Movement stays 1-D: every enemy/troop keeps its scalar `d`. A new integer `lane` field only affects the **rendered/world x,y position**, computed as `posAt(d) + pathNormal(d) * laneOffset`.
- Lane count and spacing are config values. With `lanes: 3` and `laneSpacing: 9`, lane indices 0,1,2 map to offsets -9, 0, +9 px (formula: `(lane - (lanes - 1) / 2) * laneSpacing`). Path ribbon is 30px wide (`CONFIG.map.pathWidth`), so 3 lanes × 9px fits inside it.
- Blocking/fighting/ranges remain **lane-agnostic** (they already use `|d1 - d2|`): a troop can claim an enemy in any lane, and **slides to the enemy's lane** when it engages, so fights look aligned. Enemies in other lanes stream past a fight — that's the point of the feature.
- Boulders (enemy boulder and the friendly boulder projectile) span the whole path width: their crush/pierce checks stay `d`-distance-only, hitting all lanes. Do not give them lane offsets (keep them centered, lane = middle).

## Tasks

### 1. Config (`src/config.ts`)
Add to `CONFIG.enemies` and retune (all placeholders, live-editable via the playtest menu):
- `lanes: 3`
- `laneSpacing: 9`
- `radius: 10` → **6** (smaller enemies)
- `boulder.radius: 16` → keep 16 (it spans lanes)
- `spawnIntervalStart: 3.4` → **2.2**, `spawnIntervalEnd: 1.0` → **0.5** (~1.6–2× the stream density; lanes absorb the crowding)
- Optional balance note as a code comment: if playtesting shows the level-1 squeeze became too hard, `baseHp` is the intended first knob (26 → ~20). Do not change it in this task.

No `CONFIG_VERSION` bump — the save only stores meta progress, and no save shape changes.

### 2. Lane geometry (`src/path.ts`)
- `export function normalAt(d: number): { x: number; y: number }` — finite difference: `a = posAt(clamp(d-2))`, `b = posAt(clamp(d+2))`, direction `(dx,dy) = b - a` normalized, normal = `(-dy, dx)`. Guard zero-length (return `{x:0,y:1}`).
- `export function posOnLane(d: number, lane: number): { x: number; y: number }` — `posAt(d)` plus `normalAt(d)` scaled by `(lane - (CONFIG.enemies.lanes - 1) / 2) * CONFIG.enemies.laneSpacing`. Corners will wobble slightly with finite differences; that's acceptable.

### 3. Types (`src/types.ts`)
Add `lane: number` to both `Enemy` and `Troop`.

### 4. Enemies (`src/enemies.ts`)
- `spawnEnemy` opts: add `lane?: number`; default `randInt(0, CONFIG.enemies.lanes - 1)`. Boulder-effect enemies always get the **center lane** (`Math.floor(lanes / 2)`).
- `updateSpawner` group spawns currently stagger `d: -i * 26` — change to spread the group **across lanes at the same d** (`lane: i % lanes`, `d: -Math.floor(i / lanes) * 26` so groups bigger than the lane count form ranks).
- `spawnSplitChildren`: children inherit parent's `d` region but take `lane: (parent.lane + i) % lanes` so they fan out instead of overlapping.
- `updateEnemies`: every `posAt(...)` for an enemy position becomes `posOnLane(e.d or clamped value, e.lane)` — the walk update, the at-base branch, and the boulder branch (boulder uses center lane, which its `lane` field already is). Leave every `|d - d|` distance check exactly as is (blocking, ranged stop, healer radius, boulder crush, stun).

### 5. Troops (`src/troops.ts`)
- `makeTroop`: assign `lane` round-robin (module-level counter `spawnLane = (spawnLane + 1) % CONFIG.enemies.lanes`) so barracks streams fill lanes evenly.
- When a melee troop **claims** a target (the block in `updateTroops` that sets `t.engagedWith` and `target.blockedBy`): also `t.lane = target.lane`.
- All troop `posAt(t.d)` calls become `posOnLane(t.d, t.lane)` (melee walk, wizard hold, merged-unit placement in `tryMerge` — the merged troop should take the killer's lane).
- `projectiles.ts` needs **no changes**: the friendly boulder stays on `posAt` (centered, crushes by `d`-distance = all lanes), and bullets/pools already work in x/y, which now naturally includes lane offsets.

### 6. Render (`src/render.ts`)
No positional changes (x/y already carries the lane offset). Two size tweaks to match smaller enemies: shrink the enemy HP bar from 20px wide to 14px (`e.x - 7`, width 14) and the status tick squares from 4px to 3px so small enemies aren't dwarfed by their overlays.

### 7. Docs
`COMPONENTS.md`: in the `src/path.ts` row, mention `normalAt` / `posOnLane` invisible lanes; in `src/enemies.ts` row, mention lane assignment.

## Constraints
- No new magic numbers in logic — lanes/spacing/radius/intervals all live in `CONFIG.enemies`.
- Do not change any `|d - d|` combat semantics; lanes are visual/positional only.
- TypeScript strict must stay clean: `npm run build` passes.

## Verification (do all of it)
1. `npm run dev`. Note: in the harness Browser pane the document may be hidden — screenshots can fail, but the loop uses `setInterval`, so `td.*` hooks and `javascript_tool`-driven clicks work.
2. Start level 1 (the skill tree opens paused — close it to resume). Let it run ~60s (use the playtest menu `timeScale` or `+120s` to hurry).
3. `td.enemies()` — confirm the stream is denser than before (~25+ enemies alive by 1:30) and, after adding `lane` to the debug snapshot or checking `td.state().counts.enemies`, that enemies at similar `d` have different lanes. Easiest check: `[...new Set(window.td.enemies().map(e => e.lane))]` returns multiple lanes (add `lane` to the `td.enemies()` snapshot in `src/debug.ts` as part of this task).
4. Visually (or via x/y in a debug dump): two enemies with near-equal `d` have distinct x/y separated by ~9px perpendicular to the path — not stacked.
5. Unlock/activate Troops (playtest menu gives +5 points / +500 currency), answer a question → barracks troop engages an enemy; enemies in the other lanes keep walking past the fight.
6. Skip to a draft that yields Fast enemies (or use the playtest menu to hurry to 4:00+): fast groups spawn side-by-side across lanes at the same d.
7. Boulder check if one gets drafted: it stays centered and kills enemies/troops in *all* lanes it passes.
8. Enemies render visibly smaller (radius 6) with proportionate HP bars.
9. `npm run build` clean.
