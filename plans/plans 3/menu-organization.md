# Menu organization: shop categories, playtest config groups + live state editing

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/ui.ts`, `src/playtest.ts`, `src/upgrades.ts`, `src/style.css`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

**Ordering:** run this LAST — after `no-activation-1-core.md`, `no-activation-2-catalog.md`,
and `answer-cadence.md` — because those roughly triple the shop item count (the whole
reason this plan exists). It still applies without them; there will just be fewer
items to organize.

## Problem

1. The Upgrades panel is one flat list. With ~30+ items after the node-scaling
   catalog, finding the one you want is a scavenger hunt.
2. The playtest menu is a flat dump of ~100 config paths — same problem.
3. Current game STATE is not editable in the playtest menu — there are only
   increment buttons (`+500 currency` etc.); you cannot SET currency, points, base
   HP, etc. to a chosen value.

## Tasks

### 1. Shop categories (`src/upgrades.ts` + `src/ui.ts`)
- Add `cat: "economy" | "towers" | "slots" | "troops"` to `ShopItem`; extend the
  `item(...)` factory with a `cat` parameter (update all existing calls):
  - economy: `resourceGen`, `baseHp`
  - towers: `towerRange`, `towerRate`, `towerSlot` (+ tower node items)
  - slots: `slotProj`, `slotSpecial`, `slotReel`, `slotRespin` (+ slot node items)
  - troops: `troopSpawn2`, `troopSpawn5`, `barracksBuilding`, `barracksCadence`
    (+ troop node items)
  - Node-scaling generator (if present): derive `cat` from the node prefix, same
    logic as `softenFor`. `vulnStack` (dual-system): put it in `towers`.
- `buildShopPanel` (`src/ui.ts`) renders sections in this order:
  1. **Level points** — the "Shorter question timer" row and the "Auto-spin" row
     (existing code, just grouped under a header).
  2. **Economy**, **Towers**, **Slots**, **Troops** — each a collapsible section
     containing its visible items (skip a section entirely when it has no visible
     items).
- Collapsible mechanics: a module-level `const openCats = new Set<string>(["points",
  "economy", "towers", "slots", "troops"])` (all open by default; survives panel
  rebuilds, resets on reload — fine). Header = a full-width button row:
  `▸/▾ {Name} ({affordableCount})` toggling membership + `panelDirty = true`.
  `affordableCount` = visible items with `!maxed && cost <= g.currency`; keep it
  live by pushing an updater into `panelUpdaters` that rewrites the header text.
- `shopSig` must incorporate per-item visibility as it does now (unchanged logic
  covers new items automatically since they're in `SHOP_ITEMS`).

### 2. Playtest menu (`src/playtest.ts`)
Restructure `buildPlaytestPanel` into three parts:

**a) Game state (NEW — editable, not just increment buttons).** A section of
label+input rows bound to live `Game` fields:
`currency`, `points`, `meta.currency`, `baseHp`, `baseMaxHp`, `time`, `kills`,
`streak`, `meta.level` (note in its label: "takes effect next level").
- Each row: numeric input; `onchange` parses `Number`, ignores `NaN`, writes the
  field (e.g. `g.currency = v`).
- Live refresh: these values change every frame, but rewriting `input.value` while
  the user is typing would fight them — expose a
  `export function refreshPlaytest(g: Game): void` that updates each input's value
  ONLY when `document.activeElement !== input`, and call it from `refreshPanel`'s
  updater path in `src/ui.ts` (simplest: push the refreshers into the same
  `panelUpdaters` array via the builder — then no new export is needed; note
  `panelUpdaters` currently only runs for the shop panel: make `refreshPanel` run
  updaters for the playtest panel too).
- Keep the existing quick buttons (`+120s`, `+500 currency`, `+5 points`,
  `+100 meta`, reset, export) in this section — they complement setting exact
  values.

**b) Filter box.** A text input above the config groups; on input, re-filter rows
by case-insensitive substring match on the config path; groups with no matches
collapse/hide, groups with matches force-open. Filtering can simply toggle a
`hidden` class on rows — no rebuild.

**c) Config groups.** Instead of one flat list, group the flattened entries by
top-level key (`level`, `timer`, `base`, `economy`, `shop`, `nodeShop`, `slots`,
`towers`, `troops`, `enemies`, `meta`, `map` — derive dynamically from
`Object.keys(CONFIG)`, don't hardcode). Each group is collapsible (same pattern as
the shop: module-level `Set` of open groups, default **all closed** — the filter
box is the primary way in). Row rendering/editing logic is unchanged — reuse the
existing input builder per entry.

### 3. Styling (`src/style.css`)
- `.shop-cat` / `.pt-group` header buttons: full-width, subtle background,
  left-aligned, chevron; small `.badge` for the affordable count.
- `.pt-state-row` mirrors `.pt-row`.
- Keep it minimal and consistent with the existing dark theme — no new colors
  beyond existing CSS vars.

### 4. Docs
- `COMPONENTS.md`: `src/ui.ts` row (categorized collapsible shop) and
  `src/playtest.ts` row (game-state editor, filter, grouped config).

## Constraints
- No behavioral changes to purchases themselves — organization only (plus the new
  state-editing capability in the playtest menu).
- Panel rebuild discipline: the shop panel currently rebuilds only when
  `panelDirty` or `shopSig` changes — collapsing/expanding sets `panelDirty` rather
  than re-rendering inline, to stay within that pattern.
- `npm run build` clean.

## Verification (do all of it)
1. `npm run dev` (Browser pane may be hidden — use `td.*` hooks / `javascript_tool`).
2. Shop: sections render in order with only non-empty ones; collapse Troops →
   buy something in Slots → Troops stays collapsed (state survives the rebuild).
   Affordable counts tick down as currency is spent, without a rebuild.
3. Level-points section shows the timer row (and auto-spin row once Slots is
   unlocked, if the cadence plan is applied).
4. Playtest: set currency to `1234` via the input → HUD reads $1,234 next frame.
   Set base HP above max → allowed (or clamp — either way it must not crash).
   While an input is focused, its value doesn't get overwritten mid-typing; after
   blur it tracks live again.
5. Filter: type `spawn` → only matching rows visible, their groups auto-open;
   clear → groups return to remembered open/closed state.
6. Config editing still works after grouping (change `enemies.speed`, watch it
   take effect live).
7. `npm run build` clean.
