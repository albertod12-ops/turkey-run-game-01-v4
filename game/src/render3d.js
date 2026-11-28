// A tiny perspective renderer for Gobble Dash 3D: plain Canvas 2D, no library.
// The world runs down +z (the turkey runs forward, the camera follows behind it).
// Every world point is projected with a pinhole camera, and objects are painted
// far-to-near so nearer things cover farther ones.
import { clamp } from './rng.js';

// The camera for one frame. cx/cy is the screen centre, horizonY the vanishing
// line, focal the pixels-per-metre at one metre of depth.
export function makeCamera(w, h, camX, camY, camZ) {
  return {
    w,
    h,
    cx: w / 2,
    horizonY: h * 0.40,
    focal: h * 0.95,
    camX,
    camY,
    camZ,
  };
}

// Project a world point to the screen. Returns null when it is behind the camera.
export function project(cam, x, y, z) {
  const dz = z - cam.camZ;
  if (dz < 0.15) return null;
  const s = cam.focal / dz;
  return {
    sx: cam.cx + (x - cam.camX) * s,
    sy: cam.horizonY + (cam.camY - y) * s,
    s,
  };
}

// Fill a ground quad between two depths (a flat strip of road, field or mud).
// y is the height of the strip; the strip runs from z0 to z1, x0 to x1.
export function groundQuad(ctx, cam, x0, x1, z0, z1, y, color) {
  const a = project(cam, x0, y, z0);
  const b = project(cam, x1, y, z0);
  const c = project(cam, x1, y, z1);
  const d = project(cam, x0, y, z1);
  if (!a || !b || !c || !d) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(a.sx, a.sy);
  ctx.lineTo(b.sx, b.sy);
  ctx.lineTo(c.sx, c.sy);
  ctx.lineTo(d.sx, d.sy);
  ctx.closePath();
  ctx.fill();
}

// Draw a vertical face of a box: the rectangle x0..x1, y0..y1 at depth z.
// Used for oven doors, barn fronts, fence planks and laundry cloths.
export function faceQuad(ctx, cam, x0, x1, y0, y1, z, color) {
  const a = project(cam, x0, y0, z);
  const b = project(cam, x1, y0, z);
  const c = project(cam, x1, y1, z);
  const d = project(cam, x0, y1, z);
  if (!a || !b || !c || !d) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(a.sx, a.sy);
  ctx.lineTo(b.sx, b.sy);
  ctx.lineTo(c.sx, c.sy);
  ctx.lineTo(d.sx, d.sy);
  ctx.closePath();
  ctx.fill();
}

// Draw a solid box centred at (cx, cz), width w, height h, depth d.
// Front, top and right side are painted so the box reads as 3D.
// sun ({dx, dz}: where the stage shadow falls) drives Lambert-style face
// shading: the top is always brightest, the side facing the sun is lit,
// the side turned away falls dark. Without sun the fixed colours stand.
export function drawBox(ctx, cam, cx, cz, w, h, d, colors, sun = null) {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const zf = cz - d / 2;
  const zb = cz + d / 2;
  let top = colors.top;
  let side = colors.side;
  let front = colors.front;
  if (sun) {
    // Shadow falls left (dx < 0) => the sun is on the right, so the right
    // side face is lit; shadow falls right => the right face is in shade.
    const sunRight = sun.dx < 0;
    top = shadeColor(top, 0.12);
    side = shadeColor(side, sunRight ? 0.24 : -0.2);
    front = shadeColor(front, sunRight ? 0.04 : -0.04);
  }
  // Top face: a ground quad at height h.
  groundQuad(ctx, cam, x0, x1, zf, zb, h, top);
  // Right side face: the rectangle at x1, from zf to zb, y 0..h.
  const r0 = project(cam, x1, 0, zf);
  const r1 = project(cam, x1, 0, zb);
  const r2 = project(cam, x1, h, zb);
  const r3 = project(cam, x1, h, zf);
  if (r0 && r1 && r2 && r3) {
    ctx.fillStyle = side;
    ctx.beginPath();
    ctx.moveTo(r0.sx, r0.sy);
    ctx.lineTo(r1.sx, r1.sy);
    ctx.lineTo(r2.sx, r2.sy);
    ctx.lineTo(r3.sx, r3.sy);
    ctx.closePath();
    ctx.fill();
  }
  // Front face.
  faceQuad(ctx, cam, x0, x1, 0, h, zf, front);
}

// Draw a thick projected line between two world points (fence rails, poles).
export function worldLine(ctx, cam, x0, y0, z0, x1, y1, z1, widthM, color) {
  const a = project(cam, x0, y0, z0);
  const b = project(cam, x1, y1, z1);
  if (!a || !b) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, widthM * ((a.s + b.s) / 2));
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.sx, a.sy);
  ctx.lineTo(b.sx, b.sy);
  ctx.stroke();
}

// A billboard circle: a round shape (tree canopy, sun, corn) centred on a world
// point, sized in metres. Pass a fill function for multi-circle canopies.
export function billboardCircle(ctx, cam, x, y, z, radiusM, color) {
  const p = project(cam, x, y, z);
  if (!p) return null;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(p.sx, p.sy, Math.max(0.5, radiusM * p.s), 0, Math.PI * 2);
  ctx.fill();
  return p;
}

// Mix two colours by t (0 = a, 1 = b). Accepts '#rrggbb' or the 'rgb(r,g,b)'
// this function itself returns, so mixes can nest.
function toRGB(c) {
  if (c[0] === '#') {
    const p = parseInt(c.slice(1), 16);
    return [(p >> 16) & 255, (p >> 8) & 255, p & 255];
  }
  const m = c.match(/(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  return m ? [+m[1], +m[2], +m[3]] : [0, 0, 0];
}
export function mixHex(a, b, t) {
  const [ar, ag, ab] = toRGB(a);
  const [br, bg, bb] = toRGB(b);
  return `rgb(${Math.round(ar + (br - ar) * t)},${Math.round(ag + (bg - ag) * t)},${Math.round(ab + (bb - ab) * t)})`;
}

// Lambert-style face shading: f > 0 mixes toward white (sunlit), f < 0
// mixes toward black (in shade). f is clamped to [-0.6, 0.6] so no face
// ever blows out or goes pitch black.
export function shadeColor(c, f) {
  const t = clamp(f, -0.6, 0.6);
  return mixHex(c, t >= 0 ? '#ffffff' : '#000000', Math.abs(t));
}

// Deterministic 0..1 hash of an integer (stones, tufts, weathered planks).
export function hash1(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// A flat shadow ellipse on the ground under a world point.
export function groundShadow(ctx, cam, x, z, rxM, rzM, alpha) {
  groundShadowOffset(ctx, cam, x, z, rxM, rzM, alpha, 0, 0);
}

// The same shadow, shifted by the sun: dxM lateral metres (negative = the
// shadow falls left, sun on the right) and dzM metres along the road
// (negative = toward the camera). Long shadows at dusk, short ones at noon.
export function groundShadowOffset(ctx, cam, x, z, rxM, rzM, alpha, dxM, dzM) {
  const p = project(cam, x + dxM, 0, z + dzM);
  if (!p) return;
  ctx.fillStyle = `rgba(20,12,4,${clamp(alpha, 0, 0.45)})`;
  ctx.beginPath();
  ctx.ellipse(p.sx, p.sy, Math.max(0.5, rxM * p.s), Math.max(0.5, rzM * p.s * 0.35), 0, 0, Math.PI * 2);
  ctx.fill();
}

// A directional shadow: the blob is STRETCHED along the sun's direction
// and rotated to lie on it, so a low sun throws a long shadow and a high
// sun a short one. shade is the stage {dx, dz} in metres. A soft outer
// ellipse keeps the edge from reading as a hard sticker. The shadow's
// centre sits halfway along the offset, like a real cast shadow.
export function groundShadowSun(ctx, cam, x, z, rxM, rzM, alpha, shade) {
  const dxM = shade ? shade.dx : 0;
  const dzM = shade ? shade.dz : 0;
  const p0 = project(cam, x, 0, z);
  const p1 = project(cam, x + dxM, 0, z + dzM);
  if (!p0 || !p1) return;
  const vx = p1.sx - p0.sx;
  const vy = p1.sy - p0.sy;
  const len = Math.sqrt(vx * vx + vy * vy);
  const ang = len > 0.5 ? Math.atan2(vy, vx) : 0;
  const cx = p0.sx + vx * 0.5;
  const cy = p0.sy + vy * 0.5;
  // Along the sun direction the shadow stretches (long at dusk, short at
  // noon); across it it stays narrow. The 0.35 flattens depth like the
  // plain blob does.
  const along = Math.max(0.5, rxM * p0.s + len * 0.55);
  const across = Math.max(0.5, rzM * p0.s * 0.35);
  ctx.fillStyle = `rgba(20,12,4,${clamp(alpha * 0.45, 0, 0.45)})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, along * 1.55, across * 1.9, ang, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(20,12,4,${clamp(alpha, 0, 0.45)})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, along, across, ang, 0, Math.PI * 2);
  ctx.fill();
}

// A soft radial glow in screen space (sun halo, oven fire light).
// rgb is "r,g,b", e.g. "255,200,80".
export function radialGlow(ctx, x, y, r, rgb, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

// A warm directional light wash over the whole frame: the sun side of the
// scene is tinted warm, the opposite side cool, at very low alpha. Drawn
// after the ground, before the objects, so it reads as sunlight falling
// across the farm rather than a filter on top. sunX is the sun's screen
// fraction (stage.sun.x): 0 = left, 1 = right.
export function lightWash(ctx, cam, sunX, warmRgb, alpha = 0.05) {
  const x0 = sunX > 0.5 ? cam.w : 0;
  const x1 = sunX > 0.5 ? 0 : cam.w;
  const g = ctx.createLinearGradient(x0, 0, x1, cam.h * 0.7);
  g.addColorStop(0, `rgba(${warmRgb},${alpha})`);
  g.addColorStop(0.55, `rgba(${warmRgb},0)`);
  // The opposite side is a NEUTRAL warm-grey shadow tint, never blue:
  // a blue-grey wash muddied the sky in the title/escaped shots.
  g.addColorStop(1, `rgba(70,60,50,${alpha * 0.4})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cam.w, cam.h);
}

// Soft god-ray shafts falling from the sun disc: four translucent wedges
// that widen as they fall, warm in the sun's colour. Static in angle (no
// time dependence) so staged screenshots are deterministic. Drawn after
// the ground, before the objects, at low alpha so they tint the road
// without washing the scene out.
export function sunShafts(ctx, cam, stage) {
  const sunX = cam.w * stage.sun.x;
  const sunY = cam.h * stage.sun.y;
  const horizonY = cam.horizonY;
  const spread = [-0.5, -0.16, 0.16, 0.5];
  for (let i = 0; i < spread.length; i++) {
    const a = Math.PI / 2 + spread[i];
    const len = cam.h * 1.15;
    const ex = sunX + Math.cos(a) * len;
    const ey = sunY + Math.sin(a) * len;
    const w0 = 14 + (i % 2) * 10;
    const w1 = 90 + (i % 2) * 46;
    const px = -Math.sin(a);
    const py = Math.cos(a);
    const alpha = 0.05 + (i % 2) * 0.015;
    const g = ctx.createLinearGradient(sunX, sunY, ex, ey);
    g.addColorStop(0, `rgba(${stage.sun.glow},${alpha})`);
    g.addColorStop(0.7, `rgba(${stage.sun.glow},${alpha * 0.4})`);
    g.addColorStop(1, `rgba(${stage.sun.glow},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(sunX + px * w0, sunY + py * w0);
    ctx.lineTo(sunX - px * w0, sunY - py * w0);
    ctx.lineTo(ex - px * w1, ey - py * w1);
    ctx.lineTo(ex + px * w1, ey + py * w1);
    ctx.closePath();
    ctx.fill();
  }
  // A warm pool of light where the shafts meet the ground, under the sun.
  radialGlow(ctx, sunX, horizonY + 30, cam.w * 0.22, stage.sun.glow, 0.1);
}

// Screen-space text with a dark outline, readable over any background.
export function outlinedText(ctx, text, x, y, size, color, align = 'center', weight = '900') {
  ctx.font = `${weight} ${size}px "Noto Sans", "DejaVu Sans", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(1.5, size / 12); // thin outline: user asked the black halo thinner (was size/7)
  ctx.lineJoin = 'round'; // round joins: no miter spikes above letter apexes
  ctx.strokeStyle = 'rgba(40,20,5,0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}
