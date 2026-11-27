// Gobble Dash 3D: the game itself. A turkey runs 1500 m down a farm road in
// three stages (Farmyard, Orchard, Kitchen), dodging ovens, falling carving
// knives, hay, fences, mud, laundry lines and a charging cow, while the farmer
// closes in from behind. Three hearts; the farmer catching up ends the run.
import { makeCamera, project, groundShadow, outlinedText } from './render3d.js';
import { STAGES, stageAt, makeScenery, drawSky, drawGround, drawFences, drawTree, drawBarn, recycleScenery } from './scenery.js';
import { drawTurkey, drawFarmer, drawCow, drawOven, drawKnife, drawHay, drawFenceBarrier, drawMud, drawLaundry, drawCorn, drawFeather, drawKnifeTelegraph, drawCowTelegraph } from './sprites.js';
import { makeAudio } from './audio.js';
import { mulberry32, makeDeck, clamp, lerp } from './rng.js';

export const GOAL = 1500;
const LANES = [-2.4, 0, 2.4];
const GRAVITY = 20;
const JUMP_V = 7.6; // apex ~1.45 m: clears ovens, hay and fences
const OBSTACLES = {
  oven: { clearH: 1.0, label: 'oven' },
  hay: { clearH: 0.95, label: 'haystack' },
  fence: { clearH: 1.05, label: 'fence' },
  knife: { clearH: 0.9, label: 'carving knife' },
  laundry: { clearH: 99, label: 'laundry line' }, // slide only, never jumpable
};

export function makeGame(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const audio = makeAudio();
  const rng = mulberry32(20261127);
  const scenery = makeScenery(1337);
  const obstacleDeck = makeDeck(rng, ['oven', 'hay', 'fence', 'laundry', 'mud', 'oven', 'hay']);
  const laneDeck = makeDeck(rng, [0, 1, 2]);

  const game = {
    screen: 'title', // title | run | caught | escaped
    time: 0,
    distance: 0,
    turkeyZ: 0,
    score: 0,
    hearts: 3,
    farmer: 15,
    stamina: 100,
    speed: 0,
    lane: 1,
    laneX: 0,
    jumpY: 0,
    jumpV: 0,
    sliding: false,
    slideT: 0,
    sprinting: false,
    invulnT: 0,
    stumbleT: 0,
    shakeT: 0,
    legPhase: 0,
    boostT: 0,
    objects: [],
    nextSpawnAt: 40,
    stats: { jumps: 0, slides: 0, corn: 0, feathers: 0, knivesDodged: 0, cowsDodged: 0, hits: 0 },
    endReason: '',
    endStats: null,
    paused: false,
    muted: false,
    keys: {},
  };

  // ------------------------------------------------------------ helpers

  function stage() {
    return stageAt(game.distance);
  }

  function stageIndex() {
    return STAGES.indexOf(stage());
  }

  function baseSpeed() {
    return 10 * (1 + stageIndex() * 0.15);
  }

  function currentSpeed() {
    let s = baseSpeed();
    if (game.sprinting && game.stamina > 0) s *= 1.5;
    if (game.boostT > 0) s *= 1.25;
    if (game.stumbleT > 0) s *= 0.4;
    if (onMud()) s *= 0.55;
    return s;
  }

  function onMud() {
    for (const o of game.objects) {
      if (o.kind === 'mud' && Math.abs(o.z - game.turkeyZ) < 1.6 && Math.abs(o.x - game.laneX) < 1.2) return true;
    }
    return false;
  }

  function spawnGap() {
    return [16, 13, 10][stageIndex()];
  }

  // ------------------------------------------------------------ spawning

  function spawnEvent() {
    const z = game.turkeyZ + 120;
    const roll = rng();
    if (roll < 0.12) {
      spawnCow(z);
    } else if (roll < 0.24) {
      spawnKnife(z);
    } else if (roll < 0.34) {
      spawnCornLine(z);
    } else if (roll < 0.40) {
      game.objects.push({ kind: 'feather', x: LANES[laneDeck()], z, taken: false });
    } else {
      const kind = obstacleDeck();
      const lane = laneDeck();
      game.objects.push({ kind, x: LANES[lane], z, state: 'live', hit: false });
    }
    game.nextSpawnAt = game.distance + spawnGap() * (0.85 + rng() * 0.4);
  }

  function spawnCow(z) {
    const dir = rng() < 0.5 ? 1 : -1;
    game.objects.push({
      kind: 'cow',
      x: dir > 0 ? -8 : 8,
      z: z + rng() * 10,
      dir,
      state: 'warn',
      t: 0,
      legPhase: 0,
      hit: false,
      dodged: false,
    });
    audio.moo();
  }

  function spawnKnife(z) {
    const lane = laneDeck();
    game.objects.push({
      kind: 'knife',
      x: LANES[lane],
      z: z + rng() * 8,
      y: 6,
      state: 'warn',
      t: 0,
      hit: false,
      dodged: false,
    });
    audio.whistle();
  }

  function spawnCornLine(z) {
    const lane = laneDeck();
    for (let i = 0; i < 3; i++) {
      game.objects.push({ kind: 'corn', x: LANES[lane], z: z + i * 4, taken: false });
    }
  }

  // ------------------------------------------------------------ actions

  function startRun() {
    game.screen = 'run';
    game.distance = 0;
    game.turkeyZ = 0;
    game.score = 0;
    game.hearts = 3;
    game.farmer = 15;
    game.stamina = 100;
    game.lane = 1;
    game.laneX = 0;
    game.jumpY = 0;
    game.jumpV = 0;
    game.sliding = false;
    game.slideT = 0;
    game.invulnT = 0;
    game.stumbleT = 0;
    game.boostT = 0;
    game.objects = [];
    game.nextSpawnAt = 40;
    game.stats = { jumps: 0, slides: 0, corn: 0, feathers: 0, knivesDodged: 0, cowsDodged: 0, hits: 0 };
    game.endReason = '';
    audio.unlock();
    audio.click();
  }

  function doJump() {
    if (game.screen !== 'run') return;
    if (game.jumpY <= 0.01 && !game.sliding) {
      game.jumpV = JUMP_V;
      game.stats.jumps++;
      audio.jump();
    }
  }

  function doSlide() {
    if (game.screen !== 'run') return;
    if (game.jumpY <= 0.01 && !game.sliding) {
      game.sliding = true;
      game.slideT = 0.65;
      game.stats.slides++;
      audio.slide();
    }
  }

  function switchLane(dir) {
    if (game.screen !== 'run') return;
    game.lane = clamp(game.lane + dir, 0, 2);
  }

  function endRun(kind, reason) {
    game.screen = kind; // 'caught' | 'escaped'
    game.endReason = reason;
    game.endStats = {
      score: game.score,
      distance: Math.floor(game.distance),
      time: game.time,
      hearts: game.hearts,
      jumps: game.stats.jumps,
      slides: game.stats.slides,
      corn: game.stats.corn,
      feathers: game.stats.feathers,
      knivesDodged: game.stats.knivesDodged,
      cowsDodged: game.stats.cowsDodged,
    };
    if (kind === 'caught') audio.caught();
    else audio.escaped();
  }

  function takeHit(what) {
    if (game.invulnT > 0) return;
    game.hearts--;
    game.stats.hits++;
    game.farmer = clamp(game.farmer + 20, 0, 100);
    game.stumbleT = 0.8;
    game.invulnT = 1.2;
    game.shakeT = 0.35;
    audio.hit();
    if (game.hearts <= 0) endRun('caught', `The ${what} stopped you — and the farmer caught up.`);
  }

  // ------------------------------------------------------------ update

  function update(dt) {
    if (game.paused) return;
    game.time += dt;
    if (game.screen === 'title') {
      // The camera drifts forward behind an idle turkey on the title screen.
      game.turkeyZ += 2 * dt;
      game.legPhase += dt * 2;
      recycleScenery(scenery, game.turkeyZ, rng);
      return;
    }
    if (game.screen !== 'run') return;

    // Sprint + stamina.
    game.sprinting = !!game.keys['Shift'] && game.stamina > 1;
    if (game.sprinting) game.stamina = Math.max(0, game.stamina - 26 * dt);
    else game.stamina = Math.min(100, game.stamina + 14 * dt);

    // Lane movement: smooth.
    game.laneX = lerp(game.laneX, LANES[game.lane], Math.min(1, dt * 10));

    // Jump physics.
    if (game.jumpV !== 0 || game.jumpY > 0) {
      game.jumpY += game.jumpV * dt;
      game.jumpV -= GRAVITY * dt;
      if (game.jumpY <= 0) {
        game.jumpY = 0;
        game.jumpV = 0;
      }
    }
    // Slide timer.
    if (game.sliding) {
      game.slideT -= dt;
      if (game.slideT <= 0) game.sliding = false;
    }
    if (game.invulnT > 0) game.invulnT -= dt;
    if (game.stumbleT > 0) game.stumbleT -= dt;
    if (game.shakeT > 0) game.shakeT -= dt;
    if (game.boostT > 0) game.boostT -= dt;

    // Forward motion.
    game.speed = currentSpeed();
    game.turkeyZ += game.speed * dt;
    game.distance = game.turkeyZ;
    game.legPhase += game.speed * dt * 1.5;
    game.score += game.speed * dt * 1;

    // The farmer creeps closer; sprinting and food push him back.
    game.farmer = clamp(game.farmer + 1.2 * dt - (game.sprinting ? 5 * dt : 0), 0, 100);
    if (game.farmer >= 100) {
      endRun('caught', 'The farmer caught up with you.');
      return;
    }
    if (game.distance >= GOAL) {
      endRun('escaped', 'You outran the farmer all the way to the back door.');
      return;
    }

    // Spawning.
    if (game.distance >= game.nextSpawnAt) spawnEvent();

    // Objects: states, movement, collisions.
    for (const o of game.objects) {
      if (o.kind === 'cow') {
        o.legPhase += dt * 8;
        if (o.state === 'warn') {
          o.t += dt;
          if (o.t > 1.0) {
            o.state = 'cross';
            o.t = 0;
          }
        } else if (o.state === 'cross') {
          o.x += o.dir * 3.4 * dt;
          if ((o.dir > 0 && o.x > 9) || (o.dir < 0 && o.x < -9)) {
            o.state = 'gone';
            if (!o.hit) {
              game.stats.cowsDodged++;
              game.score += 15;
            }
          }
        }
        if (o.state === 'cross' && Math.abs(o.z - game.turkeyZ) < 1.3 && Math.abs(o.x - game.laneX) < 1.6) {
          if (!o.hit) {
            o.hit = true;
            takeHit('cow');
          }
        }
      } else if (o.kind === 'knife') {
        if (o.state === 'warn') {
          o.t += dt;
          if (o.t > 0.9) {
            o.state = 'fall';
            o.t = 0;
          }
        } else if (o.state === 'fall') {
          o.y -= 22 * dt;
          if (o.y <= 0) {
            o.y = 0;
            o.state = 'stuck';
            if (Math.abs(o.x - game.laneX) < 1.1 && Math.abs(o.z - game.turkeyZ) < 1.0) takeHit('carving knife');
          }
        } else if (o.state === 'stuck') {
          if (!o.hit && Math.abs(o.z - game.turkeyZ) < 1.0 && Math.abs(o.x - game.laneX) < 1.15) {
            if (game.jumpY < OBSTACLES.knife.clearH) {
              o.hit = true;
              takeHit('carving knife');
            }
          }
          if (!o.dodged && o.z < game.turkeyZ - 2) {
            o.dodged = true;
            game.stats.knivesDodged++;
            game.score += 10;
          }
        }
      } else if (o.kind === 'corn' || o.kind === 'feather') {
        if (!o.taken && Math.abs(o.z - game.turkeyZ) < 1.1 && Math.abs(o.x - game.laneX) < 1.2 && game.jumpY < 1.3) {
          o.taken = true;
          if (o.kind === 'corn') {
            game.stats.corn++;
            game.score += 10;
            game.boostT = 1.5;
            game.farmer = clamp(game.farmer - 8, 0, 100);
            audio.coin();
          } else {
            game.stats.feathers++;
            game.score += 50;
            game.farmer = clamp(game.farmer - 15, 0, 100);
            audio.feather();
          }
        }
      } else if (o.kind === 'mud') {
        // Slowing is continuous; no hit.
      } else {
        // Solid obstacles: oven, hay, fence, laundry.
        if (!o.hit && Math.abs(o.z - game.turkeyZ) < 1.0 && Math.abs(o.x - game.laneX) < 1.15) {
          if (o.kind === 'laundry') {
            if (!game.sliding) {
              o.hit = true;
              takeHit('laundry line');
            }
          } else if (game.jumpY < OBSTACLES[o.kind].clearH) {
            o.hit = true;
            takeHit(OBSTACLES[o.kind].label);
          }
        }
      }
    }
    // Drop what fell behind.
    game.objects = game.objects.filter((o) => o.z > game.turkeyZ - 18 && o.state !== 'gone');
    recycleScenery(scenery, game.turkeyZ, rng);
  }

  // ------------------------------------------------------------ render

  function render() {
    const st = stage();
    const shakeX = game.shakeT > 0 ? (rng() - 0.5) * 8 : 0;
    const shakeY = game.shakeT > 0 ? (rng() - 0.5) * 6 : 0;
    ctx.save();
    ctx.translate(shakeX, shakeY);
    const cam = makeCamera(W, H, game.laneX * 0.55, 2.3 + game.jumpY * 0.3, game.turkeyZ - 7.5);

    drawSky(ctx, cam, st, game.time, scenery);
    drawGround(ctx, cam, st, game.turkeyZ);
    drawFences(ctx, cam, game.turkeyZ);

    // Drawables far to near: trees, barns, then every object.
    const draws = [];
    for (const t of scenery.trees) {
      if (t.z > game.turkeyZ - 10 && t.z < game.turkeyZ + 130) {
        draws.push({ z: t.z, fn: () => drawTree(ctx, cam, t, st) });
      }
    }
    for (const b of scenery.barns) {
      if (b.z > game.turkeyZ - 10 && b.z < game.turkeyZ + 135) {
        draws.push({ z: b.z, fn: () => drawBarn(ctx, cam, b) });
      }
    }
    for (const o of game.objects) {
      if (o.z < game.turkeyZ - 12 || o.z > game.turkeyZ + 125) continue;
      if (o.taken || o.state === 'gone') continue;
      draws.push({
        z: o.z,
        fn: () => drawObject(o, cam),
      });
    }
    draws.sort((a, b) => b.z - a.z);
    for (const d of draws) d.fn();

    // The turkey (and its shadow) at the camera's focus.
    const blink = game.invulnT > 0 && Math.floor(game.time * 12) % 2 === 0;
    if (!blink) {
      drawTurkey(ctx, cam, game.laneX, game.turkeyZ, game.jumpY, game.legPhase, game.sliding, game.sprinting);
    }
    // The farmer looming from behind.
    if (game.screen === 'run') drawFarmer(ctx, cam, game.farmer, game.time);

    ctx.restore();

    // Screens and HUD on top (no shake).
    if (game.screen === 'title') drawTitle();
    else {
      drawHud();
      if (game.screen === 'caught') drawEnd('CAUGHT BY THE FARMER!', '#c0392b', game.endReason);
      if (game.screen === 'escaped') drawEnd('ESCAPED!', '#2e7d32', game.endReason);
    }
  }

  function drawObject(o, cam) {
    switch (o.kind) {
      case 'oven':
        drawOven(ctx, cam, o.x, o.z, game.time);
        break;
      case 'hay':
        drawHay(ctx, cam, o.x, o.z);
        break;
      case 'fence':
        drawFenceBarrier(ctx, cam, o.x, o.z);
        break;
      case 'mud':
        drawMud(ctx, cam, o.x, o.z);
        break;
      case 'laundry':
        drawLaundry(ctx, cam, o.x, o.z, game.time);
        break;
      case 'knife':
        if (o.state === 'warn') drawKnifeTelegraph(ctx, cam, o.x, o.z, game.time);
        else drawKnife(ctx, cam, o.x, o.z, o.y, o.state === 'stuck');
        break;
      case 'cow':
        if (o.state === 'warn') drawCowTelegraph(ctx, cam, o.x > 0 ? 5.5 : -5.5, o.z, game.time);
        else if (o.state === 'cross') drawCow(ctx, cam, o.x, o.z, o.dir, o.legPhase);
        break;
      case 'corn':
        drawCorn(ctx, cam, o.x, o.z, game.time);
        break;
      case 'feather':
        drawFeather(ctx, cam, o.x, o.z, game.time);
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------ HUD + screens

  function drawHud() {
    const st = stage();
    ctx.fillStyle = 'rgba(40,25,10,0.82)';
    ctx.fillRect(0, 0, W, 64);
    // Title + stage.
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd23b';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText('GOBBLE DASH 3D', 16, 20);
    ctx.fillStyle = '#f5e9c8';
    ctx.font = 'bold 13px Georgia, serif';
    ctx.fillText('· ' + st.name, 16, 46);
    // Score + distance.
    ctx.fillStyle = '#ffd23b';
    ctx.font = 'bold 19px Georgia, serif';
    ctx.fillText('SCORE ' + Math.floor(game.score), 240, 20);
    ctx.fillStyle = '#f5e9c8';
    ctx.font = '15px Georgia, serif';
    ctx.fillText('DIST ' + Math.floor(game.distance) + ' / ' + GOAL + ' m', 240, 46);
    // Hearts.
    ctx.font = '24px Georgia, serif';
    let hearts = '';
    for (let i = 0; i < 3; i++) hearts += i < game.hearts ? '♥' : '♡';
    ctx.fillStyle = '#ff5b5b';
    ctx.fillText(hearts, 470, 32);
    // Farmer bar.
    ctx.fillStyle = '#f5e9c8';
    ctx.font = 'bold 12px Georgia, serif';
    ctx.fillText('FARMER', 580, 16);
    bar(580, 26, 190, 12, game.farmer / 100, game.farmer > 70 ? '#ff3b30' : game.farmer > 45 ? '#ff9500' : '#7ed957');
    if (game.farmer > 70) {
      ctx.fillStyle = '#ff3b30';
      ctx.font = 'bold 12px Georgia, serif';
      ctx.fillText('TOO CLOSE!', 580, 52);
    }
    // Stamina bar.
    ctx.fillStyle = '#f5e9c8';
    ctx.font = 'bold 12px Georgia, serif';
    ctx.fillText('SPRINT', 800, 16);
    bar(800, 26, 150, 12, game.stamina / 100, '#4fc3f7');
    ctx.fillStyle = '#f5e9c8';
    ctx.font = '12px Georgia, serif';
    ctx.fillText(game.sprinting ? 'SPRINTING!' : 'SHIFT = sprint', 800, 52);
    // Controls hint.
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd23b';
    ctx.font = '13px Georgia, serif';
    ctx.fillText('A/D jalur · SPACE lompat · S slide', W - 16, 20);
    ctx.fillStyle = '#f5e9c8';
    ctx.fillText('SHIFT sprint · M suara', W - 16, 44);
    // Progress bar under the HUD.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, 64, W, 6);
    ctx.fillStyle = '#ffd23b';
    ctx.fillRect(0, 64, (W * clamp(game.distance / GOAL, 0, 1)), 6);
  }

  function bar(x, y, w, h, frac, color) {
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  }

  function drawTitle() {
    // Dim the scene behind the card.
    ctx.fillStyle = 'rgba(30,18,6,0.45)';
    ctx.fillRect(0, 0, W, H);
    const cw = 640;
    const ch = 430;
    const x0 = (W - cw) / 2;
    const y0 = (H - ch) / 2 - 10;
    ctx.fillStyle = '#fff8e6';
    ctx.strokeStyle = '#a63a2a';
    ctx.lineWidth = 4;
    roundRect(x0, y0, cw, ch, 14);
    ctx.fill();
    ctx.stroke();
    outlinedText(ctx, '🦃 GOBBLE DASH 3D', W / 2, y0 + 62, 52, '#c0392b');
    outlinedText(ctx, 'Farmyard Escape', W / 2, y0 + 116, 26, '#7d5228');
    ctx.fillStyle = '#3a2a1a';
    ctx.font = '17px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('Thanksgiving is coming. The farmer is behind you.', W / 2, y0 + 158);
    ctx.fillText('Run 1500 m from the farmyard to the kitchen — dodge the oven', W / 2, y0 + 184);
    ctx.fillText('and the carving knife, and do NOT get carved.', W / 2, y0 + 210);
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillStyle = '#7d5228';
    ctx.fillText('A / D switch lane  ·  SPACE / W jump  ·  S slide under lines', W / 2, y0 + 248);
    ctx.fillText('SHIFT sprint  ·  🌽 corn = speed boost  ·  🐄 cow charges — one hit hurts!', W / 2, y0 + 274);
    ctx.fillText('Farmer closes in when you stumble — corn pushes him back.', W / 2, y0 + 300);
    // START RUN button.
    const bw = 260;
    const bh = 54;
    const bx = (W - bw) / 2;
    const by = y0 + ch - 84;
    ctx.fillStyle = '#c0392b';
    roundRect(bx, by, bw, bh, 10);
    ctx.fill();
    outlinedText(ctx, '▶  START RUN', W / 2, by + bh / 2 + 1, 24, '#fff');
    ctx.fillStyle = '#7d5228';
    ctx.font = '13px Georgia, serif';
    ctx.fillText('Press ENTER or tap START', W / 2, by + bh + 22);
    game.titleButton = { x: bx, y: by, w: bw, h: bh };
  }

  function drawEnd(title, color, reason) {
    ctx.fillStyle = 'rgba(30,18,6,0.55)';
    ctx.fillRect(0, 0, W, H);
    const cw = 640;
    const ch = 400;
    const x0 = (W - cw) / 2;
    const y0 = (H - ch) / 2;
    ctx.fillStyle = '#fff8e6';
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    roundRect(x0, y0, cw, ch, 14);
    ctx.fill();
    ctx.stroke();
    outlinedText(ctx, title, W / 2, y0 + 64, 46, color);
    ctx.fillStyle = '#3a2a1a';
    ctx.font = '17px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(reason, W / 2, y0 + 116);
    const s = game.endStats || {};
    ctx.font = 'bold 19px Georgia, serif';
    ctx.fillStyle = '#7d5228';
    ctx.fillText(
      `SCORE ${s.score || 0}   DIST ${s.distance || 0} m   TIME ${Math.floor((s.time || 0) / 60)}:${String(Math.floor((s.time || 0) % 60)).padStart(2, '0')}   LIVES ${s.hearts || 0}`,
      W / 2,
      y0 + 162,
    );
    ctx.font = '17px Georgia, serif';
    ctx.fillText(
      `Jumps ${s.jumps || 0} · Slides ${s.slides || 0} · Corn ${s.corn || 0} · Feathers ${s.feathers || 0} · Knives dodged ${s.knivesDodged || 0} · Cows dodged ${s.cowsDodged || 0}`,
      W / 2,
      y0 + 196,
    );
    outlinedText(ctx, 'PRESS SPACE TO RUN AGAIN', W / 2, y0 + 268, 24, '#c0392b');
    ctx.fillStyle = '#7d5228';
    ctx.font = '14px Georgia, serif';
    ctx.fillText('1500 m to freedom — the farmer is still sharpening his knife.', W / 2, y0 + 312);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ------------------------------------------------------------ demo shots

  // Freeze the game in a staged scene for screenshots (?shot=chase|title|cow|escaped).
  function setupShot(name) {
    game.paused = true;
    // Re-seat the scenery around the turkey: in demo mode the world never
    // advances, so trees and barns must be placed ahead of the camera by hand.
    const seedTrees = (baseZ) => {
      scenery.trees.forEach((t, i) => {
        const side = i % 2 === 0 ? -1 : 1;
        t.x = side * (6 + ((i * 37) % 16));
        t.z = baseZ + 4 + ((i * 1.55) % 140);
      });
      scenery.barns.forEach((b, i) => {
        b.z = baseZ + 70 + i * 130;
      });
    };
    if (name === 'title') {
      game.screen = 'title';
      game.turkeyZ = 60;
      game.legPhase = 0.4;
      seedTrees(60);
      return;
    }
    if (name === 'escaped') {
      game.screen = 'escaped';
      game.endReason = 'You outran the farmer all the way to the back door.';
      game.endStats = { score: 1480, distance: 1500, time: 96, hearts: 2, jumps: 21, slides: 3, corn: 14, feathers: 2, knivesDodged: 5, cowsDodged: 2 };
      game.turkeyZ = 1500;
      game.distance = 1500;
      game.score = 1480;
      game.hearts = 2;
      seedTrees(1500);
      return;
    }
    // Run scenes: chase (cover) and cow. Obstacles sit CLOSE (12–34 m) so
    // they read big on the 1280x720 shot instead of dots on the horizon.
    game.screen = 'run';
    game.turkeyZ = 640;
    game.distance = 640;
    game.score = 1280;
    game.hearts = 3;
    game.farmer = name === 'cow' ? 38 : 70;
    game.stamina = name === 'cow' ? 82 : 64;
    game.sprinting = name === 'chase';
    game.legPhase = 0.9;
    game.time = 42;
    game.objects = [];
    seedTrees(640);
    if (name === 'cow') {
      game.objects.push({ kind: 'cow', x: 1.2, z: 655, dir: -1, state: 'cross', t: 0.8, legPhase: 2.2, hit: false, dodged: false });
      game.objects.push({ kind: 'laundry', x: LANES[2], z: 672, state: 'live', hit: false });
      game.objects.push({ kind: 'corn', x: LANES[0], z: 650, taken: false });
      game.objects.push({ kind: 'corn', x: LANES[0], z: 654, taken: false });
      game.objects.push({ kind: 'oven', x: LANES[1], z: 668, state: 'live', hit: false });
      game.lane = 0;
      game.laneX = LANES[0];
    } else {
      // chase (cover): oven ahead left, knife falling right, corn centre, farmer close.
      game.objects.push({ kind: 'oven', x: LANES[0], z: 654, state: 'live', hit: false });
      game.objects.push({ kind: 'knife', x: LANES[2], z: 656, y: 2.0, state: 'fall', t: 0, hit: false, dodged: false });
      game.objects.push({ kind: 'corn', x: LANES[1], z: 650, taken: false });
      game.objects.push({ kind: 'corn', x: LANES[1], z: 654, taken: false });
      game.objects.push({ kind: 'feather', x: LANES[0], z: 662, taken: false });
      game.objects.push({ kind: 'hay', x: LANES[0], z: 668, state: 'live', hit: false });
      game.objects.push({ kind: 'laundry', x: LANES[1], z: 676, state: 'live', hit: false });
      game.lane = 1;
      game.laneX = LANES[1];
    }
  }

  // ------------------------------------------------------------ public API

  return {
    game,
    startRun,
    doJump,
    doSlide,
    switchLane,
    update,
    render,
    setupShot,
    audio,
    debug: {
      setDistance(d) {
        game.turkeyZ = d;
        game.distance = d;
      },
      setHearts(h) {
        game.hearts = h;
      },
      setFarmer(f) {
        game.farmer = f;
      },
      spawn(kind, lane, dz) {
        const z = game.turkeyZ + (dz || 60);
        if (kind === 'cow') spawnCow(z);
        else if (kind === 'knife') spawnKnife(z);
        else game.objects.push({ kind, x: LANES[lane || 1], z, state: 'live', hit: false });
      },
      state() {
        return {
          screen: game.screen,
          distance: game.distance,
          score: game.score,
          hearts: game.hearts,
          farmer: game.farmer,
          stamina: game.stamina,
          lane: game.lane,
          objects: game.objects.length,
          stats: { ...game.stats },
        };
      },
    },
  };
}
