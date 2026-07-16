# Remove activation costs — part 1: core refactor + node-scaling shop framework

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/upgrades.ts`, `src/skilltree.ts`, `src/config.ts`, `src/types.ts`, `src/game.ts`, `src/slots.ts`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

This is part 1 of 2. Part 2 (`no-activation-2-catalog.md`) fills in the full catalog
of per-node currency upgrades; this part changes the engine and converts three
exemplar nodes so the pattern is proven end to end.

## Problem / design intent

Skill-tree nodes currently have a two-step purchase: UNLOCK with level points, then
ACTIVATE with currency (`g.activated`, `activateNode`, `CONFIG.activation`). The
activation fee is a flat toll that delays the fun without being a decision. New
model (squeeze-and-release progression):

- **Unlocking a node with points turns its effect on immediately.** No activation
  step, no `g.activated` set. Points are the release moments.
- **Currency instead scales the magnitude of unlocked effects** via repeatable shop
  items that appear once their node is unlocked. The node grants a deliberately
  modest base value (e.g. ricochet bounces ONCE on unlock — currently 3 bounces),
  and repeated currency buys step it up. High-DPS effects get steep cost curves —
  the power is priced into the curve, not gated behind a one-time fee.

## Background you need

- `has(g, id)` in `src/upgrades.ts` is the single gameplay gate — it currently reads
  `g.activated`. Every gameplay file uses it; changing its source to `g.unlocked`
  flips the whole game to the new model at once.
- `nodeStatus` returns `"active" | "unlocked" | "available" | "locked"`. The
  `"unlocked"` (owned-but-not-activated) state disappears.
- The shop's `item(...)` factory + `curveCost` in `src/upgrades.ts` already handle
  repeatable purchases with soften-able geometric curves keyed on `g.buys[id]`.
- Baseline already in the working tree: depth-0 nodes unlock free (`nodePointCost =
  n.depth`), depth-0 activation entries already zeroed, `towerSlot` shop item exists.

## Tasks

### 1. Kill the activation layer
- `src/types.ts`: remove `activated: Set<string>` from `Game`.
- `src/game.ts`: remove both `activated: new Set()` lines (createGame, startLevel).
- `src/upgrades.ts`:
  - `has = (g, id) => g.unlocked.has(id)`.
  - Delete `activateNode` and `nodeCurrencyCost`.
  - `NodeStatus`: drop `"unlocked"`; `nodeStatus` returns `"active"` when
    `g.unlocked.has(id)` (keep the name `"active"` — skilltree CSS keys off
    `st-active` and this avoids churn).
- `src/config.ts`: delete the entire `activation` section and its comment.
- Grep for `activated`, `activateNode`, `nodeCurrencyCost`, `"unlocked"` across
  `src/` and fix every site. Known ones:
  - `src/skilltree.ts` `statusLine`: remove the `"unlocked"`/Activate branch;
    `"active"` reads `"Owned"`. `refreshCard`: `affordable` is now just
    `g.points >= nodePointCost(n)` for `"available"`; the card button only ever
    unlocks. `refreshSkillTree`: remove the `st-shimmer` toggle and the
    `st-unlocked` state (leave the CSS classes in `style.css` — harmless).
    Header hint text → `"Level points unlock · currency scales owned upgrades in
    the shop · click a locked node to preview its branch"`.
  - `src/ui.ts` `openTowerPopup`: `"Unlock & activate Towers first"` →
    `"Unlock Towers in the skill tree first"`.
  - Node descs in `NODES` that say "Placeable once activated" → "Placeable once
    unlocked" (two tower-type nodes).

### 2. Node-scaling upgrade framework (`src/config.ts` + `src/upgrades.ts`)
- New config section (top-level, after `shop`):

```ts
// Per-node scaling upgrades: unlocked nodes expose these repeatable currency
// buys in the shop. `start` = value granted by the node unlock itself; each buy
// adds `per`, clamped at `cap` (cap works in per's direction, so per may be
// negative for "lower is better" values). Steep growth = high-DPS effect.
nodeShop: {
  ricoBounces: { start: 1, per: 1, cap: 6, base: 40, growth: 2.0 },
  slotCrit:    { start: 0.10, per: 0.05, cap: 0.40, base: 35, growth: 1.9 },
  nukeDmg:     { start: 30, per: 15, cap: 999, base: 50, growth: 2.2 },
} as Record<string, { start: number; per: number; cap: number; base: number; growth: number }>,
```

- In `src/upgrades.ts`:

```ts
/** Effective value of a node-scaled stat: unlock base + buys, clamped toward cap. */
export function upVal(g: Game, id: string): number {
  const c = CONFIG.nodeShop[id];
  const v = c.start + (g.buys[id] ?? 0) * c.per;
  return c.per >= 0 ? Math.min(v, c.cap) : Math.max(v, c.cap);
}
```

- A small def table + generator appended to `SHOP_ITEMS` (part 2 extends this
  table — build it so adding rows is trivial):

```ts
interface NodeItemDef { id: string; node: string; name: string; desc: string; hideIf?: (g: Game) => boolean }
const NODE_ITEMS: NodeItemDef[] = [
  { id: "ricoBounces", node: "slots.r15.rico", name: "Ricochet bounces", desc: "+1 ricochet bounce per buy." },
  { id: "slotCrit", node: "slots.r15.rico.crit", name: "Slot crit chance", desc: "+5% slot crit chance per buy." },
  { id: "nukeDmg", node: "slots.r15.rico.nuke", name: "Nuke damage", desc: "+15 nuke damage per buy." },
];
const softenFor = (node: string) =>
  node.startsWith("slots") ? "softenSlots" : node.startsWith("towers") ? "softenTower" : "softenTroop";
for (const d of NODE_ITEMS) {
  SHOP_ITEMS.push(item(
    d.id, d.name, d.desc, softenFor(d.node),
    (g) => has(g, d.node) && !(d.hideIf?.(g) ?? false),
    (g) => { const c = CONFIG.nodeShop[d.id]; const v = c.start + (g.buys[d.id] ?? 0) * c.per;
             return c.per >= 0 ? v >= c.cap : v <= c.cap; },
    () => CONFIG.nodeShop[d.id]
  ));
}
```

(Adjust to fit however `SHOP_ITEMS` is declared — a `const` array literal can take
the pushes right after, or convert to build-then-freeze. Keep `item()` unchanged.)

### 3. Convert the three exemplars (call-site swaps)
- `src/config.ts`: delete `slots.ricoBounces`, `slots.critChance`, `slots.nukeDmg`
  (the values now live in `nodeShop`; `slots.critMult`, `ricoRange`,
  `ricoDmgGrowth`, `ricoSplitCount` stay).
- `src/slots.ts` `resolveSpin`:
  - `const critChance = has(g, "slots.r15.rico.crit") ? c.critChance : 0` →
    `... ? upVal(g, "slotCrit") : 0`.
  - `"R"`/`"S"` branches: `c.ricoBounces` → `Math.round(upVal(g, "ricoBounces"))`.
  - `"N"` branch: `c.nukeDmg` → `upVal(g, "nukeDmg")`.
- Grep `ricoBounces|critChance|nukeDmg` for any other references (playtest menu
  reads CONFIG generically — no code change needed there).

### 4. Docs
- `COMPONENTS.md`: `src/upgrades.ts` row — unlock is the only purchase; currency
  scales node magnitudes via `nodeShop`/`upVal`; note `has()` now = unlocked.

## Constraints
- Node ids, tree topology, point costs, exclusivity groups: unchanged.
- The generic shop items (resourceGen, baseHp, towerRange/Rate, towerSlot,
  slotProj/Special/Reel/Respin, troopSpawn2/5) are untouched.
- No `CONFIG_VERSION` bump (saves only store meta progress).
- `npm run build` clean; `grep -rn "activated" src/` returns nothing.

## Verification (do all of it)
1. `npm run dev` (Browser pane may be hidden — use `td.*` hooks / `javascript_tool`).
2. Fresh level: unlock Slots (free) → slot box appears **immediately**, spins work
   with zero currency spent. No "Activate" state appears anywhere in the tree;
   owned nodes read "Owned".
3. Playtest `+5 points`, `+500 currency`. Unlock 1–15 → Ricochet specials. Fire an
   R symbol: projectile bounces **once** (watch `td.state().projectiles` or the
   canvas). Shop now shows "Ricochet bounces (40$)"; buy → bounces twice; second
   buy costs 80$ (growth 2.0).
4. Unlock Crit chance node → crits appear at ~10%; "Slot crit chance" item steps it
   +5%/buy and reads MAX at 40%. Nuke node → N symbol hits all enemies for 30;
   item steps +15.
5. Tree regression: exclusivity still locks siblings; ghost preview still works;
   tower popup gates on unlocked tower types; barracks spawns once `troops.bar`
   is unlocked (no activation step).
6. `npm run build` clean; grep check from Constraints passes.
