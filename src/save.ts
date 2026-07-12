// Meta save/load. Save data carries a version; on mismatch, wipe to defaults (§12).
import { CONFIG_VERSION } from "./config";
import type { MetaState } from "./types";

const KEY = "question-td-save";

export function defaultMeta(): MetaState {
  return { currency: 0, tiers: {}, level: 1 };
}

export function loadMeta(): MetaState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultMeta();
    const data = JSON.parse(raw);
    if (data.version !== CONFIG_VERSION) {
      localStorage.removeItem(KEY);
      return defaultMeta();
    }
    return { currency: data.currency ?? 0, tiers: data.tiers ?? {}, level: data.level ?? 1 };
  } catch {
    return defaultMeta();
  }
}

export function saveMeta(meta: MetaState): void {
  localStorage.setItem(
    KEY,
    JSON.stringify({ version: CONFIG_VERSION, currency: meta.currency, tiers: meta.tiers, level: meta.level })
  );
}

export function wipeSave(): void {
  localStorage.removeItem(KEY);
}
