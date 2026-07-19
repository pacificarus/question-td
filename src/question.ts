// The question timer (§3): continuously cycling typed-answer multiplication
// questions. Correct answer colors the ring; payout fires when the cycle
// completes. Wrong answer flashes and restarts immediately.
import { CONFIG } from "./config";
import type { Game } from "./types";
import { randInt } from "./util";
import { currencyCyclePayout, has } from "./upgrades";
import { barracksAnswerTick } from "./troops";
import { queueSpin, autoSpinTick } from "./slots";

export function currentWindow(g: Game): number {
  return CONFIG.timer.windowTiers[g.timerTier];
}

export function newQuestion(g: Game): void {
  g.question.a = randInt(CONFIG.timer.questionMin, CONFIG.timer.questionMax);
  g.question.b = randInt(CONFIG.timer.questionMin, CONFIG.timer.questionMax);
  g.question.elapsed = 0;
  g.question.window = currentWindow(g);
  g.question.answered = false;
}

// Fires a correct cycle's payout. Used both by the timed cycle-completion path
// and the untimed instant-payout path. The fast bonus applies to currency
// payouts only — a spin-toggle cycle just queues a spin and gets no bonus. It
// also deliberately does NOT touch the cash slot symbol, which calls
// currencyCyclePayout on its own during spins.
function payoutCycle(g: Game): void {
  if (g.toggle === "spin" && has(g, "slots.base")) {
    queueSpin(g);
    return;
  }
  const fast = 1 + (g.buys["fastBonus"] ?? 0) * CONFIG.shop.fastBonus.per * g.question.speedFrac;
  g.currency += currencyCyclePayout(g) * fast;
}

export function updateQuestion(g: Game, dt: number): void {
  const q = g.question;
  if (q.wrongFlash > 0) q.wrongFlash -= dt;
  q.elapsed += dt; // measures answer speed in both modes
  if (!CONFIG.timer.timerEnabled) return; // untimed: no cycle completion, payout is instant on submit
  if (q.elapsed >= q.window) {
    if (q.answered) payoutCycle(g); // fires on completion of a correct cycle
    newQuestion(g);
  }
}

/** Returns 'correct' | 'wrong' | 'locked'. */
export function submitAnswer(g: Game, text: string): "correct" | "wrong" | "locked" {
  const q = g.question;
  if (q.answered) return "locked"; // already answered this cycle
  const val = parseInt(text.trim(), 10);
  if (!Number.isNaN(val) && val === q.a * q.b) {
    q.answered = true;
    // Capture speed before the haste skip mutates elapsed.
    const ref = CONFIG.timer.timerEnabled ? q.window : CONFIG.shop.fastBonus.refSec;
    q.speedFrac = Math.max(0, 1 - q.elapsed / ref);
    if (CONFIG.timer.timerEnabled) {
      // Haste skip is meaningless untimed — there's no window to skip ahead in.
      const skip = Math.min((g.buys["answerHaste"] ?? 0) * CONFIG.shop.answerHaste.per, CONFIG.shop.answerHaste.capSec);
      if (skip > 0) q.elapsed = Math.min(q.window, q.elapsed + skip);
    }
    g.streak++;
    // Cadence counters tick on every correct answer regardless of the payout
    // toggle; wrong answers deliberately don't reset them (only the streak does).
    barracksAnswerTick(g);
    autoSpinTick(g);
    if (!CONFIG.timer.timerEnabled) {
      // Untimed: pay out immediately and move on. newQuestion resets `answered`,
      // so the "locked" state never occurs untimed.
      payoutCycle(g);
      newQuestion(g);
    }
    return "correct";
  }
  // Wrong: only costs the wasted cycle — flash and restart with a new question
  const reveal = `${q.a} × ${q.b} = ${q.a * q.b}`;
  g.streak = 0;
  const flash = CONFIG.timer.wrongFlashSec;
  newQuestion(g);
  q.wrongFlash = flash;
  q.reveal = reveal;
  return "wrong";
}
