// All DOM UI: HUD, question timer ring, payout toggle, slot machine box,
// currency shop panel (usable during live combat — no pause), tower placement
// popup, draft banner, meta/victory screens. The point-spending skill tree
// lives in skilltree.ts (full-screen, pauses the game).
import { CONFIG } from "./config";
import type { Game } from "./types";
import { fmt, fmtTime } from "./util";
import { submitAnswer } from "./question";
import { SHOP_ITEMS, ShopCat, timerTierCost, buyTimerTier, has, autoSpinCost, buyAutoSpinTier, barracksCount } from "./upgrades";
import { initSkillTree, openSkillTree, refreshSkillTree } from "./skilltree";
import { placeableVariants } from "./towers";
import { TOWER_SLOTS, availableSlotCount, slotCap } from "./path";
import { spendSpawn, spendSpawnCost } from "./troops";
import { META_UPGRADES, metaCost, metaTier, buyMeta } from "./meta";
import { startLevel, pickDraft } from "./game";
import { EFFECT_LABELS, EFFECT_ICONS, EFFECT_DESCS } from "./enemies";
import type { EnemyEffect } from "./types";
import { reelPool } from "./slots";
import { buildPlaytestPanel } from "./playtest";
import { wipeSave } from "./save";

const $ = (id: string) => document.getElementById(id)!;
const RING_C = 2 * Math.PI * 44;

let panel: "none" | "shop" | "playtest" = "none";
let panelDirty = true;
let panelUpdaters: (() => void)[] = [];
let overlayPhase = "";
let hudEls: Record<string, HTMLElement> = {};
let hudTip: HTMLElement;
let shopSignature = "";
// Shop-panel collapsible sections: survives rebuilds (module scope), resets on
// reload. "points" = the level-point rows (timer window, auto-spin); the rest
// mirror ShopCat. All open by default.
const openCats = new Set<string>(["points", "economy", "towers", "slots", "troops"]);
const SHOP_CATS: { cat: ShopCat; label: string }[] = [
  { cat: "economy", label: "Economy" },
  { cat: "towers", label: "Towers" },
  { cat: "slots", label: "Slots" },
  { cat: "troops", label: "Troops" },
];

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
  mk("meta"); mk("kills"); mk("streak"); mk("draftpool", "draftpool");
  const bar = el("div", "hpbar");
  const fill = el("div");
  bar.appendChild(fill);
  hudEls["hpfill"] = fill;
  hud.appendChild(bar);

  hudTip = el("div", "hidden");
  hudTip.id = "hud-tip";
  document.body.appendChild(hudTip);

  // Answer input + Enter button (both submit through the same handler)
  const input = $("answer") as HTMLInputElement;
  const submit = () => {
    if (g.phase !== "combat" || g.paused) return;
    if (input.value.trim() === "") return;
    const res = submitAnswer(g, input.value);
    const fb = $("answer-feedback");
    if (res === "correct") { fb.textContent = CONFIG.timer.timerEnabled ? "✓ correct — payout when the ring completes" : "✓ correct — paid out"; fb.style.color = "var(--good)"; }
    else if (res === "wrong") { fb.textContent = `✗ wrong — ${g.question.reveal}`; fb.style.color = "var(--bad)"; }
    else { fb.textContent = "already answered — wait for the cycle"; fb.style.color = "var(--dim)"; }
    input.value = "";
    input.focus(); // keep focus on the input after a click so typing continues
  };
  input.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    submit();
  });
  ($("answer-submit") as HTMLButtonElement).onclick = submit;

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
  const treeBtn = el("button", "", "Skill tree (points)") as HTMLButtonElement;
  treeBtn.onclick = () => openSkillTree(g, treeBtn);
  menu.appendChild(treeBtn);
  mkMenu("Upgrades (currency)", "shop");
  mkMenu("Playtest menu", "playtest");

  initSkillTree(g);

  // Canvas clicks: tower slot popup
  const canvas = $("map") as HTMLCanvasElement;
  canvas.addEventListener("click", (ev) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((ev.clientY - rect.top) / rect.height) * canvas.height;
    const cap = slotCap(g.meta.tiers["towerSlots"] ?? 0);
    for (let i = 0; i < cap; i++) {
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

function showHudTip(target: HTMLElement, effect: EnemyEffect): void {
  hudTip.innerHTML = "";
  hudTip.appendChild(el("div", "hud-tip-name", EFFECT_LABELS[effect]));
  hudTip.appendChild(el("div", "hud-tip-desc", EFFECT_DESCS[effect]));
  hudTip.classList.remove("hidden");
  const r = target.getBoundingClientRect();
  const tw = hudTip.offsetWidth;
  const th = hudTip.offsetHeight;
  let x = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left));
  let y = r.bottom + 6; // below the chip (HUD sits at the top, so this is the normal case)
  if (y + th > window.innerHeight - 8) y = r.top - th - 6; // flip above if it would overflow the bottom
  hudTip.style.left = `${x}px`;
  hudTip.style.top = `${y}px`;
}

function hideHudTip(): void {
  hudTip.classList.add("hidden");
}

function openTowerPopup(g: Game, slot: number, sx: number, sy: number): void {
  const pop = $("tower-popup");
  pop.innerHTML = "";
  pop.classList.remove("hidden");
  pop.style.left = `${Math.min(sx + 24, 720)}px`;
  pop.style.top = `${Math.max(8, sy - 40)}px`;
  if (!has(g, "towers.base")) {
    pop.appendChild(el("div", "muted", "Unlock Towers in the skill tree first"));
    return;
  }
  const avail = availableSlotCount(g);
  if (slot >= avail) {
    // Locked slot: buying always unlocks the lowest locked index (= avail).
    const it = SHOP_ITEMS.find((i) => i.id === "towerSlot")!;
    const next = avail;
    pop.appendChild(el("div", "muted",
      slot === next ? "Locked slot" : `Locked slot — unlocks slot ${next + 1} first`));
    const cost = it.cost(g);
    const b = el("button", "", `Buy next slot (${fmt(cost)}$)`) as HTMLButtonElement;
    b.disabled = it.maxed(g) || g.currency < cost;
    b.onclick = () => {
      if (!it.maxed(g) && g.currency >= it.cost(g)) { g.currency -= it.cost(g); it.buy(g); }
      pop.classList.add("hidden");
    };
    pop.appendChild(b);
    return;
  }
  pop.appendChild(el("div", "muted", `Slot ${slot + 1} — building is free`));
  let anyVariant = false;
  for (const type of ["proj", "aoe"] as const) {
    for (const v of placeableVariants(g, type)) {
      anyVariant = true;
      const cur = g.towers[slot];
      const b = el("button", cur && cur.variant === v.variant ? "owned" : "", v.label) as HTMLButtonElement;
      b.onclick = () => {
        g.towers[slot] = { slot, type, variant: v.variant, fireCd: 0, boulderCd: 0 };
        pop.classList.add("hidden");
      };
      pop.appendChild(b);
    }
  }
  if (!anyVariant) pop.appendChild(el("div", "muted", "Buy a tower type in the skill tree first."));
  if (g.towers[slot]) {
    const b = el("button", "", "Remove tower") as HTMLButtonElement;
    b.onclick = () => { g.towers[slot] = null; pop.classList.add("hidden"); };
    pop.appendChild(b);
  }
}

// A collapsible section header: "▸/▾ {label} ({badgeCount})". Toggling sets
// panelDirty (full rebuild) rather than mutating inline, per the panel's
// existing rebuild discipline; the badge count stays live via panelUpdaters.
function buildCatHeader(root: HTMLElement, key: string, label: string, countFn: () => number): void {
  const header = el("button", "shop-cat") as HTMLButtonElement;
  const update = () => {
    header.innerHTML = "";
    header.appendChild(document.createTextNode(`${openCats.has(key) ? "▾" : "▸"} ${label} `));
    header.appendChild(el("span", "badge", String(countFn())));
  };
  header.onclick = () => {
    if (openCats.has(key)) openCats.delete(key); else openCats.add(key);
    panelDirty = true;
  };
  update();
  root.appendChild(header);
  panelUpdaters.push(update);
}

function buildShopItemRow(g: Game, root: HTMLElement, it: (typeof SHOP_ITEMS)[number]): void {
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

// ---------------------------------------------------------------------------
function buildShopPanel(g: Game, root: HTMLElement): void {
  root.appendChild(el("h3", "", "In-game upgrades (currency) — live, no pause"));

  // --- Level points section: the two sequential point purchases. ---
  const showAutoSpin = has(g, "slots.base");
  buildCatHeader(root, "points", "Level points", () => {
    let n = 0;
    if (CONFIG.timer.timerEnabled) {
      const tc = timerTierCost(g);
      if (tc !== null && g.points >= tc) n++;
    }
    if (showAutoSpin) {
      const ac = autoSpinCost(g);
      if (ac !== null && g.points >= ac) n++;
    }
    return n;
  });
  if (openCats.has("points")) {
    // Timer-window purchases: the one LEVEL POINT purchase inside this menu (§4).
    // Meaningless in untimed mode — there's no window to shorten.
    if (CONFIG.timer.timerEnabled) {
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

    // Auto-spin cadence: sequential LEVEL POINT purchase, same shape as the
    // timer-window row above. Only shown once Slots is unlocked.
    if (showAutoSpin) {
      const row = el("div", "shop-row");
      const left = el("div");
      left.appendChild(el("div", "", "Auto-spin"));
      const d = el("div", "desc");
      left.appendChild(d);
      const b = el("button") as HTMLButtonElement;
      row.append(left, b);
      root.appendChild(row);
      const update = () => {
        const cadences = CONFIG.timer.autoSpinCadences;
        const tier = g.autoSpinTier;
        d.textContent = tier < cadences.length - 1 ? `every ${cadences[tier]} → every ${cadences[tier + 1]} answers`
          : `every ${cadences[tier]} answers (max)`;
        const cost = autoSpinCost(g);
        if (cost === null) { b.textContent = "MAX"; b.disabled = true; }
        else {
          b.textContent = `${cost} pt${cost > 1 ? "s" : ""}`;
          b.className = "cost-pt";
          b.disabled = g.points < cost;
          b.onclick = () => { buyAutoSpinTier(g); update(); };
        }
      };
      update();
      panelUpdaters.push(update);
    }
  }

  // --- Economy / Towers / Slots / Troops: collapsible currency-item sections. ---
  for (const { cat, label } of SHOP_CATS) {
    const items = SHOP_ITEMS.filter((it) => it.cat === cat && it.visible(g));
    if (items.length === 0) continue; // skip sections with nothing to show
    buildCatHeader(root, cat, label, () => items.filter((it) => !it.maxed(g) && it.cost(g) <= g.currency).length);
    if (openCats.has(cat)) {
      for (const it of items) buildShopItemRow(g, root, it);
    }
  }
}

function shopSig(g: Game): string {
  return SHOP_ITEMS.map((it) => (it.visible(g) ? "1" : "0")).join("") + (has(g, "slots.base") ? "1" : "0")
    + (CONFIG.timer.timerEnabled ? "1" : "0");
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
    if (panel === "shop") buildShopPanel(g, root);
    else if (panel === "playtest") buildPlaytestPanel(g, root, (fn) => panelUpdaters.push(fn));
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
      const o = offer.options[0];
      banner.appendChild(el("div", "", `Draft ${offer.ordinal}: ${EFFECT_ICONS[o]} ${EFFECT_LABELS[o]} incoming!`));
    } else {
      banner.appendChild(el("div", "", `Draft ${offer.ordinal}: choose the incoming enemy type`));
      const opts = el("div", "opts");
      for (const o of offer.options) {
        const b = el("button", "", `${EFFECT_ICONS[o]} ${EFFECT_LABELS[o]}`) as HTMLButtonElement;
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
    startLevel(g); // sets g.paused — the skill tree is the first thing you see
    openSkillTree(g);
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
  const streakBonus = Math.min(g.streak * CONFIG.economy.streakProfitPer, CONFIG.economy.streakProfitCap);
  hudEls["streak"].textContent = `streak ${g.streak}${streakBonus > 0 ? ` (+${Math.round(streakBonus * 100)}%$)` : ""}`;
  const draftEl = hudEls["draftpool"];
  const draftSig = g.draftPool.join(",");
  if (draftEl.dataset.sig !== draftSig) {
    draftEl.dataset.sig = draftSig;
    draftEl.innerHTML = "";
    if (g.draftPool.length === 0) {
      draftEl.textContent = "no specials yet";
    } else {
      for (const e of g.draftPool) {
        const chip = el("span", "draft-icon", EFFECT_ICONS[e]);
        chip.title = EFFECT_LABELS[e];
        chip.addEventListener("mouseenter", () => showHudTip(chip, e));
        chip.addEventListener("mouseleave", hideHudTip);
        draftEl.appendChild(chip);
      }
    }
  }
  (hudEls["hpfill"] as HTMLElement).style.width = `${Math.max(0, (g.baseHp / g.baseMaxHp) * 100)}%`;
  hudEls["hpfill"].parentElement!.title = `Base HP ${Math.ceil(g.baseHp)} / ${g.baseMaxHp}`;

  // Toggle
  (hudEls["togCur"] as HTMLButtonElement).classList.toggle("active", g.toggle === "currency");
  (hudEls["togSpin"] as HTMLButtonElement).classList.toggle("active", g.toggle === "spin");
  (hudEls["togSpin"] as HTMLButtonElement).disabled = !has(g, "slots.base");

  // Ring
  const q = g.question;
  const ring = $("ring-fg");
  const frac = CONFIG.timer.timerEnabled ? Math.min(1, q.elapsed / q.window) : 0;
  ring.setAttribute("stroke-dashoffset", `${RING_C * (1 - frac)}`);
  ring.setAttribute("class", `ring-fg${q.answered ? " correct" : q.wrongFlash > 0 ? " wrong" : ""}`);
  $("ring-time").textContent = CONFIG.timer.timerEnabled ? `${Math.ceil(q.window - q.elapsed)}` : "∞";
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
    info.textContent = `queued spins: ${g.slots.queue}${g.slots.lastJackpot >= 2 ? ` — jackpot ×${g.slots.lastJackpot}!` : ""}`
      + ` · auto-spin in ${g.autoSpinCd}`;
  } else {
    sbox.classList.add("hidden");
  }

  // Barracks anticipation: always-visible countdown to the next deterministic fire.
  const barracksCd = $("barracks-cd");
  const count = barracksCount(g);
  if (count > 0) {
    barracksCd.classList.remove("hidden");
    barracksCd.textContent = `🏕️ ×${count} — next troop${count > 1 ? "s" : ""} in ${g.barracksCd} answer${g.barracksCd === 1 ? "" : "s"}`;
    barracksCd.classList.toggle("cd-ready", g.barracksCd === 1);
  } else {
    barracksCd.classList.add("hidden");
  }

  // Spawn buttons
  const row = $("spawn-row");
  const wantBasic = has(g, "troops.spend");
  const wantHealth = has(g, "troops.health");
  const wantFast = has(g, "troops.fast");
  const sig = `${wantBasic}-${wantHealth}-${wantFast}`;
  if (row.dataset.sig !== sig) {
    row.dataset.sig = sig;
    row.innerHTML = "";
    if (wantBasic || wantHealth || wantFast) row.appendChild(el("span", "muted", "Spawn:"));
    const kinds = (["basic", "health", "fast"] as const).filter((k) =>
      k === "basic" ? wantBasic : has(g, `troops.${k}`)
    );
    for (const kind of kinds) {
      const b = el("button", "", "") as HTMLButtonElement;
      b.dataset.kind = kind;
      b.onclick = () => spendSpawn(g, kind);
      row.appendChild(b);
    }
  }
  for (const b of Array.from(row.querySelectorAll("button")) as HTMLButtonElement[]) {
    const kind = b.dataset.kind as "basic" | "health" | "fast";
    const cost = spendSpawnCost(kind);
    const label = kind === "basic" ? "Basic" : kind === "health" ? "Health unit" : "Fast unit";
    b.textContent = `${label} (${cost}$)`;
    b.disabled = g.currency < cost || g.phase !== "combat";
  }

  refreshPanel(g);
  refreshDraftBanner(g);
  refreshOverlay(g);
  refreshSkillTree(g);
}
