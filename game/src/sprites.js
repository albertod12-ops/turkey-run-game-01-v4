// Every character and prop of Gobble Dash 3D, drawn with canvas paths:
// the turkey seen from behind, the farmer reaching in from the bottom edge,
// the charging cow, the oven, the falling carving knife, hay, fences, mud,
// laundry lines, corn and the golden feather.
import { project, groundShadow, groundShadowSun, radialGlow, faceQuad, drawBox, worldLine, billboardCircle, outlinedText } from './render3d.js';
import { clamp } from './rng.js';

// Sun offset for shadows: { dx, dz } in metres, taken from the stage.
// Every sprite takes it as the last argument (default = a soft morning sun).

// ---------------------------------------------------------------- turkey

// The turkey, seen from behind as it runs away from the camera.
// legPhase drives the running legs; jumpY lifts it off the ground;
// slide flattens it low. Drawn at world (x, z) with the given scale.
// lean tilts the whole bird into a turn (radians).
export function drawTurkey(ctx, cam, x, z, jumpY, legPhase, sliding, sprinting, lean = 0, shade = { dx: -0.5, dz: -0.3 }) {
  const base = project(cam, x, 0, z);
  if (!base) return;
  const s = base.s;
  const groundY = base.sy;
  const lift = jumpY * s;
  const cy = groundY - lift; // centre height of the body on screen
  // The shadow stretches along the sun's direction and shrinks + fades as
  // the turkey jumps, so it stays glued to the ground under the bird.
  const jumpShrink = 1 - clamp(jumpY, 0, 1.45) * 0.22;
  groundShadowSun(ctx, cam, x, z, 0.55 * jumpShrink, 0.8 * jumpShrink, 0.3 - clamp(jumpY, 0, 1) * 0.18, shade);

  // Lean into a turn around the ground point.
  ctx.save();
  ctx.translate(base.sx, groundY);
  ctx.rotate(lean);
  ctx.translate(-base.sx, -groundY);

  const bodyRx = 0.42 * s;
  const bodyRy = (sliding ? 0.3 : 0.48) * s;
  const bodyCy = cy - bodyRy * (sliding ? 0.35 : 0.75);

  // Tail fan: a dark backing fills the gaps between the feathers, then the
  // feathers spread upward behind the body, toward the camera.
  const fanR = (sliding ? 0.45 : 0.85) * s;
  const fanCx = base.sx;
  const fanCy = bodyCy - bodyRy * 0.4;
  const fanGrad = ctx.createLinearGradient(fanCx - fanR, 0, fanCx + fanR, 0);
  fanGrad.addColorStop(0, '#5e3d1e');
  fanGrad.addColorStop(1, '#7d5228');
  ctx.fillStyle = fanGrad;
  ctx.beginPath();
  ctx.ellipse(fanCx, fanCy - fanR * 0.15, fanR * 0.82, fanR * 0.62, 0, Math.PI, 0);
  ctx.fill();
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

  // Wings at the sides, graded top-to-bottom, with feather lines and a shaded edge.
  for (const side of [-1, 1]) {
    const wingGrad = ctx.createLinearGradient(0, bodyCy - bodyRy * 0.2, 0, bodyCy + bodyRy * 0.4);
    wingGrad.addColorStop(0, '#8a5a2b');
    wingGrad.addColorStop(1, '#5e3d1e');
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.ellipse(base.sx + side * bodyRx * 0.95, bodyCy + bodyRy * 0.1, 0.16 * s, 0.3 * s, side * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5e3d1e';
    ctx.lineWidth = Math.max(1, 0.03 * s);
    for (let f = 0; f < 3; f++) {
      ctx.beginPath();
      ctx.moveTo(base.sx + side * (bodyRx * 0.85 + f * 0.05 * s), bodyCy - bodyRy * 0.1 + f * 0.14 * s);
      ctx.lineTo(base.sx + side * (bodyRx * 1.05 + f * 0.05 * s), bodyCy + bodyRy * 0.05 + f * 0.14 * s);
      ctx.stroke();
    }
  }

  // Body: dark belly shadow underneath, warm mid tone, sunlit back.
  ctx.fillStyle = '#6b4423';
  ctx.beginPath();
  ctx.ellipse(base.sx, bodyCy + bodyRy * 0.55, bodyRx * 0.75, bodyRy * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body gradient: sunlit top fading to dark belly, so the bird reads as
  // a rounded volume instead of a flat brown blob.
  const bodyGrad = ctx.createLinearGradient(0, bodyCy - bodyRy, 0, bodyCy + bodyRy);
  bodyGrad.addColorStop(0, '#b57e42');
  bodyGrad.addColorStop(0.5, '#8a5a2b');
  bodyGrad.addColorStop(1, '#5e3d1e');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(base.sx, bodyCy, bodyRx, bodyRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a06a33';
  ctx.beginPath();
  ctx.ellipse(base.sx, bodyCy - bodyRy * 0.25, bodyRx * 0.7, bodyRy * 0.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c08a4a';
  ctx.beginPath();
  ctx.ellipse(base.sx - bodyRx * 0.15, bodyCy - bodyRy * 0.55, bodyRx * 0.5, bodyRy * 0.28, -0.15, 0, Math.PI * 2);
  ctx.fill();
  // Sun-side rim light: a warm sliver on the flank facing the sun (sun on
  // the right when the shadow falls left), so the bird reads as lit, not
  // flat brown.
  const rimSide = shade.dx < 0 ? 1 : -1;
  ctx.fillStyle = 'rgba(255,214,140,0.5)';
  ctx.beginPath();
  ctx.ellipse(base.sx + rimSide * bodyRx * 0.62, bodyCy - bodyRy * 0.05, 0.11 * s, bodyRy * 0.55, rimSide * 0.25, 0, Math.PI * 2);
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
      footX += Math.sin(ph) * 0.2 * s;
      footY -= Math.max(0, Math.cos(ph)) * 0.18 * s;
      if (sprinting) footY -= Math.max(0, Math.cos(ph)) * 0.06 * s;
    }
    const hipX = base.sx + side * 0.14 * s;
    const hipY = bodyCy + bodyRy * 0.75;
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(footX, footY);
    ctx.stroke();
    // Foot: small and round, so the stride never reads as a chevron.
    ctx.fillStyle = '#e8913a';
    ctx.beginPath();
    ctx.ellipse(footX, footY, 0.07 * s, 0.06 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- turkey, front view

// The turkey FACING the camera, drawn in screen space (cx, feetY) at scale
// s — the title-screen mascot. From the front the tail fan spreads behind
// the body like a display, the head sits on top with eyes, beak, snood and
// wattle, and the plump chest faces the viewer. Pure paths, no time or
// randomness, so the title shot stays byte-identical between renders.
export function drawTurkeyFront(ctx, cx, feetY, s) {
  // Soft ground shadow under the feet.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(cx, feetY + 0.05 * s, 0.55 * s, 0.10 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tail fan: 7 feathers fanning upward behind the body. Dark backing
  // first, then each feather as a tapered stroke with a dark tip and a
  // gold eye-spot, so the fan reads even where it overlaps the body.
  const fanCx = cx;
  const fanCy = feetY - 1.15 * s;
  const fanR = 0.95 * s;
  const fanGradF = ctx.createLinearGradient(fanCx - fanR, 0, fanCx + fanR, 0);
  fanGradF.addColorStop(0, '#5e3d1e');
  fanGradF.addColorStop(1, '#7d5228');
  ctx.fillStyle = fanGradF;
  ctx.beginPath();
  ctx.moveTo(fanCx, fanCy);
  ctx.arc(fanCx, fanCy, fanR * 0.98, Math.PI * 1.08, Math.PI * 1.92);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 7; i++) {
    const t = (i / 6) * 2 - 1; // -1..1
    const ang = -Math.PI / 2 + t * 1.15;
    const tx = fanCx + Math.cos(ang) * fanR;
    const ty = fanCy + Math.sin(ang) * fanR;
    ctx.strokeStyle = i % 2 === 0 ? '#8a5a2b' : '#a06a33';
    ctx.lineWidth = Math.max(2, 0.13 * s);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fanCx, fanCy + 0.15 * s);
    ctx.quadraticCurveTo(fanCx + t * fanR * 0.35, fanCy - fanR * 0.45, tx, ty);
    ctx.stroke();
    ctx.fillStyle = i % 2 === 0 ? '#6b4423' : '#7d5228';
    ctx.beginPath();
    ctx.ellipse(tx, ty, 0.10 * s, 0.17 * s, ang + Math.PI / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d8b25a';
    ctx.beginPath();
    ctx.ellipse(tx, ty, 0.045 * s, 0.09 * s, ang + Math.PI / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Legs: orange, planted under the body.
  ctx.strokeStyle = '#e8913a';
  ctx.lineWidth = Math.max(2, 0.06 * s);
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * 0.16 * s, feetY - 0.12 * s);
    ctx.lineTo(cx + side * 0.18 * s, feetY - 0.02 * s);
    ctx.stroke();
    ctx.fillStyle = '#e8913a';
    ctx.beginPath();
    ctx.ellipse(cx + side * 0.18 * s, feetY, 0.08 * s, 0.05 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Body: plump chest facing the viewer — dark belly, warm mid, sunlit top.
  const bodyCx = cx;
  const bodyCy = feetY - 0.62 * s;
  const bodyRx = 0.52 * s;
  const bodyRy = 0.60 * s;
  ctx.fillStyle = '#6b4423';
  ctx.beginPath();
  ctx.ellipse(bodyCx, bodyCy + bodyRy * 0.5, bodyRx * 0.78, bodyRy * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  const chestGrad = ctx.createLinearGradient(0, bodyCy - bodyRy, 0, bodyCy + bodyRy);
  chestGrad.addColorStop(0, '#b57e42');
  chestGrad.addColorStop(0.5, '#8a5a2b');
  chestGrad.addColorStop(1, '#5e3d1e');
  ctx.fillStyle = chestGrad;
  ctx.beginPath();
  ctx.ellipse(bodyCx, bodyCy, bodyRx, bodyRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a06a33';
  ctx.beginPath();
  ctx.ellipse(bodyCx, bodyCy - bodyRy * 0.2, bodyRx * 0.72, bodyRy * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c08a4a';
  ctx.beginPath();
  ctx.ellipse(bodyCx, bodyCy - bodyRy * 0.35, bodyRx * 0.5, bodyRy * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Sun-side rim light on the right flank.
  ctx.fillStyle = 'rgba(255,214,140,0.5)';
  ctx.beginPath();
  ctx.ellipse(bodyCx + bodyRx * 0.62, bodyCy - bodyRy * 0.05, 0.10 * s, bodyRy * 0.55, 0.25, 0, Math.PI * 2);
  ctx.fill();

  // Wings at the sides, with feather lines.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#7d5228';
    ctx.beginPath();
    ctx.ellipse(bodyCx + side * bodyRx * 0.95, bodyCy + bodyRy * 0.08, 0.15 * s, 0.28 * s, side * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5e3d1e';
    ctx.lineWidth = Math.max(1, 0.025 * s);
    for (let f = 0; f < 3; f++) {
      ctx.beginPath();
      ctx.moveTo(bodyCx + side * (bodyRx * 0.82 + f * 0.04 * s), bodyCy - bodyRy * 0.08 + f * 0.13 * s);
      ctx.lineTo(bodyCx + side * (bodyRx * 1.02 + f * 0.04 * s), bodyCy + bodyRy * 0.05 + f * 0.13 * s);
      ctx.stroke();
    }
  }

  // Neck + head: the face that gives the game its character.
  const headCx = cx;
  const headCy = feetY - 1.38 * s;
  const headR = 0.26 * s;
  ctx.fillStyle = '#8a5a2b';
  ctx.beginPath();
  ctx.moveTo(headCx - 0.12 * s, bodyCy - bodyRy * 0.7);
  ctx.lineTo(headCx - 0.10 * s, headCy + headR * 0.6);
  ctx.lineTo(headCx + 0.10 * s, headCy + headR * 0.6);
  ctx.lineTo(headCx + 0.12 * s, bodyCy - bodyRy * 0.7);
  ctx.closePath();
  ctx.fill();
  // Head skin: reddish, like a real turkey's bare head.
  ctx.fillStyle = '#b5542e';
  ctx.beginPath();
  ctx.arc(headCx, headCy, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c96a3a';
  ctx.beginPath();
  ctx.arc(headCx - headR * 0.2, headCy - headR * 0.25, headR * 0.55, 0, Math.PI * 2);
  ctx.fill();
  // Eyes: white with black pupils + glint, looking at the camera.
  for (const side of [-1, 1]) {
    const ex = headCx + side * 0.11 * s;
    const ey = headCy - 0.05 * s;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex, ey, 0.065 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(ex, ey + 0.01 * s, 0.033 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex - 0.012 * s, ey - 0.012 * s, 0.012 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // Snood: small red bump on the forehead, drawn BEFORE the beak so only
  // its top peeks above the beak base — in cycle 1 it draped over the whole
  // beak and merged with the wattle into one red stripe down the face.
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.ellipse(headCx + 0.035 * s, headCy + 0.02 * s, 0.028 * s, 0.06 * s, 0.2, 0, Math.PI * 2);
  ctx.fill();
  // Beak: wide orange-yellow triangle, drawn over the snood's lower half
  // so the yellow reads at a glance; its tip stops just above the wattle.
  ctx.fillStyle = '#f2a93b';
  ctx.beginPath();
  ctx.moveTo(headCx - 0.10 * s, headCy + 0.05 * s);
  ctx.lineTo(headCx + 0.10 * s, headCy + 0.05 * s);
  ctx.lineTo(headCx, headCy + 0.23 * s);
  ctx.closePath();
  ctx.fill();
  // Wattle: red teardrop under the beak, shifted left and down so it stays
  // a separate shape from the snood and the beak tip.
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.ellipse(headCx - 0.05 * s, headCy + 0.31 * s, 0.045 * s, 0.075 * s, -0.1, 0, Math.PI * 2);
  ctx.fill();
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
  ctx.globalAlpha = 0.7 + 0.3 * t;
  // Small and off to the right: in v4.2 the hat was a 0.12w brim dead centre
  // and it swallowed the road's centre line in the foreground. At 0.065w,
  // shifted right of centre and sunk a little lower, it still reads as a
  // straw hat (brim + dome + ribbon) without blocking the road.
  const hatY = cam.h - 26 + wobble - rise * 0.4;
  const hatCx = cam.w * 0.64;
  const hatR = cam.w * 0.065;
  ctx.fillStyle = '#d8b25a';
  ctx.beginPath();
  ctx.ellipse(hatCx, hatY, hatR, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#a8823a';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Crown dome (upper half-ellipse) with a sunlit highlight.
  ctx.fillStyle = '#c49a45';
  ctx.beginPath();
  ctx.ellipse(hatCx, hatY - 4, hatR * 0.55, 30, 0, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#e8c860';
  ctx.beginPath();
  ctx.ellipse(hatCx - hatR * 0.12, hatY - 8, hatR * 0.3, 20, 0, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  // Ribbon around the crown base.
  ctx.fillStyle = '#7d5228';
  ctx.fillRect(hatCx - hatR * 0.55, hatY - 8, hatR * 1.1, 7);
  // Reaching hands from the bottom corners: solid skin (never ghost-pale),
  // a palm with a darker outline, four separated fingers fanning
  // up-inward, a thumb on the inner side, and a shirt cuff at the wrist
  // so they read as arms reaching in, not blobs.
  const skin = '#e8b88a';
  const skinDark = '#c98f5f';
  for (const side of [-1, 1]) {
    const hx = cam.w / 2 + side * cam.w * 0.30;
    const hy = cam.h - 55 - rise;
    // Shirt sleeve: a tapered arm from the wrist down out of the frame,
    // so the hand reads as reaching in from below instead of floating.
    ctx.fillStyle = '#3a5a8a';
    ctx.beginPath();
    ctx.moveTo(hx - 26, hy + 38);
    ctx.lineTo(hx + 26, hy + 38);
    ctx.lineTo(hx + 44, cam.h);
    ctx.lineTo(hx - 44, cam.h);
    ctx.closePath();
    ctx.fill();
    // Cuff band across the top of the sleeve.
    ctx.fillStyle = '#2e4a73';
    ctx.fillRect(hx - 27, hy + 34, 54, 8);
    // Palm, solid, outlined for separation from the road.
    ctx.fillStyle = skin;
    ctx.strokeStyle = skinDark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(hx, hy, 34, 44, side * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Four fingers: separate capsules with gaps, middle two longer.
    ctx.strokeStyle = skin;
    ctx.lineCap = 'round';
    ctx.lineWidth = 12;
    for (let f = 0; f < 4; f++) {
      const fx0 = hx - 20 + f * 13;
      const fx1 = hx - 24 + f * 15 - side * 6;
      const fy0 = hy - 38;
      const fy1 = hy - 66 - (f === 1 || f === 2 ? 8 : 0);
      ctx.beginPath();
      ctx.moveTo(fx0, fy0);
      ctx.lineTo(fx1, fy1);
      ctx.stroke();
    }
    // Thin dark seams between the fingers.
    ctx.strokeStyle = skinDark;
    ctx.lineWidth = 1.5;
    for (let f = 1; f < 4; f++) {
      ctx.beginPath();
      ctx.moveTo(hx - 20 + f * 13, hy - 38);
      ctx.lineTo(hx - 24 + f * 15 - side * 6, hy - 52);
      ctx.stroke();
    }
    // Thumb on the inner side, angled toward the turkey.
    ctx.strokeStyle = skin;
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(hx - side * 26, hy - 6);
    ctx.lineTo(hx - side * 44, hy - 30);
    ctx.stroke();
  }
  ctx.restore();
  if (proximity >= 85 && Math.floor(time * 4) % 2 === 0) {
    outlinedText(ctx, 'TOO CLOSE!', cam.w / 2, cam.h * 0.62, 34, '#ff3b30');
  }
}

// ---------------------------------------------------------------- cow

// A cow crossing the road sideways. x is its current lateral position;
// dir is +1 (left to right) or -1. Drawn side-on.
export function drawCow(ctx, cam, x, z, dir, legPhase, shade = { dx: -0.5, dz: -0.3 }) {
  const base = project(cam, x, 0, z);
  if (!base) return;
  const s = base.s;
  groundShadowSun(ctx, cam, x, z, 1.1, 0.7, 0.32, shade);
  // Dust kicked up by the charging hooves.
  for (let i = 0; i < 3; i++) {
    const cyc = (legPhase * 0.6 + i * 0.9) % 2.5;
    billboardCircle(ctx, cam, x - dir * (0.9 + cyc * 0.5), 0.25 + cyc * 0.25, z - 0.4 - cyc * 0.3, 0.22 + cyc * 0.16, `rgba(205,175,125,${0.3 * (1 - cyc / 2.5)})`);
  }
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
  // Body: vertical gradient (bright top to warm-grey belly) so the white
  // body reads as a rounded volume, not one flat blob.
  const cowGrad = ctx.createLinearGradient(0, bodyY - 0.62 * s, 0, bodyY + 0.62 * s);
  cowGrad.addColorStop(0, '#ffffff');
  cowGrad.addColorStop(0.6, '#f5f0e6');
  cowGrad.addColorStop(1, '#e2d9c6');
  ctx.fillStyle = cowGrad;
  ctx.beginPath();
  ctx.ellipse(base.sx, bodyY, 1.05 * s, 0.62 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Belly shade underneath, then a warm rim light along the top on the
  // sun side, so the white body is not one flat blob.
  ctx.fillStyle = 'rgba(120,110,95,0.28)';
  ctx.beginPath();
  ctx.ellipse(base.sx, bodyY + 0.42 * s, 0.85 * s, 0.22 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  const cowRim = shade.dx < 0 ? 1 : -1;
  ctx.fillStyle = 'rgba(255,224,160,0.5)';
  ctx.beginPath();
  ctx.ellipse(base.sx + cowRim * 0.55 * s, bodyY - 0.42 * s, 0.55 * s, 0.16 * s, cowRim * 0.3, 0, Math.PI * 2);
  ctx.fill();
  // Black spots.
  ctx.fillStyle = '#2b2b2b';
  ctx.beginPath();
  ctx.ellipse(base.sx - 0.45 * s, bodyY - 0.15 * s, 0.3 * s, 0.22 * s, 0.4, 0, Math.PI * 2);
  ctx.ellipse(base.sx + 0.5 * s, bodyY + 0.1 * s, 0.26 * s, 0.2 * s, -0.3, 0, Math.PI * 2);
  ctx.fill();
  // Head, facing the walking direction.
  const hx = base.sx + dir * 1.15 * s;
  const headGrad = ctx.createLinearGradient(0, bodyY - 0.55 * s, 0, bodyY + 0.05 * s);
  headGrad.addColorStop(0, '#ffffff');
  headGrad.addColorStop(1, '#e9dfd0');
  ctx.fillStyle = headGrad;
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
  // "MOO!" above the charging cow: the cow is nearer than any laundry line
  // behind it, so its label sits higher on screen and clear of the DUCK!
  // label (which is why the cow shot can carry both). Steady, not blinking:
  // the staged cow shot freezes one frame and must always show it.
  const moo = project(cam, x, 2.5, z);
  if (moo) outlinedText(ctx, 'MOO!', moo.sx, moo.sy, Math.max(13, 0.45 * moo.s), '#ff3b30');
}

// ---------------------------------------------------------------- obstacles

// A cook waiting at the roadside with a carving knife. side is -1 (left) or
// +1 (right); he stands outside the fence and faces the road. States:
// 'warn' (knife raised, "!" blinking), 'strike' (arm sweeps the knife over
// the adjacent lane), 'done' (knife lowered, harmless).
export function drawCook(ctx, cam, x, z, state, t, side, time, shade = { dx: -0.5, dz: -0.3 }) {
  const base = project(cam, x, 0, z);
  if (!base) return;
  const s = base.s;
  groundShadowSun(ctx, cam, x, z, 0.55, 0.45, 0.3, shade);
  const dir = -side; // toward the road centre on screen
  const sx = base.sx;
  const sy = base.sy;
  // Legs (dark trousers).
  ctx.strokeStyle = '#2e2a26';
  ctx.lineWidth = Math.max(2, 0.13 * s);
  ctx.lineCap = 'round';
  for (const off of [-0.12, 0.12]) {
    ctx.beginPath();
    ctx.moveTo(sx + off * s, sy - 0.8 * s);
    ctx.lineTo(sx + off * s, sy - 0.05 * s);
    ctx.stroke();
  }
  // Body: dark shirt + white apron, both graded so the cook is not flat.
  const shirtGrad = ctx.createLinearGradient(0, sy - 1.37 * s, 0, sy - 0.73 * s);
  shirtGrad.addColorStop(0, '#4b5261');
  shirtGrad.addColorStop(1, '#2b2f38');
  ctx.fillStyle = shirtGrad;
  ctx.beginPath();
  ctx.ellipse(sx, sy - 1.05 * s, 0.3 * s, 0.32 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  const apronGrad = ctx.createLinearGradient(0, sy - 1.28 * s, 0, sy - 0.76 * s);
  apronGrad.addColorStop(0, '#ffffff');
  apronGrad.addColorStop(1, '#dcd4c2');
  ctx.fillStyle = apronGrad;
  ctx.beginPath();
  ctx.ellipse(sx + dir * 0.08 * s, sy - 1.02 * s, 0.2 * s, 0.26 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Head + white chef hat.
  ctx.fillStyle = '#e8b88a';
  ctx.beginPath();
  ctx.arc(sx, sy - 1.5 * s, 0.19 * s, 0, Math.PI * 2);
  ctx.fill();
  // Soft shade on the side away from the sun, so the face is not a flat disc.
  const faceShade = shade.dx < 0 ? -1 : 1;
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath();
  ctx.ellipse(sx + faceShade * 0.08 * s, sy - 1.48 * s, 0.1 * s, 0.16 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(sx - 0.1 * s, sy - 1.66 * s, 0.11 * s, 0, Math.PI * 2);
  ctx.arc(sx + 0.02 * s, sy - 1.72 * s, 0.13 * s, 0, Math.PI * 2);
  ctx.arc(sx + 0.13 * s, sy - 1.64 * s, 0.1 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(sx - 0.19 * s, sy - 1.66 * s, 0.38 * s, 0.1 * s);
  // Arm + carving knife, posed by state.
  const shX = sx + dir * 0.18 * s;
  const shY = sy - 1.22 * s;
  let handX;
  let handY;
  let bladeAng;
  if (state === 'warn') {
    handX = sx + dir * 0.05 * s;
    handY = sy - 1.95 * s;
    bladeAng = -Math.PI / 2; // blade up
  } else if (state === 'strike') {
    handX = sx + dir * 0.72 * s;
    handY = sy - 1.15 * s;
    bladeAng = dir > 0 ? 0 : Math.PI; // blade flat toward the road
  } else {
    handX = sx + dir * 0.28 * s;
    handY = sy - 0.72 * s;
    bladeAng = Math.PI / 2; // blade down
  }
  ctx.strokeStyle = '#3a3f4a';
  ctx.lineWidth = Math.max(2, 0.11 * s);
  ctx.beginPath();
  ctx.moveTo(shX, shY);
  ctx.lineTo(handX, handY);
  ctx.stroke();
  // Knife: handle + blade from the hand.
  const bLen = 0.62 * s;
  const bW = 0.07 * s;
  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(bladeAng);
  ctx.fillStyle = '#6b4423';
  ctx.fillRect(-bW, -0.05 * s, bW * 2, 0.22 * s);
  ctx.fillStyle = '#d7dde3';
  ctx.beginPath();
  ctx.moveTo(0, -0.05 * s);
  ctx.lineTo(bLen, -bW);
  ctx.lineTo(bLen * 1.05, 0.02 * s);
  ctx.lineTo(bLen, bW);
  ctx.lineTo(0, 0.17 * s);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  if (state === 'warn') {
    // Glint on the raised blade.
    const gx = handX;
    const gy = handY - 0.55 * s;
    ctx.strokeStyle = '#fff8b0';
    ctx.lineWidth = Math.max(1.5, 0.04 * s);
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + dx * 0.22 * s, gy + dy * 0.22 * s);
      ctx.stroke();
    }
    if (Math.floor(time * 5) % 2 === 0) {
      outlinedText(ctx, '!', sx, sy - 2.15 * s, Math.max(16, 0.5 * s), '#ff3b30');
    }
  }
}

// A wooden farm cart parked at the road edge: two spoked wheels, a bed
// piled with hay, handles pointing away from the road.
export function drawCart(ctx, cam, x, z, side, shade = { dx: -0.5, dz: -0.3 }) {
  const base = project(cam, x, 0, z);
  if (!base) return;
  const s = base.s;
  groundShadowSun(ctx, cam, x, z, 1.2, 0.6, 0.3, shade);
  const sx = base.sx;
  const sy = base.sy;
  // Handles pointing away from the road.
  ctx.strokeStyle = '#7a5230';
  ctx.lineWidth = Math.max(2, 0.07 * s);
  for (const dy of [-0.15, 0.15]) {
    ctx.beginPath();
    ctx.moveTo(sx - side * 1.0 * s, sy - (0.75 + dy) * s);
    ctx.lineTo(sx - side * 1.75 * s, sy - (0.35 + dy) * s);
    ctx.stroke();
  }
  // Bed.
  ctx.fillStyle = '#8a5f38';
  ctx.fillRect(sx - 1.05 * s, sy - 1.05 * s, 2.1 * s, 0.28 * s);
  ctx.fillStyle = '#6b4423';
  ctx.fillRect(sx - 1.05 * s, sy - 1.12 * s, 2.1 * s, 0.08 * s);
  // Hay piled on the bed.
  ctx.fillStyle = '#d8a93c';
  ctx.beginPath();
  ctx.moveTo(sx - 0.85 * s, sy - 1.05 * s);
  ctx.quadraticCurveTo(sx - 0.5 * s, sy - 1.55 * s, sx, sy - 1.6 * s);
  ctx.quadraticCurveTo(sx + 0.5 * s, sy - 1.55 * s, sx + 0.85 * s, sy - 1.05 * s);
  ctx.closePath();
  ctx.fill();
  // Two spoked wheels.
  for (const wx of [-0.62, 0.62]) {
    const cx = sx + wx * s;
    const cy = sy - 0.42 * s;
    const r = 0.42 * s;
    ctx.strokeStyle = '#5e3d22';
    ctx.lineWidth = Math.max(2, 0.08 * s);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.moveTo(cx - r * 0.7, cy - r * 0.7);
    ctx.lineTo(cx + r * 0.7, cy + r * 0.7);
    ctx.moveTo(cx + r * 0.7, cy - r * 0.7);
    ctx.lineTo(cx - r * 0.7, cy + r * 0.7);
    ctx.stroke();
    ctx.fillStyle = '#8a5f38';
    ctx.beginPath();
    ctx.arc(cx, cy, 0.09 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

// A hot oven: black box, glowing orange door, chimney, flickering fire.
// scale grows the whole oven (side ovens use 1.3). The fire casts a warm
// glow on the door and a pool of orange light on the dirt in front.
export function drawOven(ctx, cam, x, z, time, scale = 1, shade = { dx: -0.5, dz: -0.3 }) {
  const sc = scale;
  groundShadowSun(ctx, cam, x, z, 1.0 * sc, 0.6 * sc, 0.3, shade);
  // Lambert faces: the top is brightest, the side facing the sun is lit.
  drawBox(ctx, cam, x, z, 1.7 * sc, 1.15 * sc, 1.1 * sc, { top: '#3a3a3a', side: '#232323', front: '#2e2e2e' }, shade);
  // Specular streak along the top front edge on the sun side: a glint of
  // metal catching the light.
  const specSide = shade.dx < 0 ? 1 : -1;
  const topEdge = project(cam, x + specSide * 0.45 * sc, 1.15 * sc, z - 0.56 * sc);
  const topEdge2 = project(cam, x + specSide * 0.85 * sc, 1.15 * sc, z - 0.56 * sc);
  if (topEdge && topEdge2) {
    ctx.strokeStyle = 'rgba(255,240,200,0.6)';
    ctx.lineWidth = Math.max(1.5, 0.05 * topEdge.s);
    ctx.beginPath();
    ctx.moveTo(topEdge.sx, topEdge.sy);
    ctx.lineTo(topEdge2.sx, topEdge2.sy);
    ctx.stroke();
  }
  const flick = 0.75 + Math.sin(time * 9 + x) * 0.25;
  faceQuad(ctx, cam, x - 0.5 * sc, x + 0.5 * sc, 0.15 * sc, 0.85 * sc, z - 0.56 * sc, `rgba(255,${Math.floor(120 * flick)},20,0.95)`);
  // Warm light pool on the dirt + halo around the door.
  const door = project(cam, x, 0.5 * sc, z - 0.56 * sc);
  if (door) {
    radialGlow(ctx, door.sx, door.sy, 1.5 * sc * door.s, '255,120,20', 0.3 * flick);
    ctx.fillStyle = `rgba(255,140,30,${0.16 * flick})`;
    ctx.beginPath();
    ctx.ellipse(door.sx, door.sy + 0.35 * sc * door.s, 0.9 * sc * door.s, 0.22 * sc * door.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Chimney.
  const p = project(cam, x + 0.55 * sc, 1.15 * sc, z);
  if (p) {
    ctx.fillStyle = '#1c1c1c';
    ctx.fillRect(p.sx - 0.12 * p.s, p.sy - 0.45 * p.s, 0.24 * p.s, 0.45 * p.s);
  }
  // "HOT!" label, high above the oven so it clears nearer obstacles.
  const top = project(cam, x, 2.1 * sc, z);
  if (top) outlinedText(ctx, 'HOT!', top.sx, top.sy, Math.max(13, 0.36 * top.s), '#ff6b35');
}

// A carving knife: falling blade with a handle, or stuck upright in the dirt.
export function drawKnife(ctx, cam, x, z, y, stuck, shade = { dx: -0.5, dz: -0.3 }) {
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
  // Glint running down the blade.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = Math.max(1, 0.03 * s);
  ctx.beginPath();
  ctx.moveTo(-bladeW * 0.3, -bladeLen * 0.85);
  ctx.lineTo(bladeW * 0.1, -bladeLen * 0.3);
  ctx.stroke();
  // Handle.
  ctx.fillStyle = '#6b4423';
  ctx.fillRect(-bladeW * 0.8, 0, bladeW * 1.6, 0.4 * s);
  ctx.restore();
  if (stuck) groundShadowSun(ctx, cam, x, z, 0.3, 0.25, 0.3, shade);
}

// A haystack mound. wScale widens it, hScale raises it; the big middle
// haystack is wide but low (1.7 wide, 1.0 high) so it can be jumped or
// steered around. Golden with sunlit highlights and a soft shadow.
export function drawHay(ctx, cam, x, z, wScale = 1, hScale = wScale, shade = { dx: -0.5, dz: -0.3 }) {
  const base = project(cam, x, 0, z);
  if (!base) return;
  const s = base.s;
  const wSc = wScale;
  const hSc = hScale;
  groundShadowSun(ctx, cam, x, z, 1.05 * wSc, 0.5 * wSc, 0.3, shade);
  ctx.fillStyle = '#d8a93c';
  ctx.beginPath();
  ctx.moveTo(base.sx - 1.05 * wSc * s, base.sy);
  ctx.quadraticCurveTo(base.sx - 0.9 * wSc * s, base.sy - 1.25 * hSc * s, base.sx, base.sy - 1.35 * hSc * s);
  ctx.quadraticCurveTo(base.sx + 0.9 * wSc * s, base.sy - 1.25 * hSc * s, base.sx + 1.05 * wSc * s, base.sy);
  ctx.closePath();
  ctx.fill();
  // Sunlit highlight on the upper left of the mound.
  ctx.strokeStyle = '#f2cd6b';
  ctx.lineWidth = Math.max(1.5, 0.06 * s);
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(base.sx + (i * 0.35 - 0.15) * wSc * s, base.sy - 0.55 * hSc * s);
    ctx.quadraticCurveTo(base.sx + i * 0.3 * wSc * s, base.sy - 0.95 * hSc * s, base.sx + (i * 0.15 - 0.05) * wSc * s, base.sy - 1.2 * hSc * s);
    ctx.stroke();
  }
  ctx.strokeStyle = '#b8933f';
  ctx.lineWidth = Math.max(1, 0.04 * s);
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(base.sx + i * 0.35 * wSc * s, base.sy - 0.25 * hSc * s);
    ctx.quadraticCurveTo(base.sx + i * 0.3 * wSc * s, base.sy - 0.8 * hSc * s, base.sx + i * 0.15 * wSc * s, base.sy - 1.15 * hSc * s);
    ctx.stroke();
  }
  if (wSc > 1) {
    // A pitchfork stuck in the big stack, so it reads as a farm centrepiece.
    const px = base.sx + 0.45 * wSc * s;
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = Math.max(2, 0.06 * s);
    ctx.beginPath();
    ctx.moveTo(px, base.sy - 0.9 * hSc * s);
    ctx.lineTo(px + 0.12 * s, base.sy - 1.75 * hSc * s);
    ctx.stroke();
    ctx.strokeStyle = '#9aa4ad';
    ctx.lineWidth = Math.max(1, 0.03 * s);
    for (let f = -1; f <= 1; f++) {
      ctx.beginPath();
      ctx.moveTo(px + 0.12 * s + f * 0.08 * s, base.sy - 1.75 * hSc * s);
      ctx.lineTo(px + 0.12 * s + f * 0.1 * s, base.sy - 1.95 * hSc * s);
      ctx.stroke();
    }
  }
}

// A fence barrier across one lane: two posts and three planks, with a
// stretched shadow so it sits on the ground instead of floating.
export function drawFenceBarrier(ctx, cam, laneX, z, shade = { dx: -0.5, dz: -0.3 }) {
  groundShadowSun(ctx, cam, laneX, z, 1.2, 0.4, 0.25, shade);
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
  // Wet shine: a pale sky reflection on the puddle.
  ctx.fillStyle = 'rgba(200,215,230,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.sx + 0.35 * p.s, p.sy - 0.08 * p.s, 0.42 * p.s, 0.13 * p.s, -0.2, 0, Math.PI * 2);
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
    // Hem shadow: a darker line along the bottom edge so each cloth has
    // a fold instead of reading as a flat card.
    worldLine(ctx, cam, laneX + cl.dx - cl.w / 2 + sway, 1.45 - cl.h + 0.06, z, laneX + cl.dx + cl.w / 2 + sway, 1.45 - cl.h + 0.06, z, 0.04, 'rgba(0,0,0,0.18)');
  }
  const top = project(cam, laneX, 1.85, z);
  if (top) outlinedText(ctx, 'DUCK!', top.sx - 0.3 * top.s, top.sy, Math.max(13, 0.38 * top.s), '#ffd23b');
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

// Dust puffs kicked up behind the turkey while it runs: five puffs
// cycling behind its feet, growing and fading as they drift back.
// Deterministic in time, so staged screenshots are stable.
export function drawDust(ctx, cam, x, z, time, sprinting) {
  const n = sprinting ? 7 : 5;
  for (let i = 0; i < n; i++) {
    const cyc = (time * 5 + i * 0.9) % 3;
    const px = x + Math.sin(i * 2.3) * 0.4;
    // Puffs stay small and faint: near the camera a 0.7 m puff becomes a
    // giant yellow stain on the road, so radius and alpha are capped and
    // the trail starts a metre behind the feet instead of right under them.
    const pz = z - 1.0 - cyc * (sprinting ? 1.0 : 0.8);
    billboardCircle(ctx, cam, px, 0.22 + cyc * 0.22, pz, 0.16 + cyc * 0.11, `rgba(200,178,140,${0.16 * (1 - cyc / 3)})`);
  }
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
