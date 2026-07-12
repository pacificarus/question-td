# Part 2 — Skill tree animations & polish

**Repo:** `C:\Users\iancm\OneDrive\Desktop\Claude\TD` (Vite + TS browser tower defense). Read `COMPONENTS.md` first.
**Prerequisite:** Part 1 (`skill-tree-1-core.md`) is implemented — `src/skilltree.ts` renders a functional full-screen, game-pausing skill tree with radial layout, ghost previews, tooltips, and a purchase detail card.

Work is isolated to `src/skilltree.ts` and `src/style.css` (plus tiny hooks where noted). No game-logic changes.

## Tasks

1. **Expand-from-button open animation.** When opened from the sidebar button, the overlay scales from that button: set `transform-origin` to the button's viewport center, animate `scale(0.05) → 1` with opacity `0 → 1` (~250ms ease-out, CSS transition or Web Animations API). When auto-opened at level start (no origin element), fade/scale in from the screen center instead. Closing reverses the animation before hiding.
2. **Sprout animation for newly revealed children.** Track the set of permanently visible node ids between renders. Any node newly visible (after an unlock) starts at its **parent's position** with `scale(0)` and animates to its layout position at full scale (~300ms, slight overshoot/back easing). Its edge draws in via `stroke-dasharray`/`stroke-dashoffset` transition. Ghost previews get a fast, subtle fade only.
3. **State styling pass.**
   - `active`: soft green glow (box-shadow pulse, slow).
   - `available` + affordable: gentle white pulse ring to draw the eye.
   - `unlocked` (needs currency): amber ring; if affordable, subtle shimmer.
   - `locked`/excluded: desaturated, 🔒 badge.
   - Hover: node scales to ~1.15 with a fast transition; tooltip fades in after ~120ms delay and follows sensible placement (flip above/below to stay on-screen).
4. **Backdrop & pause feel.** Dim + blur the game behind the overlay (`backdrop-filter: blur`), and show a small "⏸ PAUSED" tag in a corner of the overlay. Add a brief points reminder ("◈ N points to spend") that pulses when the player has unspent points.
5. **Resize robustness.** Recompute the world scale on `resize` (Part 1 has the hook; verify and fix edge cases — very narrow windows should letterbox, never clip nodes).
6. **Reduced motion.** Respect `prefers-reduced-motion: reduce` — skip scale/sprout animations, use instant transitions.

## Constraints
- CSS-first: prefer transitions/keyframes over JS-driven animation; JS only to add/remove classes and set transform origins.
- Keep all durations/easings as CSS custom properties (`--st-open-ms`, etc.) at the top of the skill-tree section of `style.css`.
- `npm run build` must pass; no TypeScript `any` additions.

## Verification
1. `npm run dev`. (Browser-pane note: document may be hidden; `td.*` hooks + `javascript_tool` clicks work even if screenshots fail.)
2. Open the tree from the sidebar button → visibly expands from the button; Esc close reverses it.
3. Start a new level → tree fades in from center, "PAUSED" tag visible, backdrop blurred.
4. Unlock a system node → children sprout from the parent with easing; edges draw in.
5. Hover nodes near the screen edge → tooltip stays on-screen.
6. Shrink the window → tree letterboxes, nothing clipped.
7. Emulate `prefers-reduced-motion` (DevTools rendering tab) → no scale animations.
8. `npm run build` clean.
