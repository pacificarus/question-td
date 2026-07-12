// Full-screen skill-tree overlay (§4). Opens at the start of every life and on
// demand from the sidebar; pauses the simulation while open (rendering and
// refreshUI keep running). Radial layout: start node at the center, the three
// system nodes around it, children fanning outward. All purchase rules stay in
// upgrades.ts (unlockNode / activateNode / nodeStatus are reused unchanged).
//
// Part 2 adds polish: an expand-from-button open animation (stage transform),
// sprout animations for newly revealed children, edge draw-in, state glows, a
// blurred pause backdrop, and reduced-motion support. Animation is CSS-first —
// JS only toggles classes and sets transform origins / offset custom props.
import type { Game } from "./types";
import type { TreeNode } from "./upgrades";
import {
  NODES, NODE_MAP, childrenOf, nodeStatus, nodePointCost, nodeCurrencyCost,
  unlockNode, activateNode,
} from "./upgrades";
import { fmt } from "./util";

// ---- Layout tuning (world units) -------------------------------------------
const WORLD_W = 1400;
const WORLD_H = 900;
const CX = WORLD_W / 2;
const CY = WORLD_H / 2;
/** Ring radius per node depth (0..3); the start node sits at the center. */
const DEPTH_RADIUS = [160, 270, 360, 425];
/** Branch direction (degrees) per system, equally spaced around the start. */
const SYSTEM_ANGLES: Record<string, number> = { slots: -90, towers: 30, troops: 150 };
/** Total angular sector (degrees) each system's branch fans into. */
const SYSTEM_SECTOR = 106;
const HEADER_H = 48; // px reserved for the overlay header bar
const TIP_DELAY_MS = 120; // hover delay before the tooltip appears
const CLOSE_FALLBACK_MS = 400; // safety net if transitionend never fires
// Sprout/edge cleanup normally rides animationend; these fallbacks (mirroring
// --st-sprout-ms / --st-edge-ms plus a buffer) guarantee the transient classes
// are dropped even if the tab is backgrounded mid-animation (animationend won't
// fire while hidden), which would otherwise suppress hover-scale on those nodes.
const SPROUT_CLEANUP_MS = 440;
const EDGE_CLEANUP_MS = 420;

const START_ID = "__start__";

// ---- Module state ------------------------------------------------------------
let isOpen = false;
let selected: string | null = null; // node shown in the detail card
let ghostFor: string | null = null; // node whose children are ghost-previewed
let cardSig = ""; // rebuild signature for the detail card
let prevPermanent = new Set<string>(); // permanently-visible ids from last render (sprout diff)
let tipTimer: number | undefined; // pending hover-tooltip timer

let root: HTMLElement;
let stage: HTMLElement; // animated container (scales from the origin button)
let worldWrap: HTMLElement;
let world: HTMLElement;
let tooltip: HTMLElement;
let card: HTMLElement;
let reminder: HTMLElement;
let hdrPoints: HTMLElement;
let hdrCurrency: HTMLElement;
const nodeEls = new Map<string, HTMLButtonElement>();
const lockEls = new Map<string, HTMLElement>();
const edgeEls = new Map<string, SVGLineElement>();

// ---- Static radial layout -----------------------------------------------------
const positions = new Map<string, { x: number; y: number }>();

function leafCount(n: TreeNode): number {
  const kids = childrenOf(n.id);
  if (kids.length === 0) return 1;
  let s = 0;
  for (const k of kids) s += leafCount(k);
  return s;
}

/** Place a node at (radius(depth), angle) and fan its children into the sector. */
function place(n: TreeNode, angleDeg: number, sectorDeg: number): void {
  const r = DEPTH_RADIUS[Math.min(n.depth, DEPTH_RADIUS.length - 1)];
  const a = (angleDeg * Math.PI) / 180;
  positions.set(n.id, { x: CX + r * Math.cos(a), y: CY + r * Math.sin(a) });
  const kids = childrenOf(n.id);
  if (kids.length === 0) return;
  const total = kids.reduce((s, k) => s + leafCount(k), 0);
  let cursor = angleDeg - sectorDeg / 2;
  for (const k of kids) {
    // Sector width proportional to leaf count so wide branches don't collide.
    const w = (sectorDeg * leafCount(k)) / total;
    place(k, cursor + w / 2, w);
    cursor += w;
  }
}

function computeLayout(): void {
  positions.set(START_ID, { x: CX, y: CY });
  for (const n of NODES) if (n.depth === 0) place(n, SYSTEM_ANGLES[n.system], SYSTEM_SECTOR);
}

// ---- Helpers -------------------------------------------------------------------
function el(tag: string, cls?: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Permanently visible: start/system nodes, or parent unlocked. */
const isPermanent = (g: Game, n: TreeNode) => n.depth === 0 || g.unlocked.has(n.parent!);

function computePermanent(g: Game): Set<string> {
  const s = new Set<string>();
  for (const n of NODES) if (isPermanent(g, n)) s.add(n.id);
  return s;
}

function statusLine(g: Game, n: TreeNode): { text: string; cls: string } {
  const st = nodeStatus(g, n.id);
  if (st === "active") return { text: "Active", cls: "st-good" };
  if (st === "unlocked") return { text: `Activate: ${fmt(nodeCurrencyCost(n))}$`, cls: "st-gold" };
  if (st === "available") {
    const c = nodePointCost(n);
    return { text: `Unlock: ${c} pt${c > 1 ? "s" : ""}`, cls: "st-purple" };
  }
  if (n.parent && !g.unlocked.has(n.parent))
    return { text: `Locked — requires ${NODE_MAP.get(n.parent)!.name}`, cls: "st-dim" };
  return { text: "Locked — exclusive path already chosen", cls: "st-dim" };
}

function applyScale(): void {
  const s = Math.min(worldWrap.clientWidth / WORLD_W, worldWrap.clientHeight / WORLD_H);
  world.style.transform = `translate(-50%, -50%) scale(${s})`;
}

// ---- Animation helpers --------------------------------------------------------
/** A node's children just became permanent: grow them out of the parent. */
function sprout(id: string): void {
  const n = NODE_MAP.get(id);
  if (!n || !n.parent) return;
  const my = positions.get(id)!;
  const pp = positions.get(n.parent)!;
  const btn = nodeEls.get(id)!;
  btn.style.setProperty("--sprout-dx", `${pp.x - my.x}px`);
  btn.style.setProperty("--sprout-dy", `${pp.y - my.y}px`);
  btn.classList.remove("st-sprout");
  void btn.offsetWidth; // restart the animation if it was mid-flight
  btn.classList.add("st-sprout");
  window.setTimeout(() => btn.classList.remove("st-sprout"), SPROUT_CLEANUP_MS);

  const line = edgeEls.get(id)!;
  line.classList.remove("st-draw");
  line.getBoundingClientRect(); // reflow
  line.classList.add("st-draw");
  window.setTimeout(() => line.classList.remove("st-draw"), EDGE_CLEANUP_MS);
}

function clearTransient(): void {
  for (const b of nodeEls.values()) b.classList.remove("st-sprout");
  for (const l of edgeEls.values()) l.classList.remove("st-draw");
}

// ---- Tooltip ------------------------------------------------------------------
function hideTooltip(): void {
  if (tipTimer !== undefined) { clearTimeout(tipTimer); tipTimer = undefined; }
  tooltip.classList.remove("st-show");
  tooltip.classList.add("hidden");
}

function showTooltip(g: Game, n: TreeNode, btn: HTMLElement): void {
  if (btn.classList.contains("hidden")) return;
  tooltip.innerHTML = "";
  tooltip.appendChild(el("div", "st-tip-name", `${n.icon} ${n.name}`));
  tooltip.appendChild(el("div", "st-tip-desc", n.desc));
  const line = statusLine(g, n);
  tooltip.appendChild(el("div", `st-tip-status ${line.cls}`, line.text));
  tooltip.classList.remove("hidden");
  const r = btn.getBoundingClientRect();
  const tw = tooltip.offsetWidth;
  const th = tooltip.offsetHeight;
  let x = r.left + r.width / 2 - tw / 2;
  x = Math.max(8, Math.min(window.innerWidth - tw - 8, x));
  let y = r.top - th - 10; // prefer above
  if (y < HEADER_H + 4) y = r.bottom + 10; // flip below to stay on-screen
  tooltip.style.left = `${x}px`;
  tooltip.style.top = `${y}px`;
  void tooltip.offsetWidth; // reflow so the opacity transition runs
  tooltip.classList.add("st-show");
}

// ---- Detail card ----------------------------------------------------------------
function refreshCard(g: Game): void {
  if (!selected) {
    if (cardSig !== "") { cardSig = ""; card.classList.add("hidden"); }
    return;
  }
  const n = NODE_MAP.get(selected)!;
  const st = nodeStatus(g, selected);
  const line = statusLine(g, n);
  const affordable =
    st === "available" ? g.points >= nodePointCost(n) :
    st === "unlocked" ? g.currency >= nodeCurrencyCost(n) : false;
  const sig = `${selected}|${st}|${affordable}`;
  if (sig === cardSig) return;
  cardSig = sig;

  card.classList.remove("hidden");
  card.innerHTML = "";
  card.appendChild(el("div", "st-card-icon", n.icon));
  const body = el("div", "st-card-body");
  body.appendChild(el("div", "st-card-name", n.name));
  body.appendChild(el("div", "st-card-desc", n.desc));
  body.appendChild(el("div", `st-card-status ${line.cls}`, line.text));
  card.appendChild(body);
  if (st === "available" || st === "unlocked") {
    const b = el("button", "st-card-btn", line.text) as HTMLButtonElement;
    b.disabled = !affordable;
    b.onclick = () => {
      if (st === "available") {
        // A successful unlock makes the children permanently visible.
        if (unlockNode(g, n.id) && ghostFor === n.id) ghostFor = null;
      } else {
        activateNode(g, n.id);
      }
      cardSig = ""; // rebuild next frame (unlock → activate state, etc.)
    };
    card.appendChild(b);
  }
}

// ---- Public API -------------------------------------------------------------------
export function initSkillTree(g: Game): void {
  computeLayout();

  root = el("div");
  root.id = "skill-tree";
  root.classList.add("hidden");
  document.body.appendChild(root);

  // Animated stage: everything except the tooltip lives here so the open/close
  // scale animation can grow it from the origin button. The tooltip stays a
  // direct child of the (untransformed) root so its fixed positioning is exact.
  stage = el("div");
  stage.id = "st-stage";
  root.appendChild(stage);

  // Header bar: resources + resume button
  const header = el("div", "st-header");
  header.appendChild(el("div", "st-title", "Skill tree"));
  hdrPoints = el("div", "st-hdr-pts");
  hdrCurrency = el("div", "st-hdr-cur");
  header.append(hdrPoints, hdrCurrency);
  const hint = el("div", "st-hint", "Level points unlock · currency activates · click a locked node to preview its branch");
  header.appendChild(hint);
  const resume = el("button", "st-resume", "▶ Resume game") as HTMLButtonElement;
  resume.onclick = () => closeSkillTree(g);
  header.appendChild(resume);
  stage.appendChild(header);

  // Scaled world: SVG edge layer + absolutely positioned node buttons
  worldWrap = el("div");
  worldWrap.id = "st-world-wrap";
  stage.appendChild(worldWrap);
  world = el("div");
  world.id = "st-world";
  worldWrap.appendChild(world);

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", `${WORLD_W}`);
  svg.setAttribute("height", `${WORLD_H}`);
  svg.setAttribute("viewBox", `0 0 ${WORLD_W} ${WORLD_H}`);
  world.appendChild(svg);

  for (const n of NODES) {
    const from = positions.get(n.parent ?? START_ID)!;
    const to = positions.get(n.id)!;
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", `${from.x}`);
    line.setAttribute("y1", `${from.y}`);
    line.setAttribute("x2", `${to.x}`);
    line.setAttribute("y2", `${to.y}`);
    line.setAttribute("class", "st-edge hidden");
    // Edge length (world units) drives the draw-in dash animation.
    line.style.setProperty("--edge-len", String(Math.hypot(to.x - from.x, to.y - from.y)));
    line.addEventListener("animationend", () => line.classList.remove("st-draw"));
    svg.appendChild(line);
    edgeEls.set(n.id, line);
  }

  // Start node (virtual root, purely decorative)
  const start = el("div", "st-node st-start");
  const sp = positions.get(START_ID)!;
  start.style.left = `${sp.x}px`;
  start.style.top = `${sp.y}px`;
  start.appendChild(el("span", "st-icon", "🌟"));
  start.appendChild(el("span", "st-label", "Start"));
  world.appendChild(start);

  for (const n of NODES) {
    const p = positions.get(n.id)!;
    const btn = el("button", "st-node hidden") as HTMLButtonElement;
    btn.style.left = `${p.x}px`;
    btn.style.top = `${p.y}px`;
    btn.appendChild(el("span", "st-icon", n.icon));
    const lock = el("span", "st-lock hidden", "🔒");
    btn.appendChild(lock);
    btn.appendChild(el("span", "st-label", n.name));
    btn.onclick = (ev) => {
      ev.stopPropagation();
      selected = n.id;
      // A visible node that is not yet unlocked toggles a ghost preview of its
      // immediate children.
      if (!g.unlocked.has(n.id)) ghostFor = ghostFor === n.id ? null : n.id;
      hideTooltip();
      refreshSkillTree(g);
    };
    btn.addEventListener("mouseenter", () => {
      if (tipTimer !== undefined) clearTimeout(tipTimer);
      tipTimer = window.setTimeout(() => showTooltip(g, n, btn), TIP_DELAY_MS);
    });
    btn.addEventListener("mouseleave", hideTooltip);
    btn.addEventListener("animationend", (ev) => {
      if ((ev as AnimationEvent).animationName === "st-sprout") btn.classList.remove("st-sprout");
    });
    world.appendChild(btn);
    nodeEls.set(n.id, btn);
    lockEls.set(n.id, lock);
  }

  // Pause tag + unspent-points reminder (bottom-left of the stage)
  const tags = el("div");
  tags.id = "st-tags";
  tags.appendChild(el("div", "st-paused", "⏸ PAUSED"));
  reminder = el("div", "st-reminder");
  tags.appendChild(reminder);
  stage.appendChild(tags);

  tooltip = el("div", "hidden");
  tooltip.id = "st-tooltip";
  root.appendChild(tooltip);

  card = el("div", "hidden");
  card.id = "st-card";
  stage.appendChild(card);

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && isOpen) closeSkillTree(g);
  });
  window.addEventListener("resize", () => { if (isOpen) applyScale(); });
}

export function openSkillTree(g: Game, originEl?: HTMLElement): void {
  if (isOpen) return;
  isOpen = true;
  selected = null;
  ghostFor = null;
  cardSig = "";
  card.classList.add("hidden");
  hideTooltip();
  if (g.phase === "combat") g.paused = true;

  // Expand from the origin button's viewport center, or from screen center.
  if (originEl) {
    const r = originEl.getBoundingClientRect();
    stage.style.transformOrigin = `${r.left + r.width / 2}px ${r.top + r.height / 2}px`;
  } else {
    stage.style.transformOrigin = "50% 50%";
  }

  root.classList.remove("hidden");
  prevPermanent = computePermanent(g); // seed so opening doesn't sprout everything
  clearTransient();
  applyScale();

  // Play the open animation: start collapsed, then release to full size.
  stage.classList.add("st-collapsed");
  void stage.offsetWidth;
  stage.classList.remove("st-collapsed");

  refreshSkillTree(g);
}

export function closeSkillTree(g: Game): void {
  if (!isOpen) return;
  isOpen = false;
  hideTooltip();
  if (g.phase === "combat") g.paused = false;

  // Reverse the open animation, then hide once it finishes.
  stage.classList.add("st-collapsed");
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    stage.removeEventListener("transitionend", onEnd);
    if (!isOpen) { // guard against a reopen during the close animation
      root.classList.add("hidden");
      stage.classList.remove("st-collapsed");
    }
  };
  const onEnd = (ev: TransitionEvent) => { if (ev.target === stage) finish(); };
  stage.addEventListener("transitionend", onEnd);
  window.setTimeout(finish, CLOSE_FALLBACK_MS);
}

/** Called every frame from refreshUI; cheap when the overlay is closed. */
export function refreshSkillTree(g: Game): void {
  if (!isOpen) return;

  // Ghost preview is only meaningful while its source stays un-unlocked.
  if (ghostFor && g.unlocked.has(ghostFor)) ghostFor = null;

  hdrPoints.textContent = `◈ ${g.points} point${g.points === 1 ? "" : "s"}`;
  hdrCurrency.textContent = `$ ${fmt(g.currency)}`;
  reminder.textContent = g.points > 0
    ? `◈ ${g.points} point${g.points === 1 ? "" : "s"} to spend`
    : "◈ no points to spend";
  reminder.classList.toggle("st-has-points", g.points > 0);

  // Sprout any nodes that became permanently visible since the last render.
  const cur = computePermanent(g);
  for (const id of cur) if (!prevPermanent.has(id)) sprout(id);
  prevPermanent = cur;

  for (const n of NODES) {
    const btn = nodeEls.get(n.id)!;
    const permanent = isPermanent(g, n);
    const ghost = !permanent && ghostFor !== null && n.parent === ghostFor;
    const visible = permanent || ghost;
    const st = nodeStatus(g, n.id);

    btn.classList.toggle("hidden", !visible);
    btn.classList.toggle("st-ghost", ghost);
    if (ghost || !visible) {
      setStateClass(btn, null);
      btn.classList.remove("st-afford", "st-shimmer", "st-selected");
    } else {
      setStateClass(btn, `st-${st}`);
      btn.classList.toggle("st-afford", st === "available" && g.points >= nodePointCost(n));
      btn.classList.toggle("st-shimmer", st === "unlocked" && g.currency >= nodeCurrencyCost(n));
      btn.classList.toggle("st-selected", selected === n.id);
    }
    // 🔒 overlay only for exclusivity-locked siblings (parent unlocked, group taken)
    lockEls.get(n.id)!.classList.toggle("hidden", !(visible && !ghost && st === "locked"));

    const edge = edgeEls.get(n.id)!;
    edge.classList.toggle("hidden", !visible);
    edge.classList.toggle("st-ghost", ghost);
    edge.classList.toggle("st-active", !ghost && visible && st === "active");
  }

  refreshCard(g);
}

/** Set exactly one status class on a node (or none when `state` is null). */
function setStateClass(btn: HTMLElement, state: string | null): void {
  for (const s of ["st-active", "st-unlocked", "st-available", "st-locked"]) {
    btn.classList.toggle(s, s === state);
  }
}
