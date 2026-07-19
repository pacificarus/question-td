# Share range rework: linked targeting instead of a global range buff

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/towers.ts`, `src/upgrades.ts`, `src/render.ts`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

## Problem / design intent

`towers.proj.crit.share` currently gives ALL towers +X% range while one share
tower is placed (the `g.towers.some(...)` block in `towerRangeMult`,
`src/upgrades.ts`) — a passive stat stick you place once and forget.

New behavior: **Share towers form a targeting network.** A tower with the Share
upgrade may attack any enemy inside its OWN range **or inside any other Share
tower's range**. No tower gets a flat range increase anymore. The squeeze-release:
one share tower does nothing special (release comes at the second one), and
placement becomes a real decision — two share towers on opposite map arms cover
each other's lanes, at the price of both being the crit-line variant.

The `shareRange` node-shop item is repurposed: instead of "+% range to all
towers", each buy grows the **Share towers' own circles** by +5% — which widens
the whole network.

## Background you need

- Proj-tower firing: `fireTower` in `src/towers.ts` — `pickTarget(g, x, y, range)`
  scores enemies (tank priority `1e6` + distance-along-path `e.d`) within
  `range + e.radius` of a point. Bullets home (`newBullet` with a target id), so
  firing at a far target from the tower's own position simply means longer travel
  — no other changes needed.
- `chainHas(t, "share")` identifies share towers (variant chain fragment match).
- `towerStats` computes per-tower range with `towerRangeMult(g)`.

## Tasks

### 1. `src/upgrades.ts`
- `towerRangeMult`: delete the share block (the `g.towers.some(... "towers.proj.crit.share" ...)` multiply). The function keeps only the
  `towerRange` shop-buy scaling.
- `NODES` desc for `towers.proj.crit.share` →
  "Share towers can attack enemies inside any other Share tower's range."
- `NODE_ITEMS` desc for `shareRange` → "+5% range for Share towers per buy."
  (`CONFIG.nodeShop.shareRange` values are unchanged — same knob, new meaning.)

### 2. `src/towers.ts`
- `towerStats`, proj branch: after computing `range`, add
  `if (chainHas(t, "share")) range *= 1 + upVal(g, "shareRange");`
  (import list already has `upVal`).
- New helper below `pickTarget`:
  ```ts
  /** Share network: best target inside ANY other Share tower's own circle. */
  function pickShareTarget(g: Game, self: TowerInstance): Enemy | null {
    let best: Enemy | null = null;
    let bestScore = -Infinity;
    for (const o of g.towers) {
      if (!o || o === self || o.type !== "proj" || !chainHas(o, "share")) continue;
      const p = slotPos(o.slot);
      const r = towerStats(g, o).range;
      const cand = pickTarget(g, p.x, p.y, r);
      if (cand) {
        const score = (cand.effects.includes("tank") ? 1e6 : 0) + cand.d;
        if (score > bestScore) { bestScore = score; best = cand; }
      }
    }
    return best;
  }
  ```
- `fireTower`, proj branch: own-range target first, network second:
  ```ts
  let target = pickTarget(g, p.x, p.y, stats.range);
  if (!target && chainHas(t, "share")) target = pickShareTarget(g, t);
  if (!target) return;
  ```
  (rest of the branch unchanged — the bullet homes to the far target.)
- The Base tower does not participate (no change to its firing block).

### 3. `src/render.ts` — make the network legible
- In the tower-slot draw loop, after drawing a placed tower: if the tower is a
  share variant (`chainHas(t, "share")`), draw a faint dashed link line to every
  OTHER placed share tower with a higher slot index (avoids double-drawing):
  `strokeStyle "rgba(77,163,255,0.18)"`, `setLineDash([5, 5])`, line between the
  two slot centers, then `setLineDash([])`. Import `chainHas` if not already.
- Range circles already render per-tower from `towerStats`, so a share tower's
  grown circle (from `shareRange` buys) shows automatically.

### 4. Docs
- `COMPONENTS.md`: `src/towers.ts` row — share towers form a linked-targeting
  network (no global range buff).

## Constraints
- Only proj-type share towers join the network (the share node lives under the
  proj/crit branch, so this is automatic — keep the `o.type !== "proj"` guard
  anyway for safety).
- No change to `CONFIG.nodeShop.shareRange` numbers. No `CONFIG_VERSION` bump.
- `npm run build` clean.

## Verification (do all of it)
1. `npm run dev`; playtest `+5 points` / `+500 currency` (Browser pane may be
   hidden — use `td.*` hooks / `javascript_tool`).
2. Unlock through Projectile → Crit → Share range; buy 2+ tower slots; place TWO
   Share towers on distant slots (e.g. slot 1 top-left area and slot 4 right side).
   A dashed link line connects them.
3. Let an enemy walk inside tower B's circle while far outside tower A's: **both**
   towers shoot it (watch bullets stream from A across the map).
4. Remove tower B → tower A immediately stops firing at enemies outside its own
   circle (network needs 2+).
5. Regression: place a Share tower plus a plain Projectile tower → the plain
   tower's range circle is NOT enlarged (old global buff gone); the generic
   "Range" shop item still grows everything.
6. Buy the reworked "+5% range for Share towers" item → only the share towers'
   circles grow (visible on canvas).
7. Tank priority survives the network path: a tank in the partner's circle pulls
   the shot over a closer-to-base normal enemy in the same circle.
8. `npm run build` clean.
