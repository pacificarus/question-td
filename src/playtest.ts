// Playtesting menu (§12): in-browser editing of every progression variable,
// live game-state editing, a filterable/grouped config editor, a save-reset
// button, and config export.
import { CONFIG } from "./config";
import type { Game } from "./types";
import { wipeSave } from "./save";

function flatten(obj: any, prefix: string, out: { path: string; value: any }[]): void {
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    const p = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === "object" && !Array.isArray(v)) flatten(v, p, out);
    else out.push({ path: p, value: v });
  }
}

function setByPath(obj: any, path: string, value: any): void {
  const parts = path.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
  cur[parts[parts.length - 1]] = value;
}

// Editable live-game-state fields (distinct from CONFIG — these are per-run
// numbers on the Game object itself, not tuning constants).
interface StateField { label: string; get: (g: Game) => number; set: (g: Game, v: number) => void }
const STATE_FIELDS: StateField[] = [
  { label: "currency", get: (g) => g.currency, set: (g, v) => { g.currency = v; } },
  { label: "points", get: (g) => g.points, set: (g, v) => { g.points = v; } },
  { label: "meta.currency", get: (g) => g.meta.currency, set: (g, v) => { g.meta.currency = v; } },
  { label: "baseHp", get: (g) => g.baseHp, set: (g, v) => { g.baseHp = v; } },
  { label: "baseMaxHp", get: (g) => g.baseMaxHp, set: (g, v) => { g.baseMaxHp = v; } },
  { label: "time", get: (g) => g.time, set: (g, v) => { g.time = v; } },
  { label: "kills", get: (g) => g.kills, set: (g, v) => { g.kills = v; } },
  { label: "streak", get: (g) => g.streak, set: (g, v) => { g.streak = v; } },
  { label: "meta.level (takes effect next level)", get: (g) => g.meta.level, set: (g, v) => { g.meta.level = v; } },
];

// Config groups (by top-level CONFIG key): collapsed by default, the filter
// box is the primary way in. Survives panel rebuilds (module scope), resets
// on reload — fine.
let openGroups = new Set<string>();

export function buildPlaytestPanel(g: Game, root: HTMLElement, pushUpdater: (fn: () => void) => void): void {
  const h = document.createElement("h3");
  h.textContent = "Playtest menu";
  root.appendChild(h);

  // ---------------------------------------------------------------------
  // a) Game state: quick buttons + exact-value editing.
  // ---------------------------------------------------------------------
  const stateHeading = document.createElement("h4");
  stateHeading.textContent = "Game state";
  root.appendChild(stateHeading);

  const btnRow = document.createElement("div");
  btnRow.style.display = "flex";
  btnRow.style.gap = "6px";
  btnRow.style.flexWrap = "wrap";
  root.appendChild(btnRow);

  const mkBtn = (label: string, fn: () => void) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = fn;
    btnRow.appendChild(b);
  };
  mkBtn("Export config", () => {
    const blob = new Blob([JSON.stringify(CONFIG, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "question-td-config.json";
    a.click();
    URL.revokeObjectURL(a.href);
  });
  mkBtn("Reset save & reload", () => { wipeSave(); location.reload(); });
  mkBtn("+120s level time", () => { g.time += 120; });
  mkBtn("+500 currency", () => { g.currency += 500; });
  mkBtn("+5 points", () => { g.points += 5; });
  mkBtn("+100 meta", () => { g.meta.currency += 100; });

  for (const f of STATE_FIELDS) {
    const row = document.createElement("div");
    row.className = "pt-state-row";
    const label = document.createElement("label");
    label.textContent = f.label;
    label.title = f.label;
    const input = document.createElement("input");
    input.type = "number";
    input.value = String(f.get(g));
    input.onchange = () => {
      const v = Number(input.value);
      if (Number.isNaN(v)) return;
      f.set(g, v);
    };
    row.append(label, input);
    root.appendChild(row);
    // Rewrite the live value each frame, but never fight the user mid-type.
    pushUpdater(() => { if (document.activeElement !== input) input.value = String(f.get(g)); });
  }

  // ---------------------------------------------------------------------
  // b) Filter box — searches config paths across all groups without a rebuild.
  // ---------------------------------------------------------------------
  const filterRow = document.createElement("div");
  filterRow.style.margin = "8px 0";
  const filterInput = document.createElement("input");
  filterInput.type = "text";
  filterInput.placeholder = "Filter config (e.g. spawn)…";
  filterInput.style.width = "100%";
  filterRow.appendChild(filterInput);
  root.appendChild(filterRow);

  const note = document.createElement("div");
  note.className = "muted";
  note.style.fontSize = "11px";
  note.style.margin = "6px 0";
  note.textContent = "Every value below edits CONFIG live. Arrays are comma-separated.";
  root.appendChild(note);

  // ---------------------------------------------------------------------
  // c) Config groups — flattened entries grouped by top-level CONFIG key.
  // ---------------------------------------------------------------------
  const entries: { path: string; value: any }[] = [];
  flatten(CONFIG, "", entries);

  const groups = new Map<string, { path: string; value: any }[]>();
  for (const entry of entries) {
    if (entry.path === "version") continue;
    const topKey = entry.path.split(".")[0];
    const arr = groups.get(topKey);
    if (arr) arr.push(entry);
    else groups.set(topKey, [entry]);
  }

  const groupBodies = new Map<string, HTMLElement>();
  const groupHeaders = new Map<string, HTMLElement>();
  const groupRows = new Map<string, HTMLElement[]>();

  for (const [key, groupEntries] of groups) {
    const header = document.createElement("button");
    header.className = "pt-group";
    const updateHeaderText = () => {
      header.textContent = `${openGroups.has(key) ? "▾" : "▸"} ${key} (${groupEntries.length})`;
    };
    updateHeaderText();
    root.appendChild(header);
    groupHeaders.set(key, header);

    const body = document.createElement("div");
    body.className = "pt-group-body";
    if (!openGroups.has(key)) body.classList.add("hidden");
    root.appendChild(body);
    groupBodies.set(key, body);

    header.onclick = () => {
      if (openGroups.has(key)) openGroups.delete(key); else openGroups.add(key);
      body.classList.toggle("hidden", !openGroups.has(key));
      updateHeaderText();
    };

    const rowEls: HTMLElement[] = [];
    for (const entry of groupEntries) {
      const row = document.createElement("div");
      row.className = "pt-row";
      const label = document.createElement("label");
      label.textContent = entry.path;
      label.title = entry.path;
      const input = document.createElement("input");
      const cur = () => {
        // Re-read current value (it may have changed)
        let v: any = CONFIG;
        for (const part of entry.path.split(".")) v = v[part];
        return v;
      };
      const v = cur();
      input.value = Array.isArray(v) ? v.join(",") : String(v);
      input.onchange = () => {
        const raw = input.value.trim();
        const old = cur();
        let parsed: any;
        if (Array.isArray(old)) parsed = raw.split(",").map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n));
        else if (typeof old === "number") { parsed = Number(raw); if (Number.isNaN(parsed)) return; }
        else if (typeof old === "boolean") parsed = raw === "true" || raw === "1";
        else parsed = raw;
        setByPath(CONFIG, entry.path, parsed);
      };
      row.append(label, input);
      body.appendChild(row);
      rowEls.push(row);
    }
    groupRows.set(key, rowEls);
  }

  // Filtering toggles `hidden` on rows/groups directly — no rebuild, so typing
  // stays smooth and input focus is never lost.
  filterInput.oninput = () => {
    const q = filterInput.value.trim().toLowerCase();
    if (q === "") {
      // Restore the remembered open/closed state.
      for (const [key, body] of groupBodies) body.classList.toggle("hidden", !openGroups.has(key));
      for (const [key, header] of groupHeaders) header.classList.remove("hidden");
      for (const rowEls of groupRows.values()) for (const rowEl of rowEls) rowEl.classList.remove("hidden");
      return;
    }
    for (const [key, rowEls] of groupRows) {
      let anyMatch = false;
      for (const rowEl of rowEls) {
        const label = rowEl.querySelector("label") as HTMLElement;
        const match = label.title.toLowerCase().includes(q);
        rowEl.classList.toggle("hidden", !match);
        if (match) anyMatch = true;
      }
      groupHeaders.get(key)!.classList.toggle("hidden", !anyMatch);
      groupBodies.get(key)!.classList.toggle("hidden", !anyMatch); // force-open groups with matches
    }
  };
}
