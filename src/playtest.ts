// Playtesting menu (§12): in-browser editing of every progression variable,
// a save-reset button, and config export.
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

export function buildPlaytestPanel(g: Game, root: HTMLElement): void {
  const h = document.createElement("h3");
  h.textContent = "Playtest menu";
  root.appendChild(h);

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

  const note = document.createElement("div");
  note.className = "muted";
  note.style.fontSize = "11px";
  note.style.margin = "6px 0";
  note.textContent = "Every value below edits CONFIG live. Arrays are comma-separated.";
  root.appendChild(note);

  const entries: { path: string; value: any }[] = [];
  flatten(CONFIG, "", entries);
  for (const entry of entries) {
    if (entry.path === "version") continue;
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
    root.appendChild(row);
  }
}
