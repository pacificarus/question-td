# New enemy: Turret — deploys into a stationary ranged form on death

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/types.ts`, `src/config.ts`, `src/enemies.ts`,
`src/combat.ts`, `src/render.ts`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

## Problem / design intent

Every current special dies and is gone. The Turret punishes *where* you kill it:
a draftable walker that, when killed, deploys as a **stationary ranged enemy with
more health** at the spot it died. Kill it early up the path and the deployed
form sits harmlessly far from your troops; let it walk deep before killing it and
you've built the enemy a gun nest next to your base (and a deployed turret killed
while enemies pile at the base keeps dealing base damage until cleared). The
squeeze: prioritize turret walkers early or pay twice later. Both forms must die
for the level to end (the win check is `enemies.length === 0` — automatic).

Two effect ids: `"turret"` (draftable walker) and `"turretForm"` (the deployed
form — internal, never draftable, never rolled by the spawner).

## Background you need

- `EnemyEffect` union: `src/types.ts`. `SPECIAL_POOL` / `EFFECT_LABELS` /
  `spawnEnemy` / `updateEnemies` / `groupSize`: `src/enemies.ts`. Death pipeline:
  `killEnemy` in `src/combat.ts` — it already spawns split children from inside
  the enemy update loop (`spawnSplitChildren` pushes to `g.enemies` mid-iteration
  safely), so spawning the deployed form there follows an existing precedent.
- Ranged behavior already exists: in `updateEnemies`, `isRanged` enemies stop and
  shoot the nearest troop in `CONFIG.enemies.ranged.range` instead of walking into
  melee. A stationary ranged enemy is exactly that behavior with `speed = 0` —
  the movement lines all advance by `enemySpeed(g, e) * dt`, which is 0.
- Draft UI (banner + pool readout) is fully driven by `SPECIAL_POOL` +
  `EFFECT_LABELS` (+ `EFFECT_ICONS`/`EFFECT_DESCS` if `draft-icons.md` is applied).

## Tasks

### 1. `src/types.ts`
- `EnemyEffect` union: add `| "turret" | "turretForm"` (comment: turretForm is
  the deployed body, internal only).

### 2. `src/config.ts` — `enemies` section
```ts
turret: {
  formHpMult: 2.2, // deployed HP = walker maxHp * this
  range: 110,      // deployed form's shooting range (walker fights melee)
  dmgMult: 1.0,    // deployed damage vs troops
  radiusBonus: 3,  // deployed form renders/hits a bit bigger
},
```

### 3. `src/enemies.ts`
- `SPECIAL_POOL`: add `"turret"` (NOT `"turretForm"`).
- `EFFECT_LABELS`: `turret: "Turret (deploys on death)"`,
  `turretForm: "Deployed turret"`. If `EFFECT_ICONS`/`EFFECT_DESCS` exist
  (draft-icons plan), add rows there too: `"🗼"` for both; descs — walker:
  "Deploys into a stationary turret when killed."; form: "Stationary ranged
  turret; must be destroyed." (`Record<EnemyEffect, …>` will refuse to compile
  until you do — that's the reminder.)
- `spawnEnemy`: after the existing effect-stat lines, add
  `if (effects.includes("turretForm")) { speed = 0; radius = c.radius + c.turret.radiusBonus; dmg *= c.turret.dmgMult; }`
  (hp comes from `opts.hp` at the transform site — no hp line here).
- `updateEnemies`:
  - `const isRanged = e.effects.includes("ranged") || e.effects.includes("turretForm");`
  - The stop-range for the fight check: turretForm uses `c.turret.range`, plain
    ranged keeps `c.ranged.range` (both the `nearestTroopInRange(...)` call and
    the `stopRange` ternary).
  - No other movement changes: with `speed = 0`, walking branches advance 0, and
    a turretForm spawned past base contact naturally enters the existing
    `state === "base"` pile-up branch and deals `baseDps` — intended, leave it.
- `groupSize` / `rollEffects`: no changes. Turret layers with other drafted
  effects like any special (a fast-pack of turrets is legitimate late-level
  chaos); the deployed form deliberately does NOT inherit those extra effects
  (see Task 4).

### 4. `src/combat.ts` — `killEnemy`
After the `split` children block (order chosen so a split+turret walker both
splits AND deploys — fine and fun), add:

```ts
// Turret: the walker deploys as a stationary ranged form where it died.
// Suppressed for crush kills (same rule as split children). The deployed form
// gets ONLY turretForm — drafted extras (shields etc.) die with the walker.
if (e.effects.includes("turret") && !opts.crushed) {
  spawnEnemy(g, ["turretForm"], { d: e.d, lane: e.lane, hp: e.maxHp * CONFIG.enemies.turret.formHpMult });
  g.floats.push({ x: e.x, y: e.y - 10, t: 0.9, text: "deployed!", color: "#f59e0b" });
}
```

`combat.ts` currently imports `spawnSplitChildren` from `./enemies` — add
`spawnEnemy` to that import (no cycle: enemies.ts imports combat.ts functions,
combat.ts importing enemies.ts values already happens).

Note `turretForm` never includes `"turret"`, so a deployed turret's death cannot
chain another deployment. `maxHp` (not current hp) drives the deployed HP, so
DoT-finished walkers deploy at full strength.

### 5. `src/render.ts`
- `ENEMY_COLORS` (top of file): add `["turretForm", "#f59e0b"], ["turret", "#eab308"]`
  — insert them FIRST in the array (first match wins, and both forms should read
  amber over any other layered effect color).
- Enemy draw loop: turretForm draws as a **square** (`fillRect` centered,
  side `= e.radius * 2`) instead of the circle, plus a faint range hint:
  `strokeStyle "rgba(245,158,11,0.15)"`, circle of `CONFIG.enemies.turret.range`.
  All the existing overlays (shield rings, status ticks, HP bar) stay as-is.

### 6. Docs
- `COMPONENTS.md`: `src/enemies.ts` row — mention the turret walker/deployed pair.

## Constraints
- `turretForm` must never enter `SPECIAL_POOL`, `draftOptions`, or `rollEffects`
  output — it exists only via the transform.
- Both kills count toward `g.kills` (automatic — two `killEnemy` calls; leave it:
  the payout is compensation for fighting the enemy twice).
- No `CONFIG_VERSION` bump. `npm run build` clean.

## Verification (do all of it)
1. `npm run dev` (Browser pane may be hidden — use `td.*` hooks / `javascript_tool`).
2. Force-draft it: `td.state().draftPool.push("turret")`, then
   `td.state().time = 320` (past `specialsStartSec`) — amber walkers appear.
3. Kill one mid-path (place towers / let slots work): a bigger amber **square**
   appears at the death spot with a full HP bar ≈2.2× the walker's max, never
   moves, and shows the faint range circle.
4. Send troops (spend-to-spawn) into its range → it shoots them from ~110 units
   (troops take hits before reaching melee). Out-of-range troops are ignored.
5. Kill the deployed form → it dies for good (no second deployment), kill counter
   incremented twice total for the pair.
6. Boulder crush: let an enemy boulder roll over a turret walker → NO deployment
   (crushed suppression), same as split children.
7. End-of-level: with the spawner stopped and only a deployed turret alive, the
   level does NOT end until it's destroyed.
8. Draft UI shows "Turret (deploys on death)" in the banner (and an icon chip if
   the draft-icons plan is applied).
9. `npm run build` clean.
