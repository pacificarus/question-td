// Canvas rendering: path, base, tower slots, enemies, troops, projectiles,
// pools, floating text. Pure drawing — no game logic here.
import { CONFIG } from "./config";
import type { Enemy, Game } from "./types";
import { WAYPOINTS, BASE_POS, TOWER_SLOTS } from "./path";
import { availableSlotCount, slotCap } from "./path";
import { slotPos, chainHas, towerStats } from "./towers";

const ENEMY_COLORS: [string, string][] = [
  ["turretForm", "#f59e0b"],
  ["turret", "#eab308"],
  ["boulder", "#a8a29e"],
  ["tank", "#b45309"],
  ["healer", "#f0abfc"],
  ["highDamage", "#ef4444"],
  ["ranged", "#60a5fa"],
  ["fast", "#fde047"],
  ["split", "#4ade80"],
];

function enemyColor(e: Enemy): string {
  for (const [eff, col] of ENEMY_COLORS) if (e.effects.includes(eff as any)) return col;
  return "#9aa5b1";
}

export function render(g: Game, ctx: CanvasRenderingContext2D): void {
  const W = CONFIG.map.width, H = CONFIG.map.height;
  ctx.clearRect(0, 0, W, H);

  // Path
  ctx.strokeStyle = "#242c38";
  ctx.lineWidth = CONFIG.map.pathWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(WAYPOINTS[0][0], WAYPOINTS[0][1]);
  for (const [x, y] of WAYPOINTS.slice(1)) ctx.lineTo(x, y);
  ctx.stroke();

  // Damage pools
  for (const p of g.pools) {
    ctx.fillStyle = "rgba(248,113,113,0.25)";
    ctx.beginPath(); ctx.arc(p.x, p.y, p.radius, 0, 7); ctx.fill();
  }

  // Tower slots
  const avail = availableSlotCount(g);
  const cap = slotCap(g.meta.tiers["towerSlots"] ?? 0);
  for (let i = 0; i < TOWER_SLOTS.length; i++) {
    const [x, y] = TOWER_SLOTS[i];
    const t = g.towers[i];
    if (i >= cap) {
      // meta-locked: raise the cap with the meta "towerSlots" upgrade
      ctx.strokeStyle = "#2a3240"; ctx.setLineDash([4, 4]);
      ctx.strokeRect(x - 16, y - 16, 32, 32); ctx.setLineDash([]);
      continue;
    }
    if (i >= avail) {
      // purchasable-but-unbought: brighter dashed box with a $ glyph
      ctx.strokeStyle = "#3a4454"; ctx.setLineDash([4, 4]);
      ctx.strokeRect(x - 16, y - 16, 32, 32); ctx.setLineDash([]);
      ctx.fillStyle = "#3a4454";
      ctx.font = "12px sans-serif"; ctx.textAlign = "center";
      ctx.fillText("$", x, y + 4);
      continue;
    }
    ctx.strokeStyle = "#3a4454";
    ctx.strokeRect(x - 16, y - 16, 32, 32);
    if (t) {
      // Range / aura circle
      const stats = towerStats(g, t);
      const isHeal = t.type === "aoe" && chainHas(t, "heal");
      ctx.strokeStyle = isHeal ? "rgba(74,222,128,0.18)" : "rgba(77,163,255,0.12)";
      ctx.beginPath(); ctx.arc(x, y, isHeal ? CONFIG.towers.healer.radius : stats.range, 0, 7); ctx.stroke();
      ctx.fillStyle = t.type === "proj" ? (chainHas(t, "heavy") ? "#f97316" : "#4da3ff") : isHeal ? "#4ade80" : "#c084fc";
      ctx.fillRect(x - 12, y - 12, 24, 24);
      ctx.fillStyle = "#10151c";
      ctx.font = "bold 12px sans-serif"; ctx.textAlign = "center";
      const label = t.type === "proj" ? (chainHas(t, "heavy") ? "H" : chainHas(t, "crit") ? "C" : "P") : isHeal ? "+" : chainHas(t, "chain") ? "%" : "A";
      ctx.fillText(label, x, y + 4);
    } else {
      ctx.fillStyle = "#2a3240";
      ctx.font = "10px sans-serif"; ctx.textAlign = "center";
      ctx.fillText("+", x, y + 3);
    }
  }

  // Share-network link lines: connect every pair of placed Share towers.
  ctx.strokeStyle = "rgba(77,163,255,0.18)";
  ctx.setLineDash([5, 5]);
  for (let i = 0; i < g.towers.length; i++) {
    const a = g.towers[i];
    if (!a || !chainHas(a, "share")) continue;
    for (let j = i + 1; j < g.towers.length; j++) {
      const b = g.towers[j];
      if (!b || !chainHas(b, "share")) continue;
      const pa = slotPos(a.slot), pb = slotPos(b.slot);
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    }
  }
  ctx.setLineDash([]);

  // Base
  ctx.fillStyle = g.baseHp > g.baseMaxHp * 0.3 ? "#4da3ff" : "#f87171";
  ctx.fillRect(BASE_POS.x - 20, BASE_POS.y - 14, 40, 30);
  ctx.fillStyle = "#10151c";
  ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
  ctx.fillText("BASE", BASE_POS.x, BASE_POS.y + 5);

  // Troops
  for (const t of g.troops) {
    if (t.hp <= 0) continue;
    const r = t.kind === "health" ? 8 : t.kind === "wizard" ? 6 : t.kind === "fast" ? 4 : 5 + Math.min(t.mergeLevel, 4);
    ctx.fillStyle = t.kind === "wizard" ? "#c084fc" : t.kind === "health" ? "#4ade80" : t.kind === "fast" ? "#fde047" : "#7dd3fc";
    ctx.beginPath(); ctx.arc(t.x, t.y, r, 0, 7); ctx.fill();
    if (t.mergeLevel > 0) {
      ctx.fillStyle = "#10151c"; ctx.font = "bold 8px sans-serif";
      ctx.fillText(`${t.mergeLevel}`, t.x, t.y + 3);
    }
    if (t.hp < t.maxHp) {
      ctx.fillStyle = "#0f1216"; ctx.fillRect(t.x - 8, t.y - r - 6, 16, 3);
      ctx.fillStyle = "#4ade80"; ctx.fillRect(t.x - 8, t.y - r - 6, 16 * (t.hp / t.maxHp), 3);
    }
  }

  // Enemies
  for (const e of g.enemies) {
    if (e.dead) continue;
    ctx.fillStyle = enemyColor(e);
    if (e.effects.includes("turretForm")) {
      // Deployed turret: square body plus a faint shooting-range hint circle.
      const s = e.radius * 2;
      ctx.fillRect(e.x - e.radius, e.y - e.radius, s, s);
      ctx.strokeStyle = "rgba(245,158,11,0.15)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(e.x, e.y, CONFIG.enemies.turret.range, 0, 7); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(e.x, e.y, e.radius, 0, 7); ctx.fill();
    }
    // Shield rings
    let ring = 0;
    const rings: [string, string][] = [["shieldSlot", "#fbbf24"], ["shieldTroop", "#7dd3fc"], ["shieldTower", "#f87171"]];
    for (const [eff, col] of rings) {
      if (e.effects.includes(eff as any)) {
        ctx.strokeStyle = col; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(e.x, e.y, e.radius + 2 + ring * 3, 0, 7); ctx.stroke();
        ring++;
      }
    }
    ctx.lineWidth = 1;
    // Status ticks
    if (e.dots.length > 0) { ctx.fillStyle = "#4ade80"; ctx.fillRect(e.x - 1.5, e.y - e.radius - 9, 3, 3); }
    if (e.vulnStacks > 0 || e.fastMarkT > 0) { ctx.fillStyle = "#f87171"; ctx.fillRect(e.x + 4, e.y - e.radius - 9, 3, 3); }
    if (e.chainId !== 0) { ctx.fillStyle = "#c084fc"; ctx.fillRect(e.x - 8, e.y - e.radius - 9, 3, 3); }
    // HP bar
    if (e.hp < e.maxHp) {
      ctx.fillStyle = "#0f1216"; ctx.fillRect(e.x - 7, e.y - e.radius - 5, 14, 3);
      ctx.fillStyle = "#f87171"; ctx.fillRect(e.x - 7, e.y - e.radius - 5, 14 * Math.max(0, e.hp / e.maxHp), 3);
    }
  }

  // Projectiles
  for (const p of g.projectiles) {
    if (p.dead || p.delay > 0) continue;
    if (p.kind === "fboulder") {
      ctx.fillStyle = "#d6d3d1";
      ctx.beginPath(); ctx.arc(p.x, p.y, 10 + 6 * (p.sizeHp / CONFIG.towers.boulder.size), 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = p.source === "slot" ? "#fbbf24" : p.source === "troop" ? "#c084fc" : "#e2e8f0";
      ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, 7); ctx.fill();
    }
  }

  // AoE tower ring pulses
  for (const ring of g.rings) {
    const frac = ring.t / ring.dur;
    const r = ring.maxR * frac;
    const alpha = 0.7 * (1 - frac);
    ctx.strokeStyle = `rgba(192,132,252,${alpha})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(ring.x, ring.y, r, 0, 7); ctx.stroke();
    ctx.lineWidth = 1;
  }

  // Floating text
  ctx.font = "bold 12px sans-serif"; ctx.textAlign = "center";
  for (const f of g.floats) {
    ctx.globalAlpha = Math.min(1, f.t * 2);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y - (1 - f.t) * 18);
    ctx.globalAlpha = 1;
  }

  // Spawner-stopped notice
  if (g.spawnerStopped && g.phase === "combat") {
    ctx.fillStyle = "rgba(74,222,128,0.9)";
    ctx.font = "bold 16px sans-serif";
    ctx.fillText(`Spawner stopped — clear the remaining ${g.enemies.length} enemies!`, W / 2, 30);
  }
}
