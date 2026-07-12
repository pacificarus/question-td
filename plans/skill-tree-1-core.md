# Part 1 — Full-screen skill tree (core, functional)

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first — it maps every module. Key files for this task: `src/ui.ts`, `src/upgrades.ts`, `src/game.ts`, `src/types.ts`, `src/style.css`, `src/question.ts`.
Dev: `npm run dev` (http://localhost:5173) · Typecheck/build: `npm run build` · Console hooks: `td.state()`, `td.config`.

## Goal

Replace the side-panel "Upgrade paths" list (`buildPathsPanel` in `src/ui.ts`) with a **full-screen skill-tree overlay** that pauses the game. It opens automatically at the start of every life/level and on demand from a sidebar button. Nodes are symbols laid out radially; only children of unlocked nodes are permanently visible; clicking a locked node previews its children as ghosts; hovering shows info; selecting a node lets the player unlock (level points) and activate (currency) it — reusing the existing `unlockNode` / `activateNode` / `nodeStatus` logic in `src/upgrades.ts` unchanged.

## Background you need

- Upgrade nodes are defined in `NODES` in `src/upgrades.ts` (ids like `slots.r5.aoe`, `towers.proj.crit.exec`, `troops.bar.merge`). Each has `depth` (0 = system unlock), `parent`, `exGroup` (exclusivity), `name`, `desc`. Point cost = `nodePointCost`, currency cost = `nodeCurrencyCost`, state machine = `nodeStatus(g, id)` returning `active | unlocked | available | locked`.
- `unlocked` = bought with level points; `activated` = additionally bought with in-game currency. Both live on the `Game` object (`src/types.ts`).
- `startLevel(g)` in `src/game.ts` fully resets a run. The meta-screen "Start level" button in `refreshOverlay` (`src/ui.ts`) calls it.
- The main loop (`src/main.ts`) ticks `updateGame(g, dt)` every frame; `updateGame` early-returns when `g.phase !== "combat"`.
- The in-game **currency shop** (`buildShopPanel`) stays exactly as is — live, no pause. Timer-window point purchases stay in the shop (spec §4).

## Tasks

### 1. Pause support
- `src/types.ts`: add `paused: boolean` to `Game`.
- `src/game.ts`: init `paused: false` in `createGame`; in `startLevel` set `g.paused = true` (the tree opens on every new life); in `updateGame` early-return when `g.paused` (after the phase check). Rendering and `refreshUI` keep running.
- `src/ui.ts` answer-input handler: also ignore Enter while `g.paused` (otherwise answering while paused would trigger barracks spawns).

### 2. Node icons + child lookup
- `src/upgrades.ts`: add `icon: string` (emoji) to `TreeNode` and every entry in `NODES` — pick distinct, thematic emoji (e.g. slots 🎰, 1–5 🎯, 1–15 🔢, AoE 💥, DoT ☠️, cash 💰, ricochet 🪃, nuke ☢️, crit ⚡, towers 🏰, heavy 🔨, boulder 🪨, healer 💚, chain ⛓️, troops ⚔️, merge 🔗, wizard 🧙, sacrifice 🩸, health 🛡️, fast 👟, bomb 💣 …).
- Export `childrenOf(id: string): TreeNode[]` (build a parent→children map once from `NODES`).

### 3. New module `src/skilltree.ts`
Owns the overlay entirely. API: `initSkillTree(g)`, `openSkillTree(g, originEl?: HTMLElement)`, `closeSkillTree(g)`, `refreshSkillTree(g)` (called each frame from `refreshUI`).

- **DOM**: a fixed full-viewport root `#skill-tree` (z-index above sidebar, below nothing else that matters), containing one "world" div of fixed logical size (1400×900, centered at 700,450) holding an `<svg>` edge layer plus absolutely positioned node buttons. Scale the world to fit the viewport: `transform: scale(min(vw/1400, vh/900))`, recomputed on resize.
- **Layout** (static, computed once per open): start node at center. The three system nodes (`slots.base`, `towers.base`, `troops.base`) at radius ~170, equally spaced at angles -90°, 30°, 150°. Children fan outward: each node's children are placed at `parentRadius + ~150`, spread within an angular sector centered on the parent's own angle; allocate sector width proportional to each child's leaf count so branches don't collide (towers has 4 depth-1 children × 2 leaves — the widest fan). Keep all angles/radii as constants at the top of the file for easy tuning.
- **Visibility rules**:
  - Start node + all depth-0 system nodes: always visible.
  - A node is **permanently visible** if its parent is unlocked (`g.unlocked.has(parent)`).
  - Clicking a visible node that is *not* unlocked toggles a **ghost preview** of its immediate children (semi-transparent, non-interactive, no tooltip needed beyond name).
  - When a node gets unlocked, its children become permanently visible (Part 2 animates this; here they may simply appear).
  - Exclusivity-locked siblings (status `locked` with an unlocked `exGroup` sibling) stay visible but grayed with a 🔒 overlay.
- **Node states → CSS classes**: `active` (green ring), `unlocked` (amber ring — needs currency activation), `available` (white, pulses if affordable), `locked` (gray), `ghost`.
- **Edges**: SVG lines from parent to child, gray by default, green when the child is active, dashed for ghosts.
- **Hover tooltip**: small div near the node with name, desc, and cost/status line ("Unlock: 2 pts", "Activate: 25$", "Active", or the lock reason).
- **Selection & purchase**: clicking a purchasable node selects it and shows a **detail card** (fixed, bottom center): icon, name, desc, and an action button wired to `unlockNode(g, id)` / `activateNode(g, id)`. After a successful unlock, re-render so children appear and the card switches to the Activate state.
- **Header bar** on the overlay: current level points (◈) and currency ($), plus a prominent "Resume game" close button. Esc also closes.
- Open/close sets `g.paused = true/false` (only while `g.phase === "combat"`; opening from the meta screen isn't a case — it only opens in combat).

### 4. Wiring in `src/ui.ts`
- Delete `buildPathsPanel` and the `"paths"` member of the `panel` union; remove now-unused imports (`NODES`, `nodeStatus`, `nodePointCost`, `nodeCurrencyCost`, `unlockNode`, `activateNode` — keep any that the shop still uses).
- Replace the "Upgrade paths (points)" menu button with a "Skill tree (points)" button calling `openSkillTree(g, btn)`.
- In `initUI`, call `initSkillTree(g)`. In `refreshUI`, call `refreshSkillTree(g)`.
- Meta-screen "Start level" button: after `startLevel(g)`, call `openSkillTree(g)` (this is the "first thing you see each life"; `startLevel` already set `paused`).
- While the tree is open, it should visually cover the map; the sidebar may remain visible underneath/beside — fine either way, but the overlay must span the full window.

### 5. Docs
- Update `COMPONENTS.md`: new `src/skilltree.ts` row; note the pause behavior and that `ui.ts` no longer owns the paths panel.

## Constraints
- No gameplay/logic changes beyond the `paused` flag — all purchase rules stay in `upgrades.ts`.
- All new magic numbers (radii, angles, sizes) as named constants; no changes to `src/config.ts` needed (this is UI, not game tuning).
- Keep TypeScript strict-clean: `npm run build` must pass.

## Verification (do all of it)
1. `npm run dev`, open the game. Note: in the harness Browser pane the document may be hidden — the loop uses `setInterval`, so `td.*` console hooks work; drive the UI via `javascript_tool` clicks if screenshots fail.
2. Start a level from the meta screen → skill tree is open, game paused: `td.state().time` stays frozen; only the start node + 3 system nodes visible.
3. Click "Troops" (locked) → ghost children preview toggles.
4. Select "Troops" → detail card → Unlock (1 pt) → its children (Barracks Merge/Sacrifice, Health, Fast) become visible; card offers Activate (15$).
5. Cheat currency via Playtest menu (+500) → Activate works; node turns active.
6. Unlock one of an exclusive pair (e.g. Barracks: Merge) → sibling (Sacrifice) grays with lock.
7. Close (button and Esc) → game resumes (`time` advances); reopen from the sidebar button → paused again.
8. While paused, pressing Enter in the answer box does nothing.
9. Timer-window purchase still lives in the currency shop and still works.
10. `npm run build` passes clean.
