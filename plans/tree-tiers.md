# Tower & troop tree restructure — insert the missing tier

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/upgrades.ts`, `src/towers.ts`, `src/troops.ts`, `src/ui.ts`, `src/config.ts`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

## Problem

In the skill tree, unlocking the Towers system currently reveals **four** initial upgrades at once (Projectile: Crit, Projectile: Heavy, AoE: Healer, AoE: Chain) because the base tower types come bundled with the system unlock. Same for Troops (Barracks: Merge, Barracks: Sacrifice, Health unit, Fast unit — with the barracks itself granted for free by the system unlock). Per the design mind-map, there should be an **intermediate tier of two nodes** in each system, and the base forms should be ownable with **no secondary upgrades**: a plain Barracks, and a plain AoE tower.

Target topology (slots system is already correct and must not change):

```
Towers (d0) ─┬─ Projectile tower (d1) ─┬─ Crit (d2) ─┬─ Execute (d3)
             │                         │             └─ Share range (d3)
             │                         └─ Heavy (d2) ─┬─ Boulder (d3)
             │                                        └─ Vulnerability (d3)
             └─ AoE tower (d1) ─┬─ Healer (d2) ─┬─ Crit marks (d3)
                                │               └─ Troop armor (d3)
                                └─ Chain (d2) ─┬─ Death slow (d3)
                                               └─ Full share (d3)

Troops (d0) ─┬─ Barracks (d1) ─┬─ Merge (d2, excl) ─┬─ Wizards / Bursts (d3, excl)
             │                 └─ Sacrifice (d2, excl) ─┬─ Blood money / Pools (d3, excl)
             └─ Spend to spawn (d1) ─┬─ Health unit (d2) ─┬─ Stun / Aggro (d3, excl)
                                     └─ Fast unit (d2) ─┬─ Vuln mark / Bomber (d3, excl)
```

Point cost = node depth (existing `nodePointCost`), so the new mid-tier nodes cost 1 pt and everything below shifts one tier deeper (2/3 pts). Exclusivity groups keep their exact current members — towers still never lock; barracks Merge-vs-Sacrifice, Health's pair, and Fast's pair stay exclusive pairs.

## Background you need

- Nodes live in `NODES` in `src/upgrades.ts`; the `N(id, system, depth, parent, exGroup, icon, name, desc)` helper builds them. `nodeStatus`/`unlockNode`/`activateNode` and the skill-tree overlay (`src/skilltree.ts`) are fully data-driven off `NODES` — **no skill-tree logic changes are needed**. Its `DEPTH_RADIUS` constant already covers depths 0–3 (slots already reaches depth 3).
- Activation currency costs come from `CONFIG.activation[system][depth]` (`src/config.ts`), currently 3 entries for towers/troops.
- Gameplay gates use `has(g, nodeId)` (= activated). The ones affected: `placeableVariants` in `src/towers.ts` (which tower types can be placed), `barracksSpawn` in `src/troops.ts` (gated on `troops.base` today), `spendSpawn`/spawn-row buttons in `src/troops.ts`/`src/ui.ts`.

## Tasks

### 1. `src/upgrades.ts` — restructure `NODES`
- Add four nodes (icon suggestions below — check `NODES` first and swap any emoji already in use):
  - `N("towers.proj", "towers", 1, "towers.base", null, "🏹", "Projectile tower", "Single-target tower. Placeable once activated.")`
  - `N("towers.aoe", "towers", 1, "towers.base", null, "🌀", "AoE tower", "Pulses damage around itself. Placeable once activated.")`
  - `N("troops.bar", "troops", 1, "troops.base", null, "🏕️", "Barracks", "Auto-spawns a troop in front of the base on every correct answer.")`
  - `N("troops.spend", "troops", 1, "troops.base", null, "🪖", "Spend to spawn", "Adds a button to spawn a basic troop for currency; unlocks the Health/Fast units.")`
- Reparent + re-depth the existing nodes (ids unchanged — other files reference them):
  - `towers.proj.crit`, `towers.proj.heavy` → parent `towers.proj`, depth 2; their children depth 3.
  - `towers.aoe.heal`, `towers.aoe.chain` → parent `towers.aoe`, depth 2; their children depth 3.
  - `troops.bar.merge`, `troops.bar.sac` → parent `troops.bar`, depth 2; their children depth 3 (exGroups unchanged).
  - `troops.health`, `troops.fast` → parent `troops.spend`, depth 2; their children depth 3 (exGroups unchanged).
- Update the `towers.base` desc ("Opens the tower branch — buy a tower type next.") and `troops.base` desc ("Opens the troop branch — buy Barracks or Spend-to-spawn next."), since they no longer grant anything directly.

### 2. `src/config.ts`
- `activation.towers`: `[15, 25, 45]` → `[15, 15, 25, 45]` (depth 0..3). Same for `activation.troops`. (Slots already has 4 entries; untouched.)
- `troops.basic`: add `cost: 8` (the new basic spend-to-spawn price).

### 3. `src/towers.ts`
- `placeableVariants(g, type)`: keep the `has(g, "towers.base")` early-out, and additionally only include the base `{ variant: type, ... }` entry when `has(g, \`towers.${type}\`)`. (The deeper-variant loop already filters by `towers.${type}.` prefix and needs no change — a deeper node can only be activated after its parent type node anyway.)
- `variantChain` walks parents until `towers.base` and will now include `towers.proj`/`towers.aoe` in chains — that's harmless; verify `chainHas` fragment checks (`"crit"`, `"heavy"`, `"heal"`, `"chain"`, `"boulder"`, `"exec"`, `"heavy.vuln"`) don't false-positive on the two new ids (they don't).

### 4. `src/troops.ts`
- `barracksSpawn`: gate on `has(g, "troops.bar")` instead of `troops.base`.
- `spendSpawnCost` / `spendSpawn`: extend `kind` to `"basic" | "health" | "fast"`; basic costs `CONFIG.troops.basic.cost` and is gated on `has(g, "troops.spend")` (health/fast keep their own gates — they imply `troops.spend` via the tree).

### 5. `src/ui.ts`
- Spawn row (`refreshUI`): include a "Basic" spawn button when `has(g, "troops.spend")` — extend the existing `["health", "fast"]` loop and its signature string so the row rebuilds when `troops.spend` activates.
- `openTowerPopup`: if `towers.base` is active but `placeableVariants` returns nothing for both types, show a hint like "Buy a tower type in the skill tree first."

### 6. Docs
- `COMPONENTS.md`: note the new tier in the `src/upgrades.ts` row (tower types & barracks/spend are now their own depth-1 purchases).

## Constraints
- Node **ids stay identical** except the four additions — grep for every literal `"troops.base"` / `"towers.base"` usage and re-justify each one (skilltree/upgrades internals keep using them; only the gates named above change meaning).
- No `CONFIG_VERSION` bump (saves only store meta progress).
- `npm run build` stays clean.

## Verification (do all of it)
1. `npm run dev`. (Harness Browser pane may be hidden — screenshots can fail; use `td.*` hooks and `javascript_tool` clicks.)
2. New level → skill tree opens. Unlock Towers (1 pt) → exactly **two** children appear: Projectile tower, AoE tower (not four).
3. Playtest-menu cheats (+5 points, +500 currency). Buy & activate AoE tower only → tower popup on a slot offers only "AoE"; place it; it fights with **no secondary upgrades owned**.
4. Unlock+activate `towers.proj` → then Crit costs **2 pts**, Execute **3 pts**; activation costs read 15/15/25/45 by depth.
5. Troops: unlock Troops → exactly Barracks + Spend to spawn. Activate Barracks → correct answer spawns a troop (and does NOT before). Activate Spend to spawn → "Basic (8$)" button appears and works; Health/Fast show as its children, each with their exclusive pairs intact.
6. Exclusivity regression: unlock Barracks: Merge → Sacrifice locks; slots tree unchanged (1–5 vs 1–15 still exclusive).
7. Level-1 budget sanity: with the 2 points available on level 1 you can reach Troops → Barracks (1+1) — confirm.
8. Skill tree renders depth-3 tower/troop leaves without overlap (DEPTH_RADIUS already spans 0–3; nudge `SYSTEM_SECTOR` or radii only if nodes visibly collide).
9. `npm run build` clean.
