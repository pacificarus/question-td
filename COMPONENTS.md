# COMPONENTS.md — Question-Driven Tower Defense

Map of where every component lives, so a fresh session gets context cheaply.
Spec source of truth: the game spec document (§ references below match it).

## Stack
TypeScript + Canvas 2D, built with Vite, no engine. `npm run dev` to play,
`npm run build` to typecheck + bundle.

## Files

| File | Owns |
|---|---|
| `index.html` | Static layout: canvas, sidebar containers, overlay roots. No logic. |
| `src/style.css` | All styling (dark theme, panels, timer ring, slot reels). |
| `src/config.ts` | **Every tunable number** (§12): costs, damage, HP, curves, timer windows, meta pricing. `CONFIG_VERSION` gates save wipes. `applyConfigPatch` for runtime edits. |
| `src/types.ts` | Shared interfaces incl. the central `Game` state object. |
| `src/util.ts` | rng / math / formatting helpers, `uid()`. |
| `src/save.ts` | Meta persistence in localStorage, version-checked wipe (§12). |
| `src/path.ts` | Fixed enemy path waypoints, `posAt(d)`, base position, the 8 tower slot positions, meta-gated slot count. `normalAt(d)` / `posOnLane(d, lane)` add invisible parallel lanes (`CONFIG.enemies.lanes`/`laneSpacing`) so enemies/troops can walk side by side — movement stays 1-D on `d`; lanes only offset rendered x/y. |
| `src/question.ts` | Question timer core loop (§3): cycles, typed answers, payout on cycle completion, wrong-answer restart, streak counting, barracks trigger. |
| `src/slots.ts` | Slot machine (§5): reel pools per branch, spin queue/animation timing, jackpot detection, volley construction, cash/DoT/ricochet/nuke symbols, respins, shop effects (`addPlusProj`, `addSpecialSymbol`). |
| `src/towers.ts` | Towers & the Base (§6): variant chains, placeable variants, stats incl. heavy/crit, healer auras (`healerAurasAt`), friendly-boulder launching, base tower firing. AoE tower fires as a **ring pulse** (`fireTower`): damages every live enemy within range around the tower itself, no projectile; creates the chain group directly at pulse time (mirrors the old `impact()` pattern) when the Chain variant hits ≥2 enemies. |
| `src/troops.ts` | Troops (§7): barracks/spend-to-spawn, path walking + blocking + strike-first, merge/wizards/bursts, sacrifice benefits (`onFriendlyKillBenefits`), `damageTroop`, damage pools. |
| `src/enemies.ts` | Enemies (§8): spawner ramp, special-effect layering, group-size rules, draft option rolls, enemy behavior (fight/base pile-up/healer/boulder crush), chain timers. Lane assignment: random per spawn, ranked across lanes for group spawns, fanned out for split children; boulders always take the center lane. |
| `src/projectiles.ts` | Homing bullets, splash + chain creation, **global ricochet rules** (§5) incl. troop anchors, split-on-hit, friendly boulder rolling/standoff/troop crush. |
| `src/combat.ts` | Central `damageEnemy`/`killEnemy` pipeline: shields, shared vulnerability stacks (§11), crits + crit marks, chain sharing, execute, split-on-death, cash kill income, merge trigger. |
| `src/upgrades.ts` | Level-point trees (§4–7 `NODES` incl. node emoji `icon`s + `childrenOf`, unlock/activate, exclusivity), currency shop (`SHOP_ITEMS`, softened cost curves), timer-window point purchases, economy helpers (`currencyCyclePayout`, range/rate mults). Tower types (`towers.proj`/`towers.aoe`) and troop bases (`troops.bar` barracks, `troops.spend` spend-to-spawn) are their own depth-1 purchases under the system node; upgrades hang off them at depth 2/3. |
| `src/skilltree.ts` | Full-screen skill-tree overlay for point spending: radial node layout, ghost previews of locked branches, hover tooltips, unlock/activate detail card. Opens on every `startLevel` and from the sidebar button; sets `g.paused` while open (simulation halts, rendering/`refreshUI` keep running). |
| `src/meta.ts` | Meta currency payout formula and lasting upgrades (§9). |
| `src/game.ts` | Orchestrator: `createGame`, `startLevel` (full in-run reset, §2), draft scheduling/points (§4/§8), frame update order, win/lose → meta screen. |
| `src/render.ts` | Canvas drawing only, no logic. Draws `Game.rings` (expanding, fading purple circles) for the AoE tower's ring pulse. |
| `src/ui.ts` | All DOM except the skill tree: HUD, ring, toggle, slot box, currency shop panel (live, no pause), tower popup, draft banner, meta/victory overlay. Point spending moved to `src/skilltree.ts`. |
| `src/playtest.ts` | Playtest menu (§12): live CONFIG editing, export, save reset, cheats. |
| `src/debug.ts` | Read-only console hooks: `td.state()`, `td.enemies()`, `td.config`, … |
| `src/main.ts` | Bootstrap + requestAnimationFrame loop (dt × `CONFIG.timeScale`). |

## Key cross-system rules (§11)
- All enemy damage goes through `combat.damageEnemy` — shields, vuln stacks,
  crits, chains apply in one place. Slot & tower vuln upgrades share the same
  `enemy.vulnStacks` pool automatically.
- Ricochet rules live in `projectiles.ricochet` and apply to slot AND tower
  bounces, including sacrifice-path troop anchors (free bounce, kills troop).
- Friendly boulder ↔ enemy boulder standoff: `projectiles.updateProjectiles`
  (`fboulder` branch). Boulder growth from crushed troops feeds §7.

## Conventions
- Node ids: `slots.r5.aoe.match`, `towers.proj.heavy.boulder`, `troops.fast.bomb` …
  Unlock (points) then activate (currency); check gameplay effects with `has(g, id)`.
- Enemy special types are *effects* layered on one base enemy: `enemy.effects`.
- No per-kill currency by default (§9) — income is timer cycles, cash icons,
  sacrifice path only.
