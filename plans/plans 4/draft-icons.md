# Draft-pool icons in the HUD with hover tooltips

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TypeScript + Canvas 2D browser tower defense).
Read `COMPONENTS.md` first. Key files: `src/enemies.ts`, `src/ui.ts`, `src/style.css`.
Dev: `npm run dev` · Build: `npm run build` · Console hooks: `td.state()`, `td.config`.

## Problem

The HUD's drafted-enemy readout (`hudEls["draftpool"]` in `src/ui.ts` `refreshUI`)
is just the text `drafted: 3` with a comma-joined native `title` tooltip. The
player can't see WHICH enemy types are in the pool at a glance, and there's no
explanation of what each does. Wanted: one icon per drafted effect at the top of
the screen; hovering shows the effect's name and a one-line description.

## Tasks

### 1. `src/enemies.ts` — icon + description maps
Next to `EFFECT_LABELS`, add (exported):

```ts
export const EFFECT_ICONS: Record<EnemyEffect, string> = {
  shieldSlot: "🛡🎰", shieldTroop: "🛡⚔", shieldTower: "🛡🏰",
  fast: "💨", split: "🧬", tank: "🦏", healer: "💚",
  highDamage: "💢", ranged: "🏹", boulder: "🪨",
};
export const EFFECT_DESCS: Record<EnemyEffect, string> = {
  shieldSlot: "Takes 65% less damage from slot projectiles.",
  shieldTroop: "Takes 65% less damage from troops.",
  shieldTower: "Takes 65% less damage from towers and the base.",
  fast: "Much faster but frailer; arrives in packs.",
  split: "Splits into two smaller enemies on death (twice).",
  tank: "Hugely more HP, slightly slower; towers prioritize it.",
  healer: "Periodically heals nearby enemies.",
  highDamage: "Hits troops and the base 2.5× harder.",
  ranged: "Stops at range and shoots troops (denies strike-first).",
  boulder: "Rolling mass that crushes troops and enemies alike.",
};
```

`Record<EnemyEffect, ...>` forces completeness — if the turret-enemy plan
(`turret-enemy.md`) was applied first, the compiler will demand `turret` /
`turretForm` rows: use `turret: "🗼"` / `"Deploys into a stationary turret when
killed."` and `turretForm: "🗼"` / `"Stationary ranged turret; must be destroyed."`.
(If that plan isn't applied yet, skip those rows — the type won't include them.)

The 65%/2.5× numbers mirror `CONFIG.enemies.shieldResist` / `highDamage.dmgMult`;
they're display strings, fine to hardcode (tuning rarely touches them, and the
playtest menu shows live values).

### 2. `src/ui.ts` — icon chips + shared tooltip
- In `refreshUI`, replace the two `hudEls["draftpool"]` lines with a
  rebuild-on-signature pattern (same idiom as the spawn-row rebuild just below it):
  - `sig = g.draftPool.join(",")`; when `dataset.sig` differs, rebuild:
    - Empty pool → muted text "no specials yet" (unchanged look).
    - Otherwise a `span.draft-icon` per effect, textContent = `EFFECT_ICONS[e]`,
      plus `title = EFFECT_LABELS[e]` as a fallback tooltip.
- Styled hover tooltip (imitate the skill tree's, but simpler — no delay logic):
  - `initUI`: create one `div#hud-tip.hidden` appended to `document.body`.
  - Each chip: `mouseenter` fills the tip with `<b>{label}</b>` line +
    desc line (`EFFECT_LABELS` / `EFFECT_DESCS`), unhides it, positions it fixed
    below the chip's `getBoundingClientRect()` (clamp x to the viewport, flip
    above if it would overflow the bottom — the HUD is at the top, so below is
    the normal case); `mouseleave` hides it. Build the two lines with
    `textContent` on child divs — no `innerHTML` with dynamic strings.
- Bonus (small, do it): the draft banner (`refreshDraftBanner`) prefixes icons —
  single-option text becomes `${EFFECT_ICONS[o]} ${EFFECT_LABELS[o]} incoming!`
  and each choice button gets `${EFFECT_ICONS[o]} ${EFFECT_LABELS[o]}`.

### 3. `src/style.css`
- `.draft-icon`: inline-flex chip, ~18px font, 2–3px padding, subtle rounded
  background (existing panel tones), `cursor: default`, small gap between chips.
- `#hud-tip`: fixed, dark panel background + border like `#st-tooltip`, max-width
  ~240px, 12px font, `z-index` above the HUD, `pointer-events: none`.

### 4. Docs
- `COMPONENTS.md`: `src/ui.ts` row — draft pool renders as hoverable icon chips.

## Constraints
- Pure UI + data maps; no gameplay logic changes.
- Don't disturb the `hudEls` skeleton order (`mk("draftpool")` stays where it is).
- `npm run build` clean.

## Verification (do all of it)
1. `npm run dev` (Browser pane may be hidden — use `td.*` hooks / `javascript_tool`).
2. Fresh level shows "no specials yet". Force a pool:
   `td.state().draftPool.push("tank", "healer", "ranged")` → three chips appear
   (🦏 💚 🏹) within a frame.
3. Hover a chip → tooltip shows the name and description below it; leaving hides
   it. Tooltip never overflows the left/right viewport edge.
4. Let a real draft fire (or `td.state().time = 250`) → banner shows icon +
   label; with a draftChoice meta tier, choice buttons show icons too.
5. Chips persist across pauses/skill-tree opens and reset on a new level.
6. `npm run build` clean.
