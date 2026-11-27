// Every character and prop of Gobble Dash 3D, drawn with canvas paths:
// the turkey seen from behind, the farmer reaching in from the bottom edge,
// the charging cow, the oven, the falling carving knife, hay, fences, mud,
// laundry lines, corn and the golden feather.
import { project, groundShadow, faceQuad, drawBox, worldLine, billboardCircle, outlinedText } from './render3d.js';
import { clamp } from './rng.js';

// ---------------------------------------------------------------- turkey

// The turkey, seen from behind as it runs away from the camera.
// legPhase drives the running legs; jumpY lifts it off the ground;
// slide flattens it low. Drawn at world (x, z) with the given scale.
export function drawTurkey(ctx, cam, x, z, jumpY, legPhase, sliding, sprinting) {
  const base = project(cam, x, 0, z);
  if (!base) return;
  const s = base.s;
  const groundY = base.sy;
  const lift = jumpY * s;
  const cy = groundY - lift; // centre height of the body on screen
  groundShadow(ctx, cam, x, z, 0.55, 0.8, 0.3 - clamp(jumpY, 0, 1) * 0.18);

  const bodyRx = 0.42 * s;
  const bodyRy = (sliding ? 0.3 : 0.48) * s;
  const bodyCy = cy - bodyRy * (sliding ? 0.35 : 0.75);

  // Tail fan: spread feathers rising behind the body, toward the camera.
  const fanR = (sliding ? 0.45 : 0.85) * s;
  const fanCx = base.sx;
  const fanCy = bodyCy - bodyRy * 0.4;
  const feathers = 7;
  for (let i = 0; i < feathers; i++) {
    const t = (i / (feathers - 1)) * 2 - 1; // -1..1
    const ang = -Math.PI / 2 + t * 0.85;
    const fx = fanCx + Math.cos(ang) * fanR * 0.9;
    const fy = fanCy + Math.sin(ang) * fanR * 0.95;
    ctx.strokeStyle = i % 2 === 0 ? '#8a5a2b' : '#a06a33';
    ctx.lineWidth = Math.max(1.5, 0.09 * s);
    ctx.beginPath();
    ctx.moveTo(fanCx, fanCy + bodyRy * 0.3);
    ctx.quadraticCurveTo(fanCx + t * fanR * 0.45, fanCy - fanR * 0.4, fx, fy);
    ctx.stroke();
    // Feather tip.
    ctx.fillStyle = i % 2 === 0 ? '#6b4423' : '#7d5228';
    ctx.beginPath();
    ctx.ellipse(fx, fy, 0.09 * s, 0.16 * s, ang + Math.PI / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d8b25a';
    ctx.beginPath();
    ctx.ellipse(fx, fy, 0.04 * s, 0.08 * s, ang + Math.PI / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wings at the sides.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#7d5228';
    ctx.beginPath();
    ctx.ellipse(base.sx + side * bodyRx * 0.95, bodyCy + bodyRy * 0.1, 0.16 * s, 0.3 * s, side * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // Body.
  ctx.fillStyle = '#8a5a2b';
  ctx.beginPath();
  ctx.ellipse(base.sx, bodyCy, bodyRx, bodyRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a06a33';
  ctx.beginPath();
  ctx.ellipse(base.sx, bodyCy - bodyRy * 0.25, bodyRx * 0.7, bodyRy * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Head: the back of the head, facing away, with a red wattle peeking out.
  const headY = bodyCy - bodyRy - 0.16 * s;
  ctx.fillStyle = '#7d5228';
  ctx.beginPath();
  ctx.arc(base.sx, headY, 0.17 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.ellipse(base.sx + 0.12 * s, headY + 0.1 * s, 0.05 * s, 0.1 * s, 0.3, 0, Math.PI * 2);
  ctx.fill();

  // Legs: running cycle, tucked while jumping, stretched while sliding.
  ctx.strokeStyle = '#e8913a';
  ctx.lineWidth = Math.max(2, 0.07 * s);
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    const ph = legPhase + (side < 0 ? 0 : Math.PI);
    let footX = base.sx + side * 0.16 * s;
    let footY = groundY;
    if (sliding) {
      footX = base.sx + side * 0.16 * s + 0.25 * s;
      footY = groundY - 0.05 * s;
    } else if (jumpY > 0.05) {
      footX = base.sx + side * 0.16 * s;
      footY = cy - 0.1 * s;
    } else {
      footX += Math.sin(ph) * 0.28 * s;
      footY -= Math.max(0, Math.cos(ph)) * 0.22 * s;
      if (sprinting) footY -= Math.max(0, Math.cos(ph)) * 0.08 * s;
    }
    const hipX = base.sx + side * 0.14 * s;
    const hipY = bodyCy + bodyRy * 0.75;
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(footX, footY);
    ctx.stroke();
    // Foot.
    ctx.fillStyle = '#e8913a';
    ctx.beginPath();
    ctx.ellipse(footX, footY, 0.09 * s, 0.045 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------- farmer

// The farmer chases from behind the camera: as his proximity grows, his straw
// hat and reaching hands rise in from the bottom edge of the screen.
export function drawFarmer(ctx, cam, proximity, time) {
  if (proximity < 45) return;
  const t = clamp((proximity - 45) / 55, 0, 1);
  const rise = t * cam.h * 0.22;
  const wobble = Math.sin(time * 6) * 3 * t;
  ctx.save();
  ctx.globalAlpha = 0.35 + 0.65 * t;
  // Hat brim rising from the bottom centre.
  const hatY = cam.h - 6 + wobble - rise * 0.4;
  ctx.fillStyle = '#d8b25a';
  ctx.beginPath();
  ctx.ellipse(cam.w / 2, hatY, cam.w * 0.16, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b8933f';
  ctx.beginPath();
  ctx.ellipse(cam.w / 2, hatY - 8, cam.w * 0.09, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  // Reaching hands from the bottom corners.
  ctx.fillStyle = '#e8b88a';
  for (const side of [-1, 1]) {
    const hx = cam.w / 2 + side * cam.w * 0.30;
    const hy = cam.h + 10 - rise;
    ctx.beginPath();
    ctx.ellipse(hx, hy, 26, 34, side * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e8b88a';
    ctx.lineWidth = 9;
    for (let f = 0; f < 3; f++) {
      ctx.beginPath();
      ctx.moveTo(hx - 14 + f * 14, hy - 30);
      ctx.lineTo(hx - 16 + f * 16, hy - 52);
      ctx.stroke();
    }
  }
  ctx.restore();
  if (proximity >= 85 && Math.floor(time * 4) % 2 === 0) {
    outlinedText(ctx, 'TOO CLOSE!', cam.w / 2, cam.h * 0.62, 34, '#ff3b30');
  }
}

// ---------------------------------------------------------------- cow

// A cow crossing the road sideways. x is its current lateral position;
// dir is +1 (left to right) or -1. Drawn side-on.
export function drawCow(ctx, cam, x, z, dir, legPhase) {
  const base = project(cam, x, 0, z);
  if (!base) return;
  const s = base.s;
  groundShadow(ctx, cam, x, z, 1.1, 0.7, 0.32);
  const bodyY = base.sy - 1.15 * s;
  // Legs.
  ctx.strokeStyle = '#f5f0e6';
  ctx.lineWidth = Math.max(2, 0.14 * s);
  for (let i = 0; i < 4; i++) {
    const lx = base.sx + (i - 1.5) * 0.42 * s;
    const swing = Math.sin(legPhase + i * 1.6) * 0.2 * s;
    ctx.beginPath();
    ctx.moveTo(lx, bodyY + 0.35 * s);
    ctx.lineTo(lx + swing, base.sy);
    ctx.stroke();
  }
  // Body.
  ctx.fillStyle = '#f5f0e6';
  ctx.beginPath();
  ctx.ellipse(base.sx, bodyY, 1.05 * s, 0.62 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Black spots.
  ctx.fillStyle = '#2b2b2b';
  ctx.beginPath();
  ctx.ellipse(base.sx - 0.45 * s, bodyY - 0.15 * s, 0.3 * s, 0.22 * s, 0.4, 0, Math.PI * 2);
  ctx.ellipse(base.sx + 0.5 * s, bodyY + 0.1 * s, 0.26 * s, 0.2 * s, -0.3, 0, Math.PI * 2);
  ctx.fill();
  // Head, facing the walking direction.
  const hx = base.sx + dir * 1.15 * s;
  ctx.fillStyle = '#f5f0e6';
  ctx.beginPath();
  ctx.ellipse(hx, bodyY - 0.25 * s, 0.34 * s, 0.3 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Horns.
  ctx.strokeStyle = '#d8c9a3';
  ctx.lineWidth = Math.max(1.5, 0.05 * s);
  ctx.beginPath();
  ctx.moveTo(hx - 0.12 * s, bodyY - 0.5 * s);
  ctx.lineTo(hx - 0.2 * s, bodyY - 0.68 * s);
  ctx.moveTo(hx + 0.12 * s, bodyY - 0.5 * s);
  ctx.lineTo(hx + 0.2 * s, bodyY - 0.68 * s);
  ctx.stroke();
  // Muzzle.
  ctx.fillStyle = '#e8a0a0';
  ctx.beginPath();
  ctx.ellipse(hx + dir * 0.2 * s, bodyY - 0.12 * s, 0.16 * s, 0.12 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Udder.
  ctx.fillStyle = '#e8b8c8';
  ctx.beginPath();
  ctx.ellipse(base.sx + 0.2 * s, bodyY + 0.55 * s, 0.24 * s, 0.14 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Tail.
  ctx.strokeStyle = '#f5f0e6';
  ctx.lineWidth = Math.max(1.5, 0.06 * s);
  ctx.beginPath();
  ctx.moveTo(base.sx - dir * 1.05 * s, bodyY - 0.1 * s);
  ctx.quadraticCurveTo(base.sx - dir * 1.3 * s, bodyY + 0.4 * s, base.sx - dir * 1.15 * s, bodyY + 0.7 * s);
  ctx.stroke();
}

// ---------------------------------------------------------------- obstacles

// A hot oven: black box, glowing orange door, chimney, flickering fire.
export function drawOven(ctx, cam, x, z, time) {
  drawBox(ctx, cam, x, z, 1.7, 1.15, 1.1, { top: '#3a3a3a', side: '#232323', front: '#2e2e2e' });
  const flick = 0.75 + Math.sin(time * 9 + x) * 0.25;
  faceQuad(ctx, cam, x - 0.5, x + 0.5, 0.15, 0.85, z - 0.56, `rgba(255,${Math.floor(120 * flick)},20,0.95)`);
  // Chimney.
  const p = project(cam, x + 0.55, 1.15, z);
  if (p) {
    ctx.fillStyle = '#1c1c1c';
    ctx.fillRect(p.sx - 0.12 * p.s, p.sy - 0.45 * p.s, 0.24 * p.s, 0.45 * p.s);
  }
  // "HOT!" label.
  const top = project(cam, x, 1.55, z);
  if (top) outlinedText(ctx, 'HOT!', top.sx, top.sy, Math.max(12, 0.32 * top.s), '#ff6b35');
}

// A carving knife: falling blade with a handle, or stuck upright in the dirt.
export function drawKnife(ctx, cam, x, z, y, stuck) {
  const p = project(cam, x, y, z);
  if (!p) return;
  const s = p.s;
  const bladeLen = 0.85 * s;
  const bladeW = 0.16 * s;
  ctx.save();
  ctx.translate(p.sx, p.sy);
  ctx.rotate(stuck ? 0.12 : -0.15);
  // Blade.
  ctx.fillStyle = '#d7dde3';
  ctx.beginPath();
  ctx.moveTo(0, -bladeLen);
  ctx.lineTo(bladeW, -bladeLen * 0.25);
  ctx.lineTo(bladeW * 0.7, 0);
  ctx.lineTo(-bladeW * 0.7, 0);
  ctx.lineTo(-bladeW, -bladeLen * 0.25);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#9aa4ad';
  ctx.lineWidth = Math.max(1, 0.02 * s);
  ctx.stroke();
  // Handle.
  ctx.fillStyle = '#6b4423';
  ctx.fillRect(-bladeW * 0.8, 0, bladeW * 1.6, 0.4 * s);
  ctx.restore();
  if (stuck) groundShadow(ctx, cam, x, z, 0.3, 0.25, 0.3);
}

// A haystack mound.
export function drawHay(ctx, cam, x, z) {
  const base = project(cam, x, 0, z);
  if (!base) return;
  const s = base.s;
  ctx.fillStyle = '#d8a93c';
  ctx.beginPath();
  ctx.moveTo(base.sx - 1.05 * s, base.sy);
  ctx.quadraticCurveTo(base.sx - 0.9 * s, base.sy - 1.25 * s, base.sx, base.sy - 1.35 * s);
  ctx.quadraticCurveTo(base.sx + 0.9 * s, base.sy - 1.25 * s, base.sx + 1.05 * s, base.sy);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#b8933f';
  ctx.lineWidth = Math.max(1, 0.04 * s);
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(base.sx + i * 0.35 * s, base.sy - 0.25 * s);
    ctx.quadraticCurveTo(base.sx + i * 0.3 * s, base.sy - 0.8 * s, base.sx + i * 0.15 * s, base.sy - 1.15 * s);
    ctx.stroke();
  }
}

// A fence barrier across one lane: two posts and three planks.
export function drawFenceBarrier(ctx, cam, laneX, z) {
  const w = 2.3;
  for (const y of [0.35, 0.7, 1.05]) {
    faceQuad(ctx, cam, laneX - w / 2, laneX + w / 2, y - 0.07, y + 0.07, z, '#8a5f38');
  }
  for (const side of [-1, 1]) {
    const p = project(cam, laneX + side * w / 2, 0, z);
    if (!p) continue;
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(p.sx - 0.06 * p.s, p.sy - 1.15 * p.s, 0.12 * p.s, 1.15 * p.s);
  }
}

// A mud patch that slows the turkey.
export function drawMud(ctx, cam, laneX, z) {
  const p = project(cam, laneX, 0, z);
  if (!p) return;
  ctx.fillStyle = 'rgba(74,52,28,0.9)';
  ctx.beginPath();
  ctx.ellipse(p.sx, p.sy, 1.15 * p.s, 0.42 * p.s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(96,68,36,0.9)';
  ctx.beginPath();
  ctx.ellipse(p.sx - 0.3 * p.s, p.sy - 0.05 * p.s, 0.5 * p.s, 0.2 * p.s, 0, 0, Math.PI * 2);
  ctx.fill();
  outlinedText(ctx, 'MUD — SLOW!', p.sx, p.sy - 0.75 * p.s, Math.max(11, 0.26 * p.s), '#fff');
}

// A laundry line across one lane: poles, a line, hanging cloths. Slide under it.
export function drawLaundry(ctx, cam, laneX, z, time) {
  const w = 2.4;
  for (const side of [-1, 1]) {
    worldLine(ctx, cam, laneX + side * w / 2, 0, z, laneX + side * w / 2, 1.5, z, 0.07, '#7a5230');
  }
  worldLine(ctx, cam, laneX - w / 2, 1.45, z, laneX + w / 2, 1.45, z, 0.03, '#3a2a1a');
  // Cloths, swaying gently.
  const cloths = [
    { dx: -0.75, w: 0.5, h: 0.75, c: '#f5f0e6' },
    { dx: -0.1, w: 0.45, h: 0.6, c: '#d23b2e' },
    { dx: 0.55, w: 0.5, h: 0.7, c: '#3f8fd2' },
  ];
  for (const cl of cloths) {
    const sway = Math.sin(time * 2 + cl.dx * 5) * 0.05;
    faceQuad(ctx, cam, laneX + cl.dx - cl.w / 2 + sway, laneX + cl.dx + cl.w / 2 + sway, 1.45 - cl.h, 1.45, z, cl.c);
  }
  const top = project(cam, laneX, 1.85, z);
  if (top) outlinedText(ctx, 'DUCK!', top.sx, top.sy, Math.max(12, 0.3 * top.s), '#ffd23b');
}

// ---------------------------------------------------------------- collectibles

// A corn cob on a stalk: +points and a short speed boost.
export function drawCorn(ctx, cam, x, z, time) {
  const bob = Math.sin(time * 3 + z) * 0.08;
  const p = project(cam, x, 0.75 + bob, z);
  if (!p) return;
  const s = p.s;
  ctx.fillStyle = '#2e7d32';
  ctx.fillRect(p.sx - 0.03 * s, p.sy, 0.06 * s, 0.7 * s);
  ctx.fillStyle = '#ffd23b';
  ctx.beginPath();
  ctx.ellipse(p.sx, p.sy - 0.15 * s, 0.22 * s, 0.42 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e8a91c';
  for (let r = -1; r <= 1; r++) {
    for (let c = -1; c <= 1; c++) {
      ctx.beginPath();
      ctx.arc(p.sx + c * 0.08 * s, p.sy - 0.15 * s + r * 0.18 * s, Math.max(1, 0.035 * s), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  billboardCircle(ctx, cam, x, 0.75 + bob, z, 0.5, 'rgba(255,210,59,0.18)');
}

// A golden feather: the big bonus.
export function drawFeather(ctx, cam, x, z, time) {
  const bob = Math.sin(time * 2.5 + z) * 0.12;
  const p = project(cam, x, 0.9 + bob, z);
  if (!p) return;
  const s = p.s;
  ctx.save();
  ctx.translate(p.sx, p.sy);
  ctx.rotate(Math.sin(time * 2 + z) * 0.3);
  ctx.fillStyle = '#ffb703';
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.16 * s, 0.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath();
  ctx.ellipse(0, -0.1 * s, 0.07 * s, 0.32 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b8933f';
  ctx.lineWidth = Math.max(1, 0.03 * s);
  ctx.beginPath();
  ctx.moveTo(0, -0.5 * s);
  ctx.lineTo(0, 0.55 * s);
  ctx.stroke();
  ctx.restore();
}

// A telegraph marker: a red "!" and a shadow ring where a knife is about to fall.
export function drawKnifeTelegraph(ctx, cam, x, z, time) {
  groundShadow(ctx, cam, x, z, 0.5, 0.35, 0.35 + Math.sin(time * 10) * 0.1);
  const p = project(cam, x, 1.6, z);
  if (!p) return;
  const s = Math.max(14, 0.5 * p.s);
  if (Math.floor(time * 5) % 2 === 0) {
    outlinedText(ctx, '!', p.sx, p.sy, s, '#ff3b30');
  }
}

// A cow telegraph: a warning sign at the road edge where the cow will enter.
export function drawCowTelegraph(ctx, cam, x, z, time) {
  const p = project(cam, x, 1.9, z);
  if (!p) return;
  if (Math.floor(time * 5) % 2 === 0) {
    outlinedText(ctx, 'MOO!', p.sx, p.sy, Math.max(13, 0.45 * p.s), '#ff3b30');
  }
}
