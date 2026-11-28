// Gobble Dash 3D: the game itself. A turkey runs 1500 m down a farm road in
// three stages (Farmyard, Orchard, Kitchen), dodging ovens, falling carving
// knives, hay, fences, mud, laundry lines and a charging cow, while the farmer
// closes in from behind. Three hearts; the farmer catching up ends the run.
import { makeCamera, project, groundShadow, outlinedText, lightWash, sunShafts } from './render3d.js';
import { createGL, newList, renderGL } from './gl3d.js';
import { STAGES, stageAt, makeScenery, drawSky, drawGround, drawFences, drawTree, drawBarn, drawWindmill, drawLeaves, recycleScenery, roadCenterAt } from './scenery.js';
import { drawTurkey, drawTurkeyFront, drawFarmer, drawCow, drawOven, drawKnife, drawHay, drawFenceBarrier, drawMud, drawLaundry, drawCorn, drawFeather, drawKnifeTelegraph, drawCowTelegraph, drawCook, drawCart, drawDust } from './sprites.js';
import { makeAudio } from './audio.js';
import { mulberry32, makeDeck, clamp } from './rng.js';

export const GOAL = 1500;
const LANES = [-2.4, 0, 2.4];
const GRAVITY = 20;
const JUMP_V = 7.6; // apex ~1.45 m: clears ovens, hay and fences
const OBSTACLES = {
  oven: { clearH: 1.0, label: 'oven', xRad: 1.15, zWin: 1.0 },
  hay: { clearH: 0.95, label: 'haystack', xRad: 1.15, zWin: 1.0 },
  fence: { clearH: 1.05, label: 'fence', xRad: 1.15, zWin: 1.0 },
  knife: { clearH: 0.9, label: 'carving knife', xRad: 1.15, zWin: 1.0 },
  laundry: { clearH: 99, label: 'laundry line', xRad: 1.15, zWin: 1.0 }, // slide only, never jumpable
  bighay: { clearH: 0.9, label: 'big haystack', xRad: 1.6, zWin: 0.9 },
  sideoven: { clearH: 1.0, label: 'side oven', xRad: 1.5, zWin: 1.3 },
  cart: { clearH: 0.9, label: 'farm cart', xRad: 1.3, zWin: 1.2 },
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
    steerVel: 0, // lateral velocity from holding A/D (m/s); drives the lean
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
    stats: { jumps: 0, slides: 0, corn: 0, feathers: 0, knivesDodged: 0, cowsDodged: 0, cooksDodged: 0, hits: 0 },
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
    if (offRoad()) s *= 0.55;
    return s;
  }

  function onMud() {
    for (const o of game.objects) {
      if (o.kind === 'mud' && Math.abs(o.z - game.turkeyZ) < 1.6 && Math.abs(o.x - game.laneX) < 1.2) return true;
    }
    return false;
  }

  // Past the road edge (|laneX| > 2.9) the turkey runs on grass: slow, and
  // the farmer gains on it. The road is 3.6 m half-wide.
  function offRoad() {
    return Math.abs(game.laneX) > 2.9;
  }

  function spawnGap() {
    return [16, 13, 10][stageIndex()];
  }

  // ------------------------------------------------------------ spawning

  function spawnEvent() {
    const z = game.turkeyZ + 120;
    const roll = rng();
    if (roll < 0.10) {
      spawnCook(z);
    } else if (roll < 0.18) {
      spawnCow(z);
    } else if (roll < 0.26) {
      spawnKnife(z);
    } else if (roll < 0.34) {
      spawnCornLine(z);
    } else if (roll < 0.40) {
      game.objects.push({ kind: 'feather', x: LANES[laneDeck()], z, taken: false });
    } else if (roll < 0.47) {
      // Big haystack in the middle of the road: jump it or steer around it.
      game.objects.push({ kind: 'bighay', x: 0, z, state: 'live', hit: false, dodged: false });
    } else if (roll < 0.53) {
      const side = rng() < 0.5 ? -1 : 1;
      game.objects.push({ kind: 'sideoven', side, x: side * 3.35, z, state: 'live', hit: false, dodged: false });
    } else if (roll < 0.58) {
      const side = rng() < 0.5 ? -1 : 1;
      game.objects.push({ kind: 'cart', side, x: side * 3.3, z, state: 'live', hit: false, dodged: false });
    } else {
      const kind = obstacleDeck();
      const lane = laneDeck();
      game.objects.push({ kind, x: LANES[lane], z, state: 'live', hit: false });
    }
    game.nextSpawnAt = game.distance + spawnGap() * (0.85 + rng() * 0.4);
  }

  // A cook waits at the roadside (outside the fence) with a carving knife.
  function spawnCook(z, side) {
    const s = side || (rng() < 0.5 ? -1 : 1);
    game.objects.push({
      kind: 'cook',
      side: s,
      x: s * 5.3,
      z: z + rng() * 8,
      state: 'warn',
      t: 0,
      hit: false,
      dodged: false,
    });
    audio.whistle();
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
    game.steerVel = 0;
    game.jumpY = 0;
    game.jumpV = 0;
    game.sliding = false;
    game.slideT = 0;
    game.invulnT = 0;
    game.stumbleT = 0;
    game.boostT = 0;
    game.objects = [];
    game.nextSpawnAt = 40;
    game.stats = { jumps: 0, slides: 0, corn: 0, feathers: 0, knivesDodged: 0, cowsDodged: 0, cooksDodged: 0, hits: 0 };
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
      cooksDodged: game.stats.cooksDodged,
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

    // Steering: hold A/D to turn left/right. Lateral speed 6.5 m/s, clamped
    // just inside the road edge; the turkey leans into the turn.
    const steer =
      (game.keys['a'] || game.keys['A'] || game.keys['ArrowLeft'] ? -1 : 0) +
      (game.keys['d'] || game.keys['D'] || game.keys['ArrowRight'] ? 1 : 0);
    game.steerVel = steer * 6.5;
    game.laneX = clamp(game.laneX + game.steerVel * dt, -3.3, 3.3);
    game.lane = clamp(Math.round((game.laneX + 2.4) / 2.4), 0, 2);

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

    // The farmer creeps closer; sprinting and food push him back, running
    // on the grass lets him gain faster.
    game.farmer = clamp(game.farmer + 1.2 * dt - (game.sprinting ? 5 * dt : 0) + (offRoad() ? 2.5 * dt : 0), 0, 100);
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
      } else if (o.kind === 'cook') {
        // The cook raises his knife ("!"), then sweeps it over the adjacent
        // lane. Be in another lane — or in the air — when it sweeps.
        if (o.state === 'warn') {
          o.t += dt;
          if (o.t > 1.1) {
            o.state = 'strike';
            o.t = 0;
          }
        } else if (o.state === 'strike') {
          o.t += dt;
          if (
            !o.hit &&
            Math.abs(o.z - game.turkeyZ) < 1.6 &&
            Math.abs(o.side * 2.4 - game.laneX) < 1.4 &&
            game.jumpY < 0.9
          ) {
            o.hit = true;
            takeHit("cook's knife");
          }
          if (o.t > 0.5) {
            o.state = 'done';
            o.t = 0;
          }
        } else if (!o.dodged && o.z < game.turkeyZ - 2) {
          o.dodged = true;
          if (!o.hit) {
            game.stats.cooksDodged++;
            game.score += 10;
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
        // Solid obstacles: oven, hay, fence, laundry, big haystack, side
        // oven, farm cart. x/z windows come from the OBSTACLES table.
        const spec = OBSTACLES[o.kind];
        if (!o.hit && Math.abs(o.z - game.turkeyZ) < spec.zWin && Math.abs(o.x - game.laneX) < spec.xRad) {
          if (o.kind === 'laundry') {
            if (!game.sliding) {
              o.hit = true;
              takeHit('laundry line');
            }
          } else if (game.jumpY < spec.clearH) {
            o.hit = true;
            takeHit(spec.label);
          }
        }
        if (!o.dodged && o.z < game.turkeyZ - 2) {
          o.dodged = true;
          if (!o.hit) {
            if (o.kind === 'bighay') game.score += 10;
            else if (o.kind === 'sideoven' || o.kind === 'cart') game.score += 5;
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
    // The camera rides the road: its x tracks the road centre at the
    // camera's depth plus a fraction of the turkey's lateral position.
    const cam = makeCamera(W, H, roadCenterAt(game.turkeyZ - 7.5) + game.laneX * 0.55, 2.3 + game.jumpY * 0.3, game.turkeyZ - 7.5);

    drawSky(ctx, cam, st, game.time, scenery);
    // WebGL environment (v4.9): ground, fences, trees, barns and windmills
    // are built as smooth-shaded triangles and composited under the 2D
    // characters. The depth buffer sorts the environment, so no painter's
    // order is needed for it.
    const gl = createGL(ctx, W, H);
    const L = newList();
    drawGround(L, cam, st, game.turkeyZ);
    drawFences(L, cam, game.turkeyZ, st);
    for (const t of scenery.trees) {
      if (t.z > game.turkeyZ - 10 && t.z < game.turkeyZ + 130) drawTree(L, cam, t, st);
    }
    for (const b of scenery.barns) {
      if (b.z > game.turkeyZ - 10 && b.z < game.turkeyZ + 135) drawBarn(L, cam, b, st);
    }
    for (const m of scenery.windmills) {
      if (m.z > game.turkeyZ - 10 && m.z < game.turkeyZ + 135) drawWindmill(L, cam, m, st, game.time);
    }
    if (gl && gl.gl) {
      const glCanvas = renderGL(gl, L, cam, st);
      if (glCanvas) ctx.drawImage(glCanvas, 0, 0);
    }
    // Warm directional wash + god-ray shafts from the sun, over the ground
    // but under the objects, so the light falls across the farm.
    lightWash(ctx, cam, st.sun.x, st.sun.glow);
    sunShafts(ctx, cam, st);

    // Drawables far to near: every object (characters and props stay
    // Canvas 2D, painted over the composited environment).
    const draws = [];
    for (const o of game.objects) {
      if (o.z < game.turkeyZ - 12 || o.z > game.turkeyZ + 125) continue;
      if (o.taken || o.state === 'gone') continue;
      draws.push({
        z: o.z,
        fn: () => drawObject(o, cam, st.shade),
      });
    }
    draws.sort((a, b) => b.z - a.z);
    for (const d of draws) d.fn();

    // Falling autumn leaves drifting through the air ahead of the camera.
    drawLeaves(ctx, cam, game.turkeyZ, game.time);

    // Dust kicked up behind the turkey's feet while it runs on the ground.
    if (game.screen === 'run' && game.jumpY < 0.05) {
      drawDust(ctx, cam, roadCenterAt(game.turkeyZ) + game.laneX, game.turkeyZ, game.time, game.sprinting);
    }

    // The turkey (and its shadow) at the camera's focus. Its world x is
    // the road centre at its depth plus its lateral offset; it leans into
    // a turn.
    const blink = game.invulnT > 0 && Math.floor(game.time * 12) % 2 === 0;
    if (!blink) {
      const lean = clamp(game.steerVel * 0.025, -0.2, 0.2);
      drawTurkey(ctx, cam, roadCenterAt(game.turkeyZ) + game.laneX, game.turkeyZ, game.jumpY, game.legPhase, game.sliding, game.sprinting, lean, st.shade);
    }
    // Feather burst right after a hit: five feathers flying off the turkey,
    // positions driven by the stumble timer so they are deterministic.
    if (game.stumbleT > 0) {
      const p = (0.8 - game.stumbleT) / 0.8;
      const turkeyScreen = project(cam, roadCenterAt(game.turkeyZ) + game.laneX, 1.2, game.turkeyZ);
      if (turkeyScreen) {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + 0.6;
          const r = 14 + p * 46;
          const fx = turkeyScreen.sx + Math.cos(a) * r;
          const fy = turkeyScreen.sy - Math.abs(Math.sin(a)) * r * 0.7 - p * 26;
          ctx.fillStyle = `rgba(138,90,43,${0.95 * (1 - p)})`;
          ctx.beginPath();
          ctx.ellipse(fx, fy, 7, 3.5, a, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // The farmer looming from behind.
    if (game.screen === 'run') drawFarmer(ctx, cam, game.farmer, game.time);

    ctx.restore();

    // Speed lines at the screen edges while sprinting.
    if (game.screen === 'run' && game.sprinting) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const ly = ((game.time * 900 + i * 137) % 720);
        const len = 40 + (i % 3) * 30;
        ctx.beginPath();
        ctx.moveTo(0, ly);
        ctx.lineTo(len, ly);
        ctx.moveTo(W, ly + 60);
        ctx.lineTo(W - len, ly + 60);
        ctx.stroke();
      }
    }

    // Screens and HUD on top (no shake).
    if (game.screen === 'title') drawTitle();
    else {
      drawHud();
      if (game.screen === 'caught') drawEnd('CAUGHT BY THE FARMER!', '#c0392b', game.endReason);
      if (game.screen === 'escaped') drawEnd('ESCAPED!', '#43a047', game.endReason); // leaf green (user order v4.14), same family as the title subtitle
    }
  }

  // Every object stores x as a lateral offset from the road centre at its
  // own depth; the world x is the centre plus that offset.
  function worldX(o) {
    return roadCenterAt(o.z) + o.x;
  }

  function drawObject(o, cam, shade) {
    const wx = worldX(o);
    switch (o.kind) {
      case 'oven':
        drawOven(ctx, cam, wx, o.z, game.time, 1, shade);
        break;
      case 'hay':
        drawHay(ctx, cam, wx, o.z, 1, 1, shade);
        break;
      case 'bighay':
        drawHay(ctx, cam, wx, o.z, 1.7, 1.0, shade);
        break;
      case 'sideoven':
        drawOven(ctx, cam, wx, o.z, game.time, 1.3, shade);
        break;
      case 'cart':
        drawCart(ctx, cam, wx, o.z, o.side, shade);
        break;
      case 'cook':
        drawCook(ctx, cam, wx, o.z, o.state, o.t, o.side, game.time, shade);
        break;
      case 'fence':
        drawFenceBarrier(ctx, cam, wx, o.z, shade);
        break;
      case 'mud':
        drawMud(ctx, cam, wx, o.z);
        break;
      case 'laundry':
        drawLaundry(ctx, cam, wx, o.z, game.time);
        break;
      case 'knife':
        if (o.state === 'warn') drawKnifeTelegraph(ctx, cam, wx, o.z, game.time);
        else drawKnife(ctx, cam, wx, o.z, o.y, o.state === 'stuck', shade);
        break;
      case 'cow':
        if (o.state === 'warn') drawCowTelegraph(ctx, cam, roadCenterAt(o.z) + (o.x > 0 ? 5.5 : -5.5), o.z, game.time);
        else if (o.state === 'cross') drawCow(ctx, cam, wx, o.z, o.dir, o.legPhase, shade);
        break;
      case 'corn':
        drawCorn(ctx, cam, wx, o.z, game.time);
        break;
      case 'feather':
        drawFeather(ctx, cam, wx, o.z, game.time);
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
    ctx.font = '900 24px "Noto Sans", sans-serif';
    ctx.fillText('GOBBLE DASH 3D', 16, 20);
    ctx.fillStyle = '#f5e9c8';
    ctx.font = '700 13px "Noto Sans", sans-serif';
    ctx.fillText('· ' + st.name, 16, 46);
    // Score + distance.
    ctx.fillStyle = '#ffd23b';
    ctx.font = '900 19px "Noto Sans", sans-serif';
    ctx.fillText('SCORE ' + Math.floor(game.score), 240, 20);
    ctx.fillStyle = '#f5e9c8';
    ctx.font = '400 15px "Noto Sans", sans-serif';
    ctx.fillText('DIST ' + Math.floor(game.distance) + ' / ' + GOAL + ' m', 240, 46);
    // Hearts.
    ctx.font = '700 24px "Noto Sans", sans-serif';
    let hearts = '';
    for (let i = 0; i < 3; i++) hearts += i < game.hearts ? '♥' : '♡';
    ctx.fillStyle = '#ff5b5b';
    ctx.fillText(hearts, 470, 32);
    // Farmer bar.
    ctx.fillStyle = '#f5e9c8';
    ctx.font = '800 12px "Noto Sans", sans-serif';
    ctx.fillText('FARMER', 580, 16);
    bar(580, 26, 190, 12, game.farmer / 100, game.farmer > 70 ? '#ff3b30' : game.farmer > 45 ? '#ff9500' : '#7ed957');
    if (game.farmer > 70) {
      ctx.fillStyle = '#ff3b30';
      ctx.font = '900 12px "Noto Sans", sans-serif';
      ctx.fillText('TOO CLOSE!', 580, 52);
    }
    // Stamina bar.
    ctx.fillStyle = '#f5e9c8';
    ctx.font = '800 12px "Noto Sans", sans-serif';
    ctx.fillText('SPRINT', 800, 16);
    bar(800, 26, 150, 12, game.stamina / 100, '#4fc3f7');
    ctx.fillStyle = '#f5e9c8';
    ctx.font = '700 12px "Noto Sans", sans-serif';
    ctx.fillText(game.sprinting ? 'SPRINTING!' : 'SHIFT = sprint', 800, 52);
    // Controls hint.
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd23b';
    ctx.font = '700 13px "Noto Sans", sans-serif';
    ctx.fillText('A/D belok · SPACE lompat · S slide', W - 16, 20);
    ctx.fillStyle = '#f5e9c8';
    ctx.fillText('SHIFT sprint · M suara', W - 16, 44);
    // Off-road warning.
    if (game.screen === 'run' && offRoad()) {
      outlinedText(ctx, 'RUMPUT — LAMBAT!', W / 2, 92, 22, '#ff9500');
    }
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
    outlinedText(ctx, 'Farmyard Escape', W / 2, y0 + 116, 26, '#43a047'); // leaf green (user order v4.14): fresh, readable on the cream card, distinct from the red title above
    ctx.fillStyle = '#3a2a1a';
    ctx.font = '400 17px "Noto Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Thanksgiving is coming. The farmer is behind you.', W / 2, y0 + 158);
    ctx.fillText('Run 1500 m from the farmyard to the kitchen — dodge the oven', W / 2, y0 + 184);
    ctx.fillText('and the carving knife, and do NOT get carved.', W / 2, y0 + 210);
    ctx.font = '700 15px "Noto Sans", sans-serif';
    ctx.fillStyle = '#7d5228';
    ctx.fillText('A / D steer left-right  ·  SPACE / W jump  ·  S slide under lines', W / 2, y0 + 248);
    ctx.fillText('SHIFT sprint  ·  🌽 corn = speed boost  ·  🐄 cow charges — one hit hurts!', W / 2, y0 + 274);
    ctx.fillText('The cook waits at the roadside with his knife — steer clear of the "!".', W / 2, y0 + 300);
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
    ctx.font = '400 13px "Noto Sans", sans-serif';
    ctx.fillText('Press ENTER or tap START', W / 2, by + bh + 22);
    game.titleButton = { x: bx, y: by, w: bw, h: bh };
    // v4.11: the turkey FACING the camera, as the title mascot. It stands
    // on the road at the card's bottom-right corner (centre x=1010, feet
    // y=688, scale 100: fan top y~478, head y 524-576, body y 566-686).
    // Only the fan's left tips (x 923-960, y 478-565) overlap the card,
    // over its empty bottom-right corner — no text, button or border label
    // is covered. Drawn after the card so it stays bright against the
    // dimmed background; it is part of the live title screen too, not a
    // screenshot-only prop.
    drawTurkeyFront(ctx, 1010, 688, 100);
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
    outlinedText(ctx, title, W / 2, y0 + 64, 54, color);
    ctx.fillStyle = '#3a2a1a';
    ctx.font = '400 17px "Noto Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(reason, W / 2, y0 + 116);
    const s = game.endStats || {};
    ctx.font = '700 19px "Noto Sans", sans-serif';
    ctx.fillStyle = '#7d5228';
    ctx.fillText(
      `SCORE ${s.score || 0}   DIST ${s.distance || 0} m   TIME ${Math.floor((s.time || 0) / 60)}:${String(Math.floor((s.time || 0) % 60)).padStart(2, '0')}   LIVES ${s.hearts || 0}`,
      W / 2,
      y0 + 162,
    );
    ctx.font = '700 16px "Noto Sans", sans-serif';
    ctx.fillText(
      `Jumps ${s.jumps || 0} · Slides ${s.slides || 0} · Corn ${s.corn || 0} · Feathers ${s.feathers || 0}`,
      W / 2,
      y0 + 192,
    );
    ctx.fillText(
      `Knives dodged ${s.knivesDodged || 0} · Cows dodged ${s.cowsDodged || 0} · Cooks dodged ${s.cooksDodged || 0}`,
      W / 2,
      y0 + 218,
    );
    outlinedText(ctx, 'PRESS SPACE TO RUN AGAIN', W / 2, y0 + 268, 24, '#c0392b');
    ctx.fillStyle = '#7d5228';
    ctx.font = '400 14px "Noto Sans", sans-serif';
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
        t.xOff = side * (6 + ((i * 37) % 16));
        t.z = baseZ + 4 + ((i * 1.55) % 140);
      });
      scenery.barns.forEach((b, i) => {
        b.z = baseZ + 70 + i * 130;
      });
    };
    if (name === 'title') {
      game.screen = 'title';
      game.turkeyZ = 300;
      game.legPhase = 0.4;
      seedTrees(300);
      return;
    }
    if (name === 'escaped') {
      game.screen = 'escaped';
      game.endReason = 'You outran the farmer all the way to the back door.';
      game.endStats = { score: 1480, distance: 1500, time: 96, hearts: 2, jumps: 21, slides: 3, corn: 14, feathers: 2, knivesDodged: 5, cowsDodged: 2, cooksDodged: 3 };
      game.turkeyZ = 1500;
      game.distance = 1500;
      game.score = 1480;
      game.hearts = 2;
      seedTrees(1500);
      return;
    }
    // Run scenes: chase (cover) and cow. Obstacles sit CLOSE (12–34 m) so
    // they read big on the 1280x720 shot instead of dots on the horizon.
    // The cover is staged on the Orchard right bend (turkeyZ 560: the road
    // centre runs 0 -> 7.5 m across the view), the turkey mid-turn.
    game.screen = 'run';
    game.turkeyZ = 560;
    game.distance = 560;
    game.score = 1280;
    game.hearts = 3;
    game.farmer = name === 'cow' ? 55 : 70;
    game.stamina = name === 'cow' ? 82 : 64;
    game.sprinting = name === 'chase';
    game.legPhase = 0.9;
    game.time = 42;
    game.objects = [];
    seedTrees(560);
    if (name === 'cow') {
      // v4.6: the cow charges CLOSER (8 m, was 15 m) so it fills the frame,
      // the turkey leans left into the dodge, and the farmer's hands just
      // enter the frame (farmer 55) for chase tension. The golden feather
      // moves to the LEFT lane, below DUCK! — at the right it hid behind
      // the cow (drawn far-to-near, cow nearer).
      game.objects.push({ kind: 'cow', x: 1.2, z: 568, dir: -1, state: 'cross', t: 0.8, legPhase: 2.2, hit: false, dodged: false });
      // Laundry in the LEFT lane: its DUCK! label sits left of the cow.
      // NO oven in this shot: its HOT! label touched DUCK! no matter the
      // depth, because both labels converge on the horizon line. The cover
      // already shows the oven; this shot is the cow's.
      game.objects.push({ kind: 'laundry', x: LANES[0], z: 604, state: 'live', hit: false });
      game.objects.push({ kind: 'corn', x: LANES[0], z: 570, taken: false });
      game.objects.push({ kind: 'corn', x: LANES[0], z: 574, taken: false });
      game.objects.push({ kind: 'feather', x: LANES[0], z: 590, taken: false });
      game.lane = 0;
      game.laneX = LANES[0];
      game.steerVel = -4;
    } else {
      // chase (cover) v4.6 "money shot": the turkey MID-JUMP (jumpY 1.0) in
      // the right lane, clearing the glowing oven in the centre-left lane.
      // The turkey is big on screen (7.5 m from the camera), so a same-lane
      // oven hides behind its tail fan — the jump reads diagonally instead:
      // turkey right, oven left, cook warning far left, cow far centre-left.
      // Labels spread by projection (verified with the layout probe):
      // "!" x~401, HOT! x~537, MOO! x~607. NO laundry here — a fourth label
      // in the y 290-320 band collides with one of the other three (v4.3
      // lesson), and the cow shot already carries DUCK! + MOO! together.
      // v4.10: the cook is BIGGER (x=-4.8, z=564 — ~113 px tall, was ~70 px
      // at x=-5.3, z=571; probe /tmp/v410-layout.mjs) and a FALLING KNIFE
      // hangs in the air in the cook's sweep lane (x=-2.4, z=564, y=2.2,
      // state 'fall'): handle (423,312), blade top ~261, blade x 413-432 —
      // clear of the windmill (screen x~440-510) by 8 px, clear of HOT!
      // (534,310) and of the turkey fan (x 679-807). Cycle 1 had the knife
      // at y=3.0, z=566 — its blade (x 448-464) sat dead on the windmill
      // tower/blades; lowered + moved closer, it now reads as a blade
      // falling onto the road, not part of the windmill.
      game.jumpY = 1.0;
      game.objects.push({ kind: 'oven', x: -1.2, z: 568, state: 'live', hit: false, dodged: false });
      game.objects.push({ kind: 'cook', side: -1, x: -4.8, z: 564, state: 'warn', t: 0, hit: false, dodged: false });
      game.objects.push({ kind: 'knife', x: -2.4, z: 564, y: 2.2, state: 'fall', t: 0, hit: false, dodged: false });
      game.objects.push({ kind: 'cow', x: 1.2, z: 585, dir: -1, state: 'cross', t: 0.8, legPhase: 2.2, hit: false, dodged: false });
      game.objects.push({ kind: 'corn', x: 0.6, z: 566, taken: false });
      game.objects.push({ kind: 'corn', x: 0.6, z: 570, taken: false });
      game.objects.push({ kind: 'feather', x: LANES[0], z: 584, taken: false });
      game.lane = 2;
      game.laneX = LANES[2];
      game.steerVel = 0;
    }
  }

  // ------------------------------------------------------------ public API

  return {
    game,
    startRun,
    doJump,
    doSlide,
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
      setLaneX(x) {
        game.laneX = x;
      },
      roadCenter(z) {
        return roadCenterAt(z);
      },
      spawn(kind, lane, dz) {
        const z = game.turkeyZ + (dz || 60);
        if (kind === 'cow') spawnCow(z);
        else if (kind === 'knife') spawnKnife(z);
        else if (kind === 'cook') spawnCook(z, lane === 0 ? -1 : 1);
        else if (kind === 'sideoven') {
          const side = lane === 0 ? -1 : 1;
          game.objects.push({ kind: 'sideoven', side, x: side * 3.35, z, state: 'live', hit: false, dodged: false });
        } else if (kind === 'cart') {
          const side = lane === 0 ? -1 : 1;
          game.objects.push({ kind: 'cart', side, x: side * 3.3, z, state: 'live', hit: false, dodged: false });
        } else if (kind === 'bighay') {
          game.objects.push({ kind: 'bighay', x: 0, z, state: 'live', hit: false, dodged: false });
        } else game.objects.push({ kind, x: LANES[lane || 1], z, state: 'live', hit: false });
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
