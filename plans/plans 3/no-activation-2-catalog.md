# Remove activation costs — part 2: full per-node upgrade catalog

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
**Prerequisite:** `plans/no-activation-1-core.md` is applied (`upVal`, `NODE_ITEMS`,
`CONFIG.nodeShop` exist; `has()` = unlocked; ricoBounces/slotCrit/nukeDmg already converted).
Read `COMPONENTS.md` first. Key files: `src/config.ts`, `src/upgrades.ts`, plus the
call-site files named per row below.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

## Problem

Part 1 built the framework and converted three exemplars. This part converts every
remaining node whose effect has a meaningful magnitude: the node unlock grants a
modest base value and a repeatable currency item scales it. Nodes that are purely
binary (pool choice, tower/unit types, symbol replacements, wizards, full-share)
stay binary — unlock = full effect, no item.

All numbers below are tuning placeholders (§13) — enter them exactly as given; they
were chosen so ~2–3 buys reach the pre-refactor power level.

## The catalog

For each row: add the `CONFIG.nodeShop` entry, add the `NODE_ITEMS` def, **delete
the old CONFIG key** (middle column) and swap every use site to `upVal(g, id)`.
Find use sites with grep on the old key name; the primary file is listed.

### Slots (soften: softenSlots — automatic via `softenFor`)

| item id | replaces CONFIG key | node gate | start | per | cap | base$ | growth | primary call site |
|---|---|---|---|---|---|---|---|---|
| `slotAoeRadius` | `slots.aoeRadius` (38) | `slots.r5.aoe` | 24 | 7 | 52 | 20 | 1.5 | `src/slots.ts` (`aoe =` line) |
| `slotDotDps` | `slots.dotDps` (3) | `slots.r5.dot` | 2 | 1 | 8 | 20 | 1.6 | `src/combat.ts` `applyDotStack` |
| `slotMatchAmp` | `slots.matchAmpMult` (1.6) | `slots.r5.aoe.match` | 1.3 | 0.15 | 2.2 | 30 | 1.7 | `src/slots.ts` `resolveSpin` |
| `slotStreakCap` | `slots.streakCap` (12) | `slots.r5.aoe.streak` | 6 | 3 | 18 | 25 | 1.6 | `src/slots.ts` (`streakPerAnswer` stays) |
| `slotDotDur` | `slots.dotDurLongSec` (8) | `slots.r5.dot.longer` | 6 | 1.5 | 12 | 20 | 1.5 | `src/combat.ts` `applyDotStack` |
| `slotDotStack` | `slots.dotPerStackBonus` (0.6) | `slots.r5.dot.stack` | 0.3 | 0.15 | 1.2 | 30 | 1.7 | grep — dot ticking (likely `src/enemies.ts`) |
| `cashKill` | `slots.cashKillIncome` (3) | `slots.r15.cash.kill` | 2 | 1 | 8 | 25 | 1.6 | `src/combat.ts` `killEnemy` |

### Shared vulnerability (special case — one item, two gate nodes)

| item id | replaces | gate | start | per | cap | base$ | growth |
|---|---|---|---|---|---|---|---|
| `vulnStack` | `towers.vulnPerStack` (0.02) | `slots.r15.cash.vuln` **OR** `towers.proj.heavy.vuln` | 0.01 | 0.005 | 0.04 | 35 | 1.8 |

The §11 shared-pool rule means one item scales both sources. `NODE_ITEMS` defs gate
on a single node — give this row `node: "slots.r15.cash.vuln"` plus a custom
visibility: extend the generator so a def may carry `orNode?: string` and the
generated `visible` is `has(node) || has(orNode)`. Soften: hardcode `null` for this
one (it straddles systems) — add an optional `soften?: string | null` to the def
that overrides `softenFor` when present. Call site: `damageEnemy` in
`src/combat.ts` (`vulnMaxStacks` stays in CONFIG).

### Towers (soften: softenTower)

| item id | replaces CONFIG key | node gate | start | per | cap | base$ | growth | primary call site |
|---|---|---|---|---|---|---|---|---|
| `towerCrit` | `towers.crit.chance` (0.2) | `towers.proj.crit` | 0.10 | 0.05 | 0.35 | 35 | 1.9 | `src/towers.ts` `fireTower` |
| `towerCritBounces` | `towers.crit.bounces` (3) | `towers.proj.crit` | 1 | 1 | 4 | 40 | 2.0 | `src/towers.ts` `fireTower` (round with `Math.round`) |
| `execThreshold` | `towers.executeThreshold` (0.1) | `towers.proj.crit.exec` | 0.06 | 0.02 | 0.16 | 45 | 2.0 | `src/combat.ts` `damageEnemy` |
| `shareRange` | `towers.shareRangeBonus` (0.25) | `towers.proj.crit.share` | 0.15 | 0.05 | 0.40 | 25 | 1.6 | `src/upgrades.ts` `towerRangeMult` |
| `heavyDmg` | `towers.heavy.dmgMult` (4.5) | `towers.proj.heavy` | 3.0 | 0.5 | 6.5 | 30 | 1.7 | `src/towers.ts` `towerStats` (`intervalMult` stays) |
| `boulderRate` | `towers.boulder.interval` (12) | `towers.proj.heavy.boulder` | 14 | **-1.5** | **6** | 35 | 1.8 | `src/towers.ts` `updateTowers` (negative per — cap is the floor; `upVal` from part 1 already clamps toward cap) |
| `healRate` | `towers.healer.healPerSec` (9) | `towers.aoe.heal` | 6 | 2 | 16 | 25 | 1.6 | `src/towers.ts` `updateTowers` |
| `markMult` | `towers.healMarkCritMult` (3) | `towers.aoe.heal.mark` | 2 | 0.5 | 4 | 30 | 1.7 | `src/combat.ts` `damageEnemy` |
| `troopArmor` | `towers.healArmor` (0.35) | `towers.aoe.heal.armor` | 0.25 | 0.05 | 0.50 | 30 | 1.7 | `src/troops.ts` `damageTroop` |
| `chainShare` | `towers.chain.shareFrac` (0.3) | `towers.aoe.chain` | 0.20 | 0.05 | 0.50 | 30 | 1.7 | `src/combat.ts` `damageEnemy` (`chain.durSec` stays) |
| `chainSlow` | `towers.chainSlowPerStack` (0.08) | `towers.aoe.chain.slow` | 0.05 | 0.02 | 0.15 | 25 | 1.6 | `src/combat.ts` `enemySpeed` (`chainSlowCap`/`chainSlowDurSec` stay) |

`chainShare` extra: give its def `hideIf: (g) => has(g, "towers.aoe.chain.full")` —
full share overrides the fraction to 1.0 (`chainFullShareFrac`, unchanged), so the
partial-share item is dead weight once Full share is owned.

`enemySpeed(e)` in `src/combat.ts` has no `g` parameter — `chainSlow` needs one.
Change the signature to `enemySpeed(g: Game, e: Enemy)` and update its callers
(grep `enemySpeed(`; they're in `src/enemies.ts`).

### Troops (soften: softenTroop)

| item id | replaces CONFIG key | node gate | start | per | cap | base$ | growth | primary call site |
|---|---|---|---|---|---|---|---|---|
| `mergePower` | `troops.mergeDmgMult` (1.9) | `troops.bar.merge` | 1.6 | 0.1 | 2.4 | 30 | 1.7 | `src/troops.ts` `makeTroop` |
| `burstDmg` | `troops.burstDmgPerTier` (18) | `troops.bar.merge.burst` | 12 | 4 | 32 | 25 | 1.6 | `src/troops.ts` `tryMerge` |
| `sacCur` | `troops.sacCurrency` (2) | `troops.bar.sac.cur` | 1 | 1 | 5 | 20 | 1.6 | `src/troops.ts` `onFriendlyKillBenefits` (two uses: amount + float text) |
| `poolDps` | `troops.poolDps` (10) | `troops.bar.sac.pool` | 6 | 3 | 18 | 25 | 1.6 | `src/troops.ts` `onFriendlyKillBenefits` |
| `stunDur` | `troops.stunDurSec` (1.3) | `troops.health.stun` | 1.0 | 0.25 | 2.5 | 25 | 1.6 | `src/troops.ts` `troopAttack` |
| `aggroHp` | `troops.aggroHpMult` (1.6) | `troops.health.aggro` | 1.4 | 0.2 | 2.6 | 25 | 1.6 | `src/troops.ts` `makeTroop` |
| `fastVuln` | `troops.fastVulnPct` (0.2) | `troops.fast.vuln` | 0.15 | 0.05 | 0.40 | 25 | 1.6 | `src/combat.ts` `damageEnemy` |
| `bombDmg` | `troops.bombDmg` (45) | `troops.fast.bomb` | 30 | 10 | 70 | 25 | 1.6 | `src/troops.ts` `onTroopDeath` |

`mergePower` extra: `troops.mergeHpMult` (1.45) should scale in step without a
second item. Keep `mergeHpMult` OUT of nodeShop; in `makeTroop` compute
`hpMult = 1 + (upVal(g, "mergePower") - 1) * 0.75` and delete the CONFIG key.
(`makeTroop` already has `g`.)

## Additional tasks

1. **Names/descs for `NODE_ITEMS`** — write short player-facing ones, e.g.
   "Splash radius — +7 slot splash radius", "Execute threshold — +2% HP execute
   cutoff", "Boulder cooldown — launches 1.5s sooner". Percentages formatted as
   percentages in descs.
2. **`NODES` desc cleanup** in `src/upgrades.ts` — these hardcode numbers that are
   now variable; reword without numbers:
   - `towers.proj.crit`: "…projectiles ricochet 3 times." → "…projectiles can
     ricochet; chance and bounces scale in the shop."
   - `towers.proj.crit.exec`: "at 10% HP" → "at low HP (threshold upgradable)".
   - `towers.aoe.heal.mark`: "3× crit damage" → "amplified crit damage".
   - `troops.fast.vuln`: "+20% damage taken, 100% crit rate" → "take extra damage
     and are always crit".
3. **Leftover-key sweep**: after all swaps, grep each deleted CONFIG key name across
   `src/` — zero hits (the playtest menu reflects CONFIG generically and needs no
   edits; deleted keys simply vanish from it, `nodeShop` entries appear).

## Constraints
- Binary nodes get **no** items: `slots.r5`, `slots.r15`, `slots.r5.dot` (the
  symbol swap itself), `slots.r15.cash`, `slots.r15.rico` (bounce item exists from
  part 1; the base rules `ricoRange`/`ricoDmgGrowth`/`ricoSplitCount` stay CONFIG),
  tower/unit type nodes, `towers.aoe.chain.full`, `troops.bar.merge.wizard`,
  `troops.bar.sac`, and all depth-0 nodes.
- Don't touch the generic shop items or the cadence/point purchases.
- No `CONFIG_VERSION` bump. `npm run build` clean.

## Verification (do all of it)
1. `npm run dev`; playtest `+5 points` / `+500 currency` (Browser pane may be
   hidden — use `td.*` hooks / `javascript_tool`).
2. Spot-check one item per system end to end:
   - Slots: unlock 1–5 → Small AoE. Splash radius starts small; buy `slotAoeRadius`
     twice → visibly wider splash (`td.config.nodeShop.slotAoeRadius` + watch hits).
   - Towers: unlock Projectile → Crit. Crit rate ≈10%, bounces once; buy
     `towerCritBounces` → twice. Execute node kills at 6% not 10%.
   - Troops: Barracks → Merge; merged troop damage reflects 1.6× base; one
     `mergePower` buy → 1.7× dmg and hp visibly higher.
3. Shared vuln: with ONLY `towers.proj.heavy.vuln` unlocked the `vulnStack` item is
   visible; also visible with only `slots.r15.cash.vuln`; hidden with neither.
4. `chainShare` disappears from the shop when Full share is unlocked.
5. Shop shows each item only after its node is unlocked; costs follow the table;
   soften metas still flatten curves (buy a `softenSlots` tier, recheck a slots item).
6. Grep sweep from Additional task 3 returns zero hits; `npm run build` clean.
