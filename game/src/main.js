// Boot and main loop for Gobble Dash 3D: input, the frame loop, and the
// ?shot= demo scenes the maker uses for screenshots.
import { makeGame } from './world.js';

const canvas = document.getElementById('game');
const api = makeGame(canvas);
const game = api.game;
window.__game = api;

let lastT = performance.now();
let acc = 0;
const STEP = 1 / 60;

function frame(now) {
  // Schedule the next frame FIRST: one bad render must never kill the loop.
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - lastT) / 1000);
  lastT = now;
  try {
    if (!game.paused) {
      // Fixed-timestep updates: game time tracks real time even when frames
      // are slow, and short physics steps never tunnel through obstacles.
      acc += dt;
      let n = 0;
      while (acc >= STEP && n < 8) {
        api.update(STEP);
        acc -= STEP;
        n++;
      }
      if (n === 8) acc = 0; // drop the backlog rather than spiral
    }
    api.render();
  } catch (err) {
    console.error('frame error (loop continues):', err && err.message);
  }
}

// Keyboard: lanes, jump, slide, sprint, mute, start / restart.
window.addEventListener('keydown', (e) => {
  game.keys[e.key] = true;
  if (e.key === ' ') e.preventDefault();
  if (e.repeat) return;
  api.audio.unlock();
  if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') api.switchLane(-1);
  else if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') api.switchLane(1);
  else if (e.key === ' ' || e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') {
    if (game.screen === 'run') api.doJump();
    else if (game.screen === 'title' || game.screen === 'caught' || game.screen === 'escaped') api.startRun();
  } else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') api.doSlide();
  else if (e.key === 'Enter') {
    if (game.screen !== 'run') api.startRun();
  } else if (e.key === 'm' || e.key === 'M') {
    game.muted = api.audio.toggleMute();
  }
});
window.addEventListener('keyup', (e) => {
  game.keys[e.key] = false;
});

// Mouse / touch: the START button starts, a tap mid-run jumps.
canvas.addEventListener('pointerdown', (e) => {
  api.audio.unlock();
  const r = canvas.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * canvas.width;
  const y = ((e.clientY - r.top) / r.height) * canvas.height;
  if (game.screen === 'title' && game.titleButton) {
    const b = game.titleButton;
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      api.startRun();
      return;
    }
  }
  if (game.screen === 'run') api.doJump();
  else if (game.screen === 'caught' || game.screen === 'escaped') api.startRun();
});

// A staged scene for screenshots: ?shot=chase (cover), title, cow, escaped.
// A demo scene freezes the world so the frame is identical every time.
const shot = new URLSearchParams(window.location.search).get('shot');
if (shot) {
  api.setupShot(shot);
  // One warm-up frame so trees and clouds settle, then render the frozen frame.
  api.update(0.016);
  api.render();
} else {
  requestAnimationFrame(frame);
}
