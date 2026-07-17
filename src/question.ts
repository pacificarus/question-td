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

export function updateQuestion(g: Game, dt: number): void {
  const q = g.question;
  if (q.wrongFlash > 0) q.wrongFlash -= dt;
  q.elapsed += dt;
  if (q.elapsed >= q.window) {
    if (q.answered) {
      // Payout fires on completion of a correct cycle
      if (g.toggle === "spin" && has(g, "slots.base")) {
        queueSpin(g);
      } else {
        const pay = currencyCyclePayout(g);
        g.currency += pay;
      }
    }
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
    const skip = Math.min((g.buys["answerHaste"] ?? 0) * CONFIG.shop.answerHaste.per, CONFIG.shop.answerHaste.capSec);
    if (skip > 0) q.elapsed = Math.min(q.window, q.elapsed + skip);
    g.streak++;
    // Cadence counters tick on every correct answer regardless of the payout
    // toggle; wrong answers deliberately don't reset them (only the streak does).
    barracksAnswerTick(g);
    autoSpinTick(g);
    return "correct";
  }
  // Wrong: only costs the wasted cycle — flash and restart with a new question
  g.streak = 0;
  const flash = CONFIG.timer.wrongFlashSec;
  newQuestion(g);
  q.wrongFlash = flash;
  return "wrong";
}
