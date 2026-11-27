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
export function drawBox(ctx, cam, cx, cz, w, h, d, colors) {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const zf = cz - d / 2;
  const zb = cz + d / 2;
  // Top face: a ground quad at height h.
  groundQuad(ctx, cam, x0, x1, zf, zb, h, colors.top);
  // Right side face: the rectangle at x1, from zf to zb, y 0..h.
  const r0 = project(cam, x1, 0, zf);
  const r1 = project(cam, x1, 0, zb);
  const r2 = project(cam, x1, h, zb);
  const r3 = project(cam, x1, h, zf);
  if (r0 && r1 && r2 && r3) {
    ctx.fillStyle = colors.side;
    ctx.beginPath();
    ctx.moveTo(r0.sx, r0.sy);
    ctx.lineTo(r1.sx, r1.sy);
    ctx.lineTo(r2.sx, r2.sy);
    ctx.lineTo(r3.sx, r3.sy);
    ctx.closePath();
    ctx.fill();
  }
  // Front face.
  faceQuad(ctx, cam, x0, x1, 0, h, zf, colors.front);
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

// A flat shadow ellipse on the ground under a world point.
export function groundShadow(ctx, cam, x, z, rxM, rzM, alpha) {
  const p = project(cam, x, 0, z);
  if (!p) return;
  ctx.fillStyle = `rgba(0,0,0,${clamp(alpha, 0, 0.45)})`;
  ctx.beginPath();
  ctx.ellipse(p.sx, p.sy, Math.max(0.5, rxM * p.s), Math.max(0.5, rzM * p.s * 0.35), 0, 0, Math.PI * 2);
  ctx.fill();
}

// Screen-space text with a dark outline, readable over any background.
export function outlinedText(ctx, text, x, y, size, color, align = 'center', weight = 'bold') {
  ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(2, size / 7);
  ctx.strokeStyle = 'rgba(40,20,5,0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}
