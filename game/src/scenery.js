// The farm the turkey runs through: sky, ground, road, fences, trees, barns
// and clouds, in three stages that grow warmer and busier as the run goes on.
import { groundQuad, project, worldLine, billboardCircle } from './render3d.js';
import { mulberry32 } from './rng.js';

// The three stages of the run: palette and scenery per distance band.
export const STAGES = [
  {
    name: 'FARMYARD',
    from: 0,
    to: 500,
    skyTop: '#3f8fd2',
    skyBottom: '#cfe8f7',
    field: '#69a84f',
    fieldAlt: '#5d9847',
    road: '#b98a56',
    roadAlt: '#ad7f4e',
    tree: '#3e7d32',
    treeAlt: '#4c8a3d',
    label: 'Farmyard — fences, hay and the old barn',
  },
  {
    name: 'ORCHARD',
    from: 500,
    to: 1000,
    skyTop: '#e8913a',
    skyBottom: '#fbe3b0',
    field: '#7fae4e',
    fieldAlt: '#719f45',
    road: '#c0935f',
    roadAlt: '#b3895a',
    tree: '#4a7d2e',
    treeAlt: '#5d8a35',
    label: 'Orchard — apple trees and washing lines',
  },
  {
    name: 'KITCHEN',
    from: 1000,
    to: 1500,
    skyTop: '#8e4a2f',
    skyBottom: '#f2c98d',
    field: '#8a7a3e',
    fieldAlt: '#7d6e38',
    road: '#a87c4f',
    roadAlt: '#9c7348',
    tree: '#6b5d24',
    treeAlt: '#7a6a2c',
    label: 'Kitchen — ovens, pots and the back door',
  },
];

export function stageAt(distance) {
  for (let i = STAGES.length - 1; i >= 0; i--) {
    if (distance >= STAGES[i].from) return STAGES[i];
  }
  return STAGES[0];
}

const ROAD_HALF = 3.6; // half the road width, in metres
const FIELD_EDGE = 34; // how far the fields reach either side

// A tree or barn placed in the world: { x, z, kind, size, seed }.
export function makeScenery(seed) {
  const rng = mulberry32(seed);
  const trees = [];
  for (let i = 0; i < 90; i++) {
    const side = rng() < 0.5 ? -1 : 1;
    trees.push({
      x: side * (6 + rng() * 16),
      z: i * 3.2 + rng() * 3,
      size: 0.9 + rng() * 0.9,
      apple: rng() < 0.45,
      seed: rng(),
    });
  }
  const barns = [
    { x: -15, z: 95, w: 9, h: 6.5, d: 8 },
    { x: 16, z: 210, w: 8, h: 5.5, d: 7 },
    { x: -17, z: 330, w: 10, h: 7, d: 9 },
  ];
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    clouds.push({ x: rng(), y: 0.06 + rng() * 0.2, r: 0.05 + rng() * 0.06, speed: 0.004 + rng() * 0.008 });
  }
  return { trees, barns, clouds, rng };
}

// Paint the sky: a vertical gradient, the sun, and drifting clouds.
export function drawSky(ctx, cam, stage, time, scenery) {
  const g = ctx.createLinearGradient(0, 0, 0, cam.horizonY + 40);
  g.addColorStop(0, stage.skyTop);
  g.addColorStop(1, stage.skyBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cam.w, cam.horizonY + 42);
  // Sun.
  const sunX = cam.w * 0.82;
  const sunY = cam.h * 0.13;
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,243,176,0.35)';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 46, 0, Math.PI * 2);
  ctx.fill();
  // Clouds drift with time.
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  for (const c of scenery.clouds) {
    const cx = (((c.x + time * c.speed) % 1.15) - 0.07) * cam.w;
    const cy = c.y * cam.h;
    const r = c.r * cam.w;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.36, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + r * 0.55, cy + r * 0.1, r * 0.7, r * 0.3, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - r * 0.55, cy + r * 0.12, r * 0.65, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Paint the ground: fields either side of the road, the road itself with
// alternating segments and lane dashes, far to near so nearer wins.
export function drawGround(ctx, cam, stage, turkeyZ) {
  const zNear = Math.max(0, Math.floor(turkeyZ - 9));
  const zFar = turkeyZ + 132;
  const step = 4;
  for (let z = zFar; z > zNear; z -= step) {
    const band = Math.floor(z / step) % 2 === 0;
    const z0 = z - step;
    const z1 = z;
    // Fields.
    groundQuad(ctx, cam, -FIELD_EDGE, -ROAD_HALF, z0, z1, 0, band ? stage.field : stage.fieldAlt);
    groundQuad(ctx, cam, ROAD_HALF, FIELD_EDGE, z0, z1, 0, band ? stage.field : stage.fieldAlt);
    // Road.
    groundQuad(ctx, cam, -ROAD_HALF, ROAD_HALF, z0, z1, 0, band ? stage.road : stage.roadAlt);
    // Lane dashes on the two lane borders.
    if (band) {
      groundQuad(ctx, cam, -1.28, -1.12, z0, z1, 0.01, '#f5e9c8');
      groundQuad(ctx, cam, 1.12, 1.28, z0, z1, 0.01, '#f5e9c8');
    }
  }
  // Road edge lines, near to far, so the road reads at a glance.
  worldLine(ctx, cam, -ROAD_HALF, 0.02, zNear, -ROAD_HALF, 0.02, zFar, 0.09, '#f5e9c8');
  worldLine(ctx, cam, ROAD_HALF, 0.02, zNear, ROAD_HALF, 0.02, zFar, 0.09, '#f5e9c8');
}

// Fence posts and rails along both road edges, far to near.
// Rails are single long lines per side (straight in 3D, so they project right).
export function drawFences(ctx, cam, turkeyZ) {
  const zNear = Math.max(0, Math.floor(turkeyZ - 9));
  const zFar = turkeyZ + 130;
  for (const side of [-1, 1]) {
    const x = side * 4.4;
    worldLine(ctx, cam, x, 0.55, zNear, x, 0.55, zFar, 0.06, '#8a5f38');
    worldLine(ctx, cam, x, 0.95, zNear, x, 0.95, zFar, 0.06, '#8a5f38');
  }
  for (let z = zFar; z > zNear; z -= 8) {
    for (const side of [-1, 1]) {
      const x = side * 4.4;
      worldLine(ctx, cam, x, 0, z, x, 1.05, z, 0.09, '#7a5230');
    }
  }
}

// One tree: trunk and a three-ball canopy, apples in the orchard stage.
export function drawTree(ctx, cam, tree, stage) {
  const base = project(cam, tree.x, 0, tree.z);
  if (!base) return;
  const s = base.s;
  // Trunk.
  ctx.fillStyle = '#6b4423';
  ctx.fillRect(base.sx - 0.09 * s, base.sy - 0.85 * s, 0.18 * s, 0.85 * s);
  // Canopy.
  const cy = base.sy - (0.85 + tree.size * 0.55) * s;
  const r = tree.size * 0.85 * s;
  ctx.fillStyle = stage.tree;
  ctx.beginPath();
  ctx.arc(base.sx, cy, r, 0, Math.PI * 2);
  ctx.arc(base.sx - r * 0.7, cy + r * 0.35, r * 0.7, 0, Math.PI * 2);
  ctx.arc(base.sx + r * 0.7, cy + r * 0.35, r * 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = stage.treeAlt;
  ctx.beginPath();
  ctx.arc(base.sx - r * 0.3, cy - r * 0.35, r * 0.45, 0, Math.PI * 2);
  ctx.fill();
  // Apples.
  if (tree.apple) {
    ctx.fillStyle = '#d23b2e';
    for (let i = 0; i < 4; i++) {
      const a = tree.seed * 6.28 + i * 1.7;
      ctx.beginPath();
      ctx.arc(base.sx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.45, Math.max(1.5, 0.07 * s), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// A barn: red box with a white-trimmed door and a pitched roof.
export function drawBarn(ctx, cam, barn) {
  const front = project(cam, barn.x, 0, barn.z);
  if (!front) return;
  const s = front.s;
  const w = barn.w * s;
  const h = barn.h * s;
  const x0 = front.sx - w / 2;
  const y0 = front.sy - h;
  // Body.
  ctx.fillStyle = '#a63a2a';
  ctx.fillRect(x0, y0, w, h);
  // Roof: a triangle above the body.
  ctx.fillStyle = '#5e2f22';
  ctx.beginPath();
  ctx.moveTo(x0 - w * 0.08, y0);
  ctx.lineTo(x0 + w / 2, y0 - h * 0.55);
  ctx.lineTo(x0 + w * 1.08, y0);
  ctx.closePath();
  ctx.fill();
  // Door with white cross trim.
  ctx.fillStyle = '#7c2d1e';
  ctx.fillRect(x0 + w * 0.36, y0 + h * 0.45, w * 0.28, h * 0.55);
  ctx.strokeStyle = '#f5e9c8';
  ctx.lineWidth = Math.max(1, 0.04 * s);
  ctx.strokeRect(x0 + w * 0.36, y0 + h * 0.45, w * 0.28, h * 0.55);
  ctx.beginPath();
  ctx.moveTo(x0 + w * 0.36, y0 + h * 0.45);
  ctx.lineTo(x0 + w * 0.64, y0 + h);
  ctx.moveTo(x0 + w * 0.64, y0 + h * 0.45);
  ctx.lineTo(x0 + w * 0.36, y0 + h);
  ctx.stroke();
}

// Recycle scenery that fell behind the camera: push it far ahead again.
export function recycleScenery(scenery, turkeyZ, rng) {
  for (const t of scenery.trees) {
    if (t.z < turkeyZ - 12) {
      t.z += 290;
      const side = rng() < 0.5 ? -1 : 1;
      t.x = side * (6 + rng() * 16);
      t.size = 0.9 + rng() * 0.9;
      t.apple = rng() < 0.45;
    }
  }
  for (const b of scenery.barns) {
    if (b.z < turkeyZ - 15) b.z += 420;
  }
}
