// Entry point: bootstraps the game, UI, debug hooks, and the frame loop.
import { CONFIG } from "./config";
import { createGame, updateGame } from "./game";
import { initUI, refreshUI } from "./ui";
import { render } from "./render";
import { installDebugHooks } from "./debug";

const g = createGame();
initUI(g);
installDebugHooks(g);

const canvas = document.getElementById("map") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;

// Fixed-step simulation driven by setInterval so the game keeps running in
// hidden/background tabs (where requestAnimationFrame never fires); rendering
// happens on the same tick. Catch-up is capped to avoid death spirals.
const STEP = 0.025; // 25ms simulation step
const MAX_CATCHUP = 2; // seconds
let acc = 0;
let last = performance.now();

function tick(): void {
  const now = performance.now();
  acc += Math.min(MAX_CATCHUP, (now - last) / 1000);
  last = now;
  while (acc >= STEP) {
    updateGame(g, STEP * CONFIG.timeScale);
    acc -= STEP;
  }
  render(g, ctx);
  refreshUI(g);
}
setInterval(tick, 16);
