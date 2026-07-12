# Question TD (MVP)

Real-time browser tower defense where a continuously cycling multiplication
question timer is the entire income engine. Built per the game spec; see
`COMPONENTS.md` for the code map.

## Run

```
npm install
npm run dev     # play at http://localhost:5173
npm run build   # typecheck + production bundle in dist/
```

## Playing

- Answer `a × b` in the input (Enter). A correct answer colors the ring; the
  payout (currency or a slot spin, per the toggle) fires when the cycle
  completes. Wrong answers just waste the cycle.
- Spend **level points** in *Upgrade paths* to unlock systems/branches, then
  **currency** to activate them. First point must unlock slots, towers, or
  troops.
- Click a map slot to place/swap towers (free). Barracks troops spawn on every
  correct answer once troops are active.
- Drafts at 4:00 (then every 5 min) add enemy types and grant points.
- Base dies → meta screen, retry the level. Beat the level → meta screen,
  next level. Everything in-run resets; only meta currency/upgrades and level
  progress persist.

## Tuning / debugging

- **Playtest menu** (sidebar button): edit any CONFIG value live (incl.
  `timeScale`), export the config JSON, reset the save, cheat buttons.
- **Console hooks**: `td.state()`, `td.enemies()`, `td.troops()`,
  `td.towers()`, `td.slots()`, `td.config`.
- All tunables live in `src/config.ts` (`CONFIG_VERSION` mismatch wipes saves).
