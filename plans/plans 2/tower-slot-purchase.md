# Tower slots become in-game currency purchases

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/path.ts`, `src/upgrades.ts`, `src/config.ts`, `src/ui.ts`, `src/render.ts`, `src/meta.ts`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

## Problem

Tower slots are currently free: `availableSlotCount(metaSlotTier)` in `src/path.ts`
returns `CONFIG.map.baseTowerSlots` (4) + the meta `towerSlots` tier, so the moment
the player activates a tower type they can fill four slots at once. **Every** slot —
including the base four — must instead be bought with in-game currency during the
run, so tower count ramps up over a level like everything else.

New semantics:

- `g.buys["towerSlot"]` (the existing repeatable-shop counter mechanism) = number of
  slots purchased this run. Slots unlock in fixed index order (0..n-1), same order
  as today. Since `startLevel` resets `g.buys`, slots re-lock every level/life —
  intended (§2 full in-run reset).
- The meta `towerSlots` upgrade no longer grants slots directly; it raises the
  **purchasable cap**: cap = `min(8, CONFIG.map.baseTowerSlots + metaTier)`.
- Available (usable) slots = `min(purchased, cap)`.
- Cost: geometric shop curve, softened by the existing `softenTower` meta upgrade.

## Background you need

- The repeatable currency shop lives in `SHOP_ITEMS` in `src/upgrades.ts` — the
  `item(id, name, desc, soften, visible, maxed, cfg, effect?)` helper wires the cost
  curve (`curveCost` reads `g.buys[id]` and the soften tier) and increments
  `g.buys[id]` on buy. Adding an entry there automatically puts a row in the shop
  panel (`buildShopPanel` in `src/ui.ts` iterates `SHOP_ITEMS`; `shopSig` handles
  visibility-driven rebuilds).
- `availableSlotCount` is called in exactly two places: `src/render.ts:45` (slot
  drawing) and `src/ui.ts:100` (canvas click → tower popup). Both have `g` in scope.
- `src/path.ts` currently imports only CONFIG; a `import type { Game } from "./types"`
  is cycle-safe (types.ts imports nothing).

## Tasks

### 1. `src/config.ts`
- Add to `shop`: `towerSlot: { base: 15, growth: 1.6 }` (curve for slots 1..8:
  15, 24, 38, 61, 98, 157, 251, 402 — tuning placeholder like everything else).
- Update the comment on `map.baseTowerSlots`: it now means "purchasable slot **cap**
  with no meta upgrade (of 8 positions)".

### 2. `src/path.ts`
- Rename the current function to `slotCap(metaSlotTier: number): number` (same body:
  `min(TOWER_SLOTS.length, CONFIG.map.baseTowerSlots + metaSlotTier)`), exported.
- Add `export function availableSlotCount(g: Game): number` returning
  `Math.min(g.buys["towerSlot"] ?? 0, slotCap(g.meta.tiers["towerSlots"] ?? 0))`
  (type-only Game import). Keeping the old name means callers only change the
  argument.
- Update the comment block above `TOWER_SLOTS` (slots are bought in-run; meta raises
  the cap).

### 3. `src/upgrades.ts` — new shop item
Insert after the `towerRate` item (import `slotCap` from `./path` — path imports
nothing from upgrades, no cycle):

```ts
item(
  "towerSlot", "Tower slot", "Unlocks the next tower slot on the map (resets each level).",
  "softenTower", towersOn,
  (g) => (g.buys["towerSlot"] ?? 0) >= slotCap(g.meta.tiers["towerSlots"] ?? 0),
  () => CONFIG.shop.towerSlot
),
```
No `effect` callback needed — the buy counter itself is the state.

### 4. `src/render.ts` — three slot visual states
In the slot-drawing loop, compute `avail = availableSlotCount(g)` and
`cap = slotCap(g.meta.tiers["towerSlots"] ?? 0)`:
- `i < avail`: unchanged (solid box, tower or "+").
- `avail <= i < cap`: purchasable-but-unbought — keep the existing dashed style but
  use the brighter `#3a4454` stroke and draw a small `$` glyph centered in the box
  (reuse the `+` drawing pattern) so the player sees it's buyable.
- `i >= cap`: meta-locked — the current dim dashed `#2a3240` rendering, unchanged.

### 5. `src/ui.ts`
- `initUI` canvas click handler: change `availableSlotCount(g.meta.tiers[...] ?? 0)`
  → `availableSlotCount(g)`. Extend the hit-test loop to `cap` (not `avail`): a click
  on a purchasable-but-unbought slot opens the popup in a "locked" mode.
- `openTowerPopup(g, slot, sx, sy)`: add right after the existing
  `has(g, "towers.base")` early-out (keep that message first) — if
  `slot >= availableSlotCount(g)`,
  render a muted line `"Locked slot"` plus a buy button
  `Buy next slot (${fmt(cost)}$)` and return. Implement the buy by reusing the shop
  item so cost/soften/counting stay in one place:
  `const it = SHOP_ITEMS.find((i) => i.id === "towerSlot")!;` — button disabled when
  `g.currency < it.cost(g)` or `it.maxed(g)`; on click deduct `it.cost(g)`, call
  `it.buy(g)`, close the popup. (Purchase always unlocks the lowest locked index,
  regardless of which locked slot was clicked — say so in the muted line if the
  clicked slot isn't the next one, e.g. `"unlocks slot ${next + 1} first"`.)
- Note: the shop-panel row for the same item needs no work — it comes from Task 3
  for free.

### 6. `src/meta.ts`
- `towerSlots` desc: "+1 tower slot on the map per tier." →
  "+1 to the purchasable tower-slot cap per tier."

### 7. `COMPONENTS.md`
- `src/path.ts` row: "meta-gated slot count" → slots bought in-run with currency;
  meta raises the cap.

## Constraints

- Slot indices/positions and the `g.towers` array shape don't change.
- No `CONFIG_VERSION` bump (saves only store meta progress; `g.buys` is per-run).
- Placing/swapping a tower on an **owned** slot stays free.
- `npm run build` stays clean.

## Verification (do all of it)

1. `npm run dev`. (Harness Browser pane may be hidden — screenshots can fail; use
   `td.*` hooks and `javascript_tool` clicks.)
2. Fresh level, playtest-menu `+500 currency`, `+5 points`. Unlock+activate
   Towers → Projectile tower. Map shows 0 usable slots: first four boxes dashed with
   `$`, remainder dim-dashed.
3. The Upgrades panel shows "Tower slot — 15$". Buy once → slot 1 becomes solid;
   clicking it offers Projectile placement as before. Next buy reads 24$ (curve).
4. Click a dashed `$` slot directly → popup offers "Buy next slot (…$)"; buying from
   the popup and from the shop panel both increment the same counter (`td.state().buys.towerSlot`).
5. Cap: with meta `towerSlots` tier 0, the 5th buy is impossible — shop row reads
   MAX after 4 buys. Give yourself meta currency (`+100 meta`, die or win to reach
   the meta screen), buy a `towerSlots` tier → next run allows a 5th purchase.
6. Reset check: clear or fail the level → next level starts with all slots locked
   again and the curve back at 15$.
7. `softenTower` meta tiers flatten the slot curve (check cost after a soften buy).
8. `npm run build` clean.
