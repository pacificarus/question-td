// Read-only debug hooks (§12): inspect game state from the browser console.
// Usage: td.state(), td.enemies(), td.summary(), td.config
import { CONFIG } from "./config";
import type { Game } from "./types";

export function installDebugHooks(g: Game): void {
  const snapshot = () =>
    Object.freeze({
      phase: g.phase,
      level: g.level,
      time: g.time,
      duration: g.duration,
      spawnerStopped: g.spawnerStopped,
      baseHp: g.baseHp,
      baseMaxHp: g.baseMaxHp,
      currency: g.currency,
      points: g.points,
      kills: g.kills,
      streak: g.streak,
      toggle: g.toggle,
      question: { ...g.question },
      timerTier: g.timerTier,
      barracksCd: g.barracksCd,
      autoSpinTier: g.autoSpinTier,
      autoSpinCd: g.autoSpinCd,
      draftPool: [...g.draftPool],
      unlocked: [...g.unlocked],
      buys: { ...g.buys },
      meta: JSON.parse(JSON.stringify(g.meta)),
      counts: {
        enemies: g.enemies.length,
        troops: g.troops.length,
        projectiles: g.projectiles.length,
        towers: g.towers.filter(Boolean).length,
        rings: g.rings.length,
      },
    });

  (window as any).td = Object.freeze({
    get config() {
      return CONFIG;
    },
    state: snapshot,
    summary: () => JSON.stringify(snapshot(), null, 2),
    enemies: () => g.enemies.map((e) => Object.freeze({ id: e.id, hp: e.hp, maxHp: e.maxHp, d: Math.round(e.d), lane: e.lane, x: Math.round(e.x), y: Math.round(e.y), state: e.state, effects: [...e.effects], chainId: e.chainId })),
    troops: () => g.troops.map((t) => Object.freeze({ id: t.id, kind: t.kind, hp: t.hp, mergeLevel: t.mergeLevel, d: Math.round(t.d), lane: t.lane, x: Math.round(t.x), y: Math.round(t.y), engagedWith: t.engagedWith })),
    towers: () => g.towers.map((t) => (t ? Object.freeze({ slot: t.slot, type: t.type, variant: t.variant }) : null)),
    slots: () => Object.freeze({ reels: g.slots.reels.map((r) => r.symbol), queue: g.slots.queue, lastJackpot: g.slots.lastJackpot }),
  });
  console.info("[question-td] Debug hooks installed: td.state(), td.enemies(), td.troops(), td.towers(), td.slots(), td.config");
}
