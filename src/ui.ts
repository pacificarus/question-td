// All DOM UI: HUD, question timer ring, payout toggle, slot machine box,
// path-unlock and shop panels (usable during live combat — no pause), tower
// placement popup, draft banner, meta/victory screens.
import { CONFIG } from "./config";
import type { Game } from "./types";
import { fmt, fmtTime } from "./util";
import { submitAnswer } from "./question";
import {
  NODES, NODE_MAP, nodeStatus, nodePointCost, nodeCurrencyCost, unlockNode, activateNode,
  SHOP_ITEMS, timerTierCost, buyTimerTier, has,
} from "./upgrades";
import { placeableVariants } from "./towers";
import { TOWER_SLOTS, availableSlotCount } from "./path";
import { spendSpawn, spendSpawnCost } from "./troops";
import { META_UPGRADES, metaCost, metaTier, buyMeta } from "./meta";
import { startLevel, pickDraft } from "./game";
import { EFFECT_LABELS } from "./enemies";
import { reelPool } from "./slots";
import { buildPlaytestPanel } from "./playtest";
import { wipeSave } from "./save";

const $ = (id: string) => document.getElementById(id)!;
const RING_C = 2 * Math.PI * 44;

let panel: "none" | "paths" | "shop" | "playtest" = "none";
let panelDirty = true;
let panelUpdaters: (() => void)[] = [];
let overlayPhase = "";
let hudEls: Record<string, HTMLElement> = {};
let shopSignature = "";

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// ---------------------------------------------------------------------------
export function initUI(g: Game): void {
  // HUD skeleton
  const hud = $("hud");
  hud.innerHTML = "";
  const mk = (key: string, cls = "") => {
    const s = el("div", cls);
    hudEls[key] = s;
    hud.appendChild(s);
    return s;
  };
  mk("level"); mk("time"); mk("currency", "gold"); mk("points", "pts");
  mk("meta"); mk("kills"); mk("streak"); mk("draftpool");
  const bar = el("div", "hpbar");
  const fill = el("div");
  bar.appendChild(fill);
  hudEls["hpfill"] = fill;
  hud.appendChild(bar);

  // Answer input
  const input = $("answer") as HTMLInputElement;
  input.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" || g.phase !== "combat") return;
    if (input.value.trim() === "") return;
    const res = submitAnswer(g, input.value);
    const fb = $("answer-feedback");
    if (res === "correct") { fb.textContent = "✓ correct — payout when the ring completes"; fb.style.color = "var(--good)"; }
    else if (res === "wrong") { fb.textContent = "✗ wrong — new question"; fb.style.color = "var(--bad)"; }
    else { fb.textContent = "already answered — wait for the cycle"; fb.style.color = "var(--dim)"; }
    input.value = "";
  });

  // Payout toggle
  const tog = $("toggle-row");
  const bCur = el("button", "", "Payout: Currency") as HTMLButtonElement;
  const bSpin = el("button", "", "Payout: Slot spin") as HTMLButtonElement;
  bCur.onclick = () => { g.toggle = "currency"; };
  bSpin.onclick = () => { g.toggle = "spin"; };
  tog.append(bCur, bSpin);
  hudEls["togCur"] = bCur; hudEls["togSpin"] = bSpin;

  // Menu buttons
  const menu = $("menu-buttons");
  const mkMenu = (label: string, p: typeof panel) => {
    const b = el("button", "", label) as HTMLButtonElement;
    b.onclick = () => { panel = panel === p ? "none" : p; panelDirty = true; };
    menu.appendChild(b);
  };
  mkMenu("Upgrade paths (points)", "paths");
  mkMenu("Upgrades (currency)", "shop");
  mkMenu("Playtest menu", "playtest");

  // Canvas clicks: tower slot popup
  const canvas = $("map") as HTMLCanvasElement;
  canvas.addEventListener("click", (ev) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((ev.clientY - rect.top) / rect.height) * canvas.height;
    const avail = availableSlotCount(g.meta.tiers["towerSlots"] ?? 0);
    for (let i = 0; i < avail; i++) {
      const [sx, sy] = TOWER_SLOTS[i];
      if (Math.abs(x - sx) < 20 && Math.abs(y - sy) < 20) { openTowerPopup(g, i, sx, sy); return; }
    }
    $("tower-popup").classList.add("hidden");
  });
  document.addEventListener("click", (ev) => {
    if (!(ev.target as HTMLElement).closest("#tower-popup") && !(ev.target as HTMLElement).closest("#map")) {
      $("tower-popup").classList.add("hidden");
    }
  });
}

function openTowerPopup(g: Game, slot: number, sx: number, sy: number): void {
  const pop = $("tower-popup");
  pop.innerHTML = "";
  pop.classList.remove("hidden");
  pop.style.left = `${Math.min(sx + 24, 720)}px`;
  pop.style.top = `${Math.max(8, sy - 40)}px`;
  if (!has(g, "towers.base")) {
    pop.appendChild(el("div", "muted", "Unlock & activate Towers first"));
    return;
  }
  pop.appendChild(el("div", "muted", `Slot ${slot + 1} — building is free`));
  for (const type of ["proj", "aoe"] as const) {
    for (const v of placeableVariants(g, type)) {
      const cur = g.towers[slot];
      const b = el("button", cur && cur.variant === v.variant ? "owned" : "", v.label) as HTMLButtonElement;
      b.onclick = () => {
        g.towers[slot] = { slot, type, variant: v.variant, fireCd: 0, boulderCd: 0 };
        pop.classList.add("hidden");
      };
      pop.appendChild(b);
    }
  }
  if (g.towers[slot]) {
    const b = el("button", "", "Remove tower") as HTMLButtonElement;
    b.onclick = () => { g.towers[slot] = null; pop.classList.add("hidden"); };
    pop.appendChild(b);
  }
}

// ---------------------------------------------------------------------------
function buildPathsPanel(g: Game, root: HTMLElement): void {
  root.appendChild(el("h3", "", "Upgrade paths — level points unlock, currency activates"));
  const anySystem = ["slots.base", "towers.base", "troops.base"].some((id) => g.unlocked.has(id));
  if (!anySystem) root.appendChild(el("div", "muted", "First spend must unlock a system (slots, towers or troops)."));
  let currentSystem = "";
  for (const n of NODES) {
    if (n.system !== currentSystem) {
      currentSystem = n.system;
      root.appendChild(el("h4", "", currentSystem.toUpperCase()));
    }
    const row = el("div", `tree-node tree-indent${Math.min(n.depth, 2)}`);
    const b = el("button", "nbtn") as HTMLButtonElement;
    row.appendChild(b);
    const desc = el("div", "desc muted");
    desc.style.fontSize = "10px";
    desc.textContent = n.desc;
    row.appendChild(desc);
    root.appendChild(row);
    const update = () => {
      const st = nodeStatus(g, n.id);
      b.className = "nbtn" + (st === "active" ? " owned" : st === "locked" ? " locked" : "");
      if (st === "active") {
        b.textContent = `✓ ${n.name}`;
        b.disabled = true;
      } else if (st === "unlocked") {
        const c = nodeCurrencyCost(n);
        b.textContent = `${n.name} — activate: ${c}$`;
        b.disabled = g.currency < c;
        b.onclick = () => { activateNode(g, n.id); panelDirty = false; update(); };
      } else if (st === "available") {
        const c = nodePointCost(n);
        b.textContent = `${n.name} — unlock: ${c} pt${c > 1 ? "s" : ""}`;
        b.disabled = g.points < c;
        b.onclick = () => { unlockNode(g, n.id); update(); };
      } else {
        b.textContent = `${n.name} — locked`;
        b.disabled = true;
      }
    };
    update();
    panelUpdaters.push(update);
  }
}

function buildShopPanel(g: Game, root: HTMLElement): void {
  root.appendChild(el("h3", "", "In-game upgrades (currency) — live, no pause"));

  // Timer-window purchases: the one LEVEL POINT purchase inside this menu (§4)
  {
    const row = el("div", "shop-row");
    const left = el("div");
    left.appendChild(el("div", "", "Shorter question timer"));
    const d = el("div", "desc");
    left.appendChild(d);
    const b = el("button") as HTMLButtonElement;
    row.append(left, b);
    root.appendChild(row);
    const update = () => {
      const tiers = CONFIG.timer.windowTiers;
      d.textContent = `Window: ${tiers[g.timerTier]}s${g.timerTier < tiers.length - 1 ? ` → next: ${tiers[g.timerTier + 1]}s` : ""} (sequential)`;
      const cost = timerTierCost(g);
      if (cost === null) { b.textContent = "MAX"; b.disabled = true; }
      else {
        b.textContent = `${cost} pt${cost > 1 ? "s" : ""}`;
        b.className = "cost-pt";
        b.disabled = g.points < cost;
        b.onclick = () => { buyTimerTier(g); update(); };
      }
    };
    update();
    panelUpdaters.push(update);
  }

  for (const it of SHOP_ITEMS) {
    if (!it.visible(g)) continue;
    const row = el("div", "shop-row");
    const left = el("div");
    left.appendChild(el("div", "", it.name));
    left.appendChild(el("div", "desc", it.desc));
    const b = el("button") as HTMLButtonElement;
    row.append(left, b);
    root.appendChild(row);
    const update = () => {
      if (it.maxed(g)) { b.textContent = "MAX"; b.disabled = true; return; }
      const c = it.cost(g);
      const count = g.buys[it.id] ?? 0;
      b.textContent = `${fmt(c)}$${count > 0 ? ` (${count})` : ""}`;
      b.disabled = g.currency < c;
      b.onclick = () => {
        if (g.currency >= it.cost(g) && !it.maxed(g)) { g.currency -= it.cost(g); it.buy(g); update(); }
      };
    };
    update();
    panelUpdaters.push(update);
  }
}

function shopSig(g: Game): string {
  return SHOP_ITEMS.map((it) => (it.visible(g) ? "1" : "0")).join("");
}

// ---------------------------------------------------------------------------
function refreshPanel(g: Game): void {
  const root = $("left-panel");
  if (panel === "none") { root.classList.add("hidden"); return; }
  root.classList.remove("hidden");
  if (panel === "shop") {
    const sig = shopSig(g);
    if (sig !== shopSignature) { shopSignature = sig; panelDirty = true; }
  }
  if (panelDirty) {
    panelDirty = false;
    panelUpdaters = [];
    root.innerHTML = "";
    const close = el("button", "", "✕ close") as HTMLButtonElement;
    close.style.float = "right";
    close.onclick = () => { panel = "none"; };
    root.appendChild(close);
    if (panel === "paths") buildPathsPanel(g, root);
    else if (panel === "shop") buildShopPanel(g, root);
    else if (panel === "playtest") buildPlaytestPanel(g, root);
  } else {
    for (const u of panelUpdaters) u();
  }
}

function refreshDraftBanner(g: Game): void {
  const banner = $("draft-banner");
  const offer = g.draftOffer;
  if (!offer || g.phase !== "combat") { banner.classList.add("hidden"); banner.dataset.key = ""; return; }
  const key = `${offer.ordinal}-${offer.options.join(",")}`;
  banner.classList.remove("hidden");
  if (banner.dataset.key !== key) {
    banner.dataset.key = key;
    banner.innerHTML = "";
    if (offer.options.length === 1) {
      banner.appendChild(el("div", "", `Draft ${offer.ordinal}: ${EFFECT_LABELS[offer.options[0]]} incoming!`));
    } else {
      banner.appendChild(el("div", "", `Draft ${offer.ordinal}: choose the incoming enemy type`));
      const opts = el("div", "opts");
      for (const o of offer.options) {
        const b = el("button", "", EFFECT_LABELS[o]) as HTMLButtonElement;
        b.onclick = () => pickDraft(g, o);
        opts.appendChild(b);
      }
      banner.appendChild(opts);
      const cd = el("div", "muted");
      cd.id = "draft-cd";
      banner.appendChild(cd);
    }
  }
  const cd = document.getElementById("draft-cd");
  if (cd && offer.options.length > 1) cd.textContent = `auto-pick in ${Math.ceil(offer.t)}s`;
}

function refreshOverlay(g: Game): void {
  const ov = $("overlay");
  if (g.phase === "combat") { ov.classList.add("hidden"); overlayPhase = ""; return; }
  const key = `${g.phase}-${g.meta.currency}-${JSON.stringify(g.meta.tiers)}`;
  if (overlayPhase === key) return;
  overlayPhase = key;
  ov.classList.remove("hidden");
  ov.innerHTML = "";
  const p = el("div", "panel");
  ov.appendChild(p);

  if (g.phase === "victory") {
    p.appendChild(el("h2", "", "🏆 Victory!"));
    p.appendChild(el("div", "", g.lastOutcome));
    p.appendChild(el("div", "muted", "You cleared all 10 levels. (No endless mode in the MVP.)"));
    const b = el("button", "big-btn", "Play again from level 1 (keep meta upgrades)") as HTMLButtonElement;
    b.onclick = () => { g.meta.level = 1; g.phase = "meta"; overlayPhase = ""; };
    p.appendChild(b);
    const wipe = el("button", "", "Wipe save & restart") as HTMLButtonElement;
    wipe.style.marginTop = "8px";
    wipe.onclick = () => { wipeSave(); location.reload(); };
    p.appendChild(wipe);
    return;
  }

  p.appendChild(el("h2", "", "Meta upgrades"));
  if (g.lastOutcome) p.appendChild(el("div", "", g.lastOutcome));
  p.appendChild(el("div", "gold", `Meta currency: ${fmt(g.meta.currency)}`)).classList.add("gold");
  for (const m of META_UPGRADES) {
    const row = el("div", "meta-row");
    const left = el("div");
    left.appendChild(el("div", "", `${m.name} (tier ${metaTier(g, m.id)})`));
    left.appendChild(el("div", "desc", m.desc));
    const b = el("button") as HTMLButtonElement;
    const cost = metaCost(g, m.id);
    if (cost === null) { b.textContent = "MAX"; b.disabled = true; }
    else {
      b.textContent = `${fmt(cost)} ⭐`;
      b.disabled = g.meta.currency < cost;
      b.onclick = () => { buyMeta(g, m.id); overlayPhase = ""; };
    }
    row.append(left, b);
    p.appendChild(row);
  }
  const start = el("button", "big-btn", `Start level ${g.meta.level} (${5 * (g.meta.level + 1)} min)`) as HTMLButtonElement;
  start.onclick = () => {
    startLevel(g);
    ($("answer") as HTMLInputElement).focus();
  };
  p.appendChild(start);
}

// ---------------------------------------------------------------------------
export function refreshUI(g: Game): void {
  // HUD
  hudEls["level"].textContent = `Level ${g.level} / ${CONFIG.level.maxLevel}`;
  hudEls["time"].textContent = g.spawnerStopped ? `⏱ done — clear ${g.enemies.length}` : `⏱ ${fmtTime(g.duration - g.time)} left`;
  hudEls["currency"].textContent = `$ ${fmt(g.currency)}`;
  hudEls["points"].textContent = `◈ ${g.points} point${g.points === 1 ? "" : "s"}`;
  hudEls["meta"].textContent = `⭐ ${fmt(g.meta.currency)} meta`;
  hudEls["kills"].textContent = `☠ ${g.kills} kills`;
  hudEls["streak"].textContent = `streak ${g.streak}`;
  hudEls["draftpool"].textContent = g.draftPool.length > 0 ? `drafted: ${g.draftPool.length}` : "no specials yet";
  hudEls["draftpool"].title = g.draftPool.map((e) => EFFECT_LABELS[e]).join(", ");
  (hudEls["hpfill"] as HTMLElement).style.width = `${Math.max(0, (g.baseHp / g.baseMaxHp) * 100)}%`;
  hudEls["hpfill"].parentElement!.title = `Base HP ${Math.ceil(g.baseHp)} / ${g.baseMaxHp}`;

  // Toggle
  (hudEls["togCur"] as HTMLButtonElement).classList.toggle("active", g.toggle === "currency");
  (hudEls["togSpin"] as HTMLButtonElement).classList.toggle("active", g.toggle === "spin");
  (hudEls["togSpin"] as HTMLButtonElement).disabled = !has(g, "slots.base");

  // Ring
  const q = g.question;
  const ring = $("ring-fg");
  const frac = Math.min(1, q.elapsed / q.window);
  ring.setAttribute("stroke-dashoffset", `${RING_C * (1 - frac)}`);
  ring.setAttribute("class", `ring-fg${q.answered ? " correct" : q.wrongFlash > 0 ? " wrong" : ""}`);
  $("ring-time").textContent = `${Math.ceil(q.window - q.elapsed)}`;
  $("question-text").textContent = g.phase === "combat" ? `${q.a} × ${q.b} = ?` : "—";

  // Slot box
  const sbox = $("slot-box");
  if (has(g, "slots.base")) {
    sbox.classList.remove("hidden");
    let reelsDiv = sbox.querySelector(".reels") as HTMLElement;
    if (!reelsDiv || reelsDiv.children.length !== g.slots.reels.length) {
      sbox.innerHTML = "";
      reelsDiv = el("div", "reels");
      for (let i = 0; i < g.slots.reels.length; i++) reelsDiv.appendChild(el("div", "reel", "?"));
      sbox.appendChild(reelsDiv);
      sbox.appendChild(el("div", "slot-info"));
    }
    const pool = reelPool(g);
    for (let i = 0; i < g.slots.reels.length; i++) {
      const rd = reelsDiv.children[i] as HTMLElement;
      const r = g.slots.reels[i];
      if (g.slots.spinning && !r.stopped) {
        rd.textContent = pool[Math.floor(Math.random() * pool.length)];
        rd.className = "reel spinning";
      } else {
        rd.textContent = r.symbol;
        const jack = !g.slots.spinning && g.slots.lastJackpot >= 2 &&
          g.slots.lastSymbols.filter((s) => s === r.symbol || s === "W" || r.symbol === "W").length >= 2;
        rd.className = "reel" + (jack ? " jackpot" : "");
      }
    }
    const info = sbox.querySelector(".slot-info") as HTMLElement;
    info.textContent = `queued spins: ${g.slots.queue}${g.slots.lastJackpot >= 2 ? ` — jackpot ×${g.slots.lastJackpot}!` : ""}`;
  } else {
    sbox.classList.add("hidden");
  }

  // Spawn buttons
  const row = $("spawn-row");
  const wantHealth = has(g, "troops.health");
  const wantFast = has(g, "troops.fast");
  const sig = `${wantHealth}-${wantFast}`;
  if (row.dataset.sig !== sig) {
    row.dataset.sig = sig;
    row.innerHTML = "";
    if (wantHealth || wantFast) row.appendChild(el("span", "muted", "Spawn:"));
    for (const kind of ["health", "fast"] as const) {
      if (!has(g, `troops.${kind}`)) continue;
      const b = el("button", "", "") as HTMLButtonElement;
      b.dataset.kind = kind;
      b.onclick = () => spendSpawn(g, kind);
      row.appendChild(b);
    }
  }
  for (const b of Array.from(row.querySelectorAll("button")) as HTMLButtonElement[]) {
    const kind = b.dataset.kind as "health" | "fast";
    const cost = spendSpawnCost(kind);
    b.textContent = `${kind === "health" ? "Health" : "Fast"} unit (${cost}$)`;
    b.disabled = g.currency < cost || g.phase !== "combat";
  }

  refreshPanel(g);
  refreshDraftBanner(g);
  refreshOverlay(g);
}
