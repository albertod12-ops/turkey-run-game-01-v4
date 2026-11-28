// The farm the turkey runs through: sky, ground, road, fences, trees, barns
// and clouds, in three stages that grow warmer and busier as the run goes on.
import { groundQuad, project, worldLine, billboardCircle, mixHex, hash1, groundShadowSun, radialGlow } from './render3d.js';
import { mulberry32 } from './rng.js';

// How much a colour fades toward the stage haze at a given depth:
// 0 close, up to 0.65 at the far end of the view.
function hazeT(cam, z) {
  return Math.min(0.65, Math.max(0, (z - cam.camZ) / 130) * 0.65);
}

// The three stages of the run: palette and scenery per distance band.
// sun: position/size/colour of the sun (morning low right, noon high,
// dusk low left). shade: where shadows fall, in metres (dx lateral,
// dz along the road) — short at noon, long at dusk. haze: the colour
// distant things fade toward (atmospheric perspective).
export const STAGES = [
  {
    name: 'FARMYARD',
    from: 0,
    to: 500,
    skyTop: '#3f8fd2',
    skyBottom: '#cfe8f7',
    field: '#69a84f',
    fieldAlt: '#5d9847',
    road: '#9a6b38',
    roadAlt: '#8a5f30',
    tree: '#3e7d32',
    treeAlt: '#4c8a3d',
    sun: { x: 0.82, y: 0.13, r: 30, color: '#fff3b0', glow: '255,243,176' },
    shade: { dx: -0.9, dz: -0.5 },
    haze: '#cfe8f7',
    label: 'Farmyard — fences, hay and the old barn',
  },
  {
    name: 'ORCHARD',
    from: 500,
    to: 1000,
    skyTop: '#2f7fd0',
    skyBottom: '#bfe3f5',
    field: '#7fae4e',
    fieldAlt: '#719f45',
    road: '#96683a',
    roadAlt: '#875d33',
    tree: '#4a7d2e',
    treeAlt: '#5d8a35',
    sun: { x: 0.5, y: 0.09, r: 34, color: '#fffbe0', glow: '255,251,224' },
    shade: { dx: -0.25, dz: -0.15 },
    haze: '#bfe3f5',
    label: 'Orchard — apple trees and washing lines',
  },
  {
    name: 'KITCHEN',
    from: 1000,
    to: 1500,
    skyTop: '#7a3b22',
    skyBottom: '#f2a95c',
    field: '#8a7a3e',
    fieldAlt: '#7d6e38',
    road: '#8a5f31',
    roadAlt: '#7c552b',
    tree: '#6b5d24',
    treeAlt: '#7a6a2c',
    sun: { x: 0.16, y: 0.17, r: 38, color: '#ffb347', glow: '255,179,71' },
    shade: { dx: 1.7, dz: -0.9 },
    haze: '#f2a95c',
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

// The road bends: control points (distance z, lateral offset of the road
// centre in metres). Left bend in the Farmyard, right bend in the Orchard,
// an S-curve in the Kitchen. Cosine interpolation keeps every bend smooth.
export const ROAD_TURNS = [
  [0, 0],
  [120, 0],
  [260, -7],
  [420, -7],
  [560, 0],
  [700, 7.5],
  [860, 7.5],
  [1000, 0],
  [1150, -6.5],
  [1300, -6.5],
  [1420, 5],
  [1500, 5],
];

export function roadCenterAt(z) {
  const pts = ROAD_TURNS;
  if (z <= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [z0, c0] = pts[i];
    const [z1, c1] = pts[i + 1];
    if (z <= z1) {
      const t = (z - z0) / (z1 - z0);
      const s = 0.5 * (1 - Math.cos(Math.PI * t)); // smoothstep
      return c0 + (c1 - c0) * s;
    }
  }
  return pts[pts.length - 1][1];
}

// A tree or barn placed in the world: { xOff, z, kind, size, seed }.
// xOff is the lateral offset from the road centre at that z, so scenery
// follows the bends instead of standing on the road when it turns.
export function makeScenery(seed) {
  const rng = mulberry32(seed);
  const trees = [];
  for (let i = 0; i < 90; i++) {
    const side = rng() < 0.5 ? -1 : 1;
    trees.push({
      xOff: side * (6 + rng() * 16),
      z: i * 3.2 + rng() * 3,
      size: 0.9 + rng() * 0.9,
      apple: rng() < 0.45,
      seed: rng(),
    });
  }
  const barns = [
    { xOff: -15, z: 95, w: 9, h: 6.5, d: 8 },
    { xOff: 16, z: 210, w: 8, h: 5.5, d: 7 },
    { xOff: -17, z: 330, w: 10, h: 7, d: 9 },
  ];
  const windmills = [
    { xOff: -26, z: 650, h: 14 },
    { xOff: 25, z: 1180, h: 14 },
  ];
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    clouds.push({ x: rng(), y: 0.06 + rng() * 0.2, r: 0.05 + rng() * 0.06, speed: 0.004 + rng() * 0.008 });
  }
  return { trees, barns, windmills, clouds, rng };
}

// Paint the sky: a vertical gradient, the sun with a halo, layered clouds
// with shaded undersides, and birds drifting across.
export function drawSky(ctx, cam, stage, time, scenery) {
  const g = ctx.createLinearGradient(0, 0, 0, cam.horizonY + 40);
  g.addColorStop(0, stage.skyTop);
  g.addColorStop(1, stage.skyBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cam.w, cam.horizonY + 42);
  // Sun with a strong halo, placed per stage (morning right, noon high,
  // dusk left). A warm pool of light glows on the horizon under the sun.
  const sunX = cam.w * stage.sun.x;
  const sunY = cam.h * stage.sun.y;
  radialGlow(ctx, sunX, sunY, stage.sun.r * 4.5, stage.sun.glow, 0.55);
  radialGlow(ctx, sunX, cam.horizonY + 24, cam.w * 0.3, stage.sun.glow, 0.22);
  ctx.fillStyle = stage.sun.color;
  ctx.beginPath();
  ctx.arc(sunX, sunY, stage.sun.r, 0, Math.PI * 2);
  ctx.fill();
  // A bright core inside the disc so the sun reads as a light source,
  // not a flat circle.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.arc(sunX, sunY, stage.sun.r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  // Clouds: a shaded underside puff, then the bright top puffs, their
  // sun-facing tops tinted warm by the stage sun.
  const cloudTop = mixHex('#ffffff', stage.sun.color, 0.22);
  for (const c of scenery.clouds) {
    const cx = (((c.x + time * c.speed) % 1.15) - 0.07) * cam.w;
    const cy = c.y * cam.h;
    const r = c.r * cam.w;
    ctx.fillStyle = 'rgba(190,205,220,0.55)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.22, r, r * 0.34, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + r * 0.55, cy + r * 0.3, r * 0.7, r * 0.28, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - r * 0.55, cy + r * 0.3, r * 0.65, r * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cloudTop;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.36, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + r * 0.55, cy + r * 0.1, r * 0.7, r * 0.3, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - r * 0.55, cy + r * 0.12, r * 0.65, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Birds: three small "v" shapes drifting across the sky.
  ctx.strokeStyle = 'rgba(40,40,50,0.75)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const bx = (((0.15 + i * 0.3 + time * 0.008 * (1 + i * 0.3)) % 1.1) - 0.05) * cam.w;
    const by = cam.h * (0.08 + i * 0.05) + Math.sin(time * 1.5 + i * 2) * 4;
    const flap = Math.sin(time * 6 + i * 2.5) * 4;
    ctx.beginPath();
    ctx.moveTo(bx - 9, by - flap);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + 9, by - flap);
    ctx.stroke();
  }
}

// Paint the ground: fields either side of the road, the road itself with
// alternating segments and lane dashes, far to near so nearer wins.
// Every band follows the road centre at its own depth, so the road bends.
// Wheel ruts, stones and grass tufts make the dirt read as a real farm road.
export function drawGround(ctx, cam, stage, turkeyZ) {
  const zNear = Math.max(0, Math.floor(turkeyZ - 9));
  const zFar = turkeyZ + 132;
  const step = 4;
  for (let z = zFar; z > zNear; z -= step) {
    const band = Math.floor(z / step) % 2 === 0;
    const z0 = z - step;
    const z1 = z;
    const c = roadCenterAt((z0 + z1) / 2);
    // Fields.
    groundQuad(ctx, cam, c - FIELD_EDGE, c - ROAD_HALF, z0, z1, 0, band ? stage.field : stage.fieldAlt);
    groundQuad(ctx, cam, c + ROAD_HALF, c + FIELD_EDGE, z0, z1, 0, band ? stage.field : stage.fieldAlt);
    // Road.
    groundQuad(ctx, cam, c - ROAD_HALF, c + ROAD_HALF, z0, z1, 0, band ? stage.road : stage.roadAlt);
    // Wheel ruts: two darker worn strips where cart wheels run.
    groundQuad(ctx, cam, c - 1.15, c - 0.75, z0, z1, 0.005, mixHex(stage.road, '#6b4423', 0.35));
    groundQuad(ctx, cam, c + 0.75, c + 1.15, z0, z1, 0.005, mixHex(stage.road, '#6b4423', 0.35));
    // Stones in the dirt, placed by a hash of the band so they never flicker.
    // Small and soft-toned, so they read as pebbles, not tiles.
    const h = hash1(Math.floor(z / step));
    if (h > 0.45) {
      const sx = c - 2.6 + h * 5.2;
      groundQuad(ctx, cam, sx - 0.07, sx + 0.07, z0 + 1.2, z0 + 1.35, 0.006, mixHex(stage.road, '#4a3421', 0.3));
    }
    if (h > 0.8) {
      const sx = c - 2.2 + hash1(Math.floor(z / step) + 7) * 4.4;
      groundQuad(ctx, cam, sx - 0.05, sx + 0.05, z0 + 2.6, z0 + 2.72, 0.006, mixHex(stage.road, '#e8d5a8', 0.25));
    }
    // Grass tufts along both road edges.
    const g1 = hash1(Math.floor(z / step) + 31);
    if (g1 > 0.35) {
      const gx = c + (g1 > 0.67 ? 1 : -1) * (ROAD_HALF + 0.5 + hash1(Math.floor(z / step) + 53) * 1.2);
      groundQuad(ctx, cam, gx - 0.14, gx + 0.14, z0 + 0.8, z0 + 2.2, 0.006, mixHex(stage.field, '#2e5d23', 0.45));
    }
    // Dirt patches: two layered quads (a wide faint one, a smaller
    // slightly darker one inside) so the edge reads as worn dirt, never
    // as a hard-edged dark slab. Hash-placed so they never flicker.
    const dp = hash1(Math.floor(z / step) + 91);
    if (dp > 0.68) {
      const px = c - 2.2 + hash1(Math.floor(z / step) + 97) * 4.4;
      const pw = 0.35 + hash1(Math.floor(z / step) + 103) * 0.55;
      groundQuad(ctx, cam, px - pw, px + pw, z0 + 0.8, z0 + 2.2, 0.004, mixHex(stage.road, '#5a3d22', 0.12));
      groundQuad(ctx, cam, px - pw * 0.55, px + pw * 0.55, z0 + 1.1, z0 + 2.0, 0.0045, mixHex(stage.road, '#5a3d22', 0.18));
    }
    if (dp > 0.88) {
      const px2 = c - 2.0 + hash1(Math.floor(z / step) + 113) * 4.0;
      groundQuad(ctx, cam, px2 - 0.3, px2 + 0.3, z0 + 2.0, z0 + 3.0, 0.004, mixHex(stage.road, '#e8d5a8', 0.18));
    }
    // A grass patch in the field, darker than its band, for the same reason.
    const fp = hash1(Math.floor(z / step) + 127);
    if (fp > 0.68) {
      const fx = c + (fp > 0.84 ? 1 : -1) * (ROAD_HALF + 3 + hash1(Math.floor(z / step) + 131) * 18);
      groundQuad(ctx, cam, fx - 0.9, fx + 0.9, z0 + 0.6, z0 + 3.0, 0.004, mixHex(stage.field, '#2e5d23', 0.18));
    }
    // Lane dashes on the two lane borders — earth brown, clearly darker
    // than the road surface so they read as BROWN lane markers, never
    // white/cream: v4.7's pale '#e8c98f' still read as white in the render
    // (user, 28 Nov 10:48 WIB), so v4.8 goes darker, '#7a4a1f'.
    if (band) {
      groundQuad(ctx, cam, c - 1.28, c - 1.12, z0, z1, 0.01, '#7a4a1f');
      groundQuad(ctx, cam, c + 1.12, c + 1.28, z0, z1, 0.01, '#7a4a1f');
    }
    // Road edge lines, drawn per band so they follow the bends — dark
    // brown, the outer border of the dirt road.
    const c0 = roadCenterAt(z0);
    const c1 = roadCenterAt(z1);
    worldLine(ctx, cam, c0 - ROAD_HALF, 0.02, z0, c1 - ROAD_HALF, 0.02, z1, 0.09, '#5f3d1e');
    worldLine(ctx, cam, c0 + ROAD_HALF, 0.02, z0, c1 + ROAD_HALF, 0.02, z1, 0.09, '#5f3d1e');
  }
}

// Chunky wooden fences along both road edges: two thick rails and posts
// every 5 m, all following the road bends, so the fences read clearly in
// every shot as the visual border of the road. Rails weather differently
// per segment (grey-brown variation) and fade toward the haze with distance.
export function drawFences(ctx, cam, turkeyZ, stage) {
  const zNear = Math.max(0, Math.floor(turkeyZ - 9));
  const zFar = turkeyZ + 130;
  const seg = 5;
  for (let z = zFar; z > zNear; z -= seg) {
    const z0 = Math.max(zNear, z - seg);
    const z1 = z;
    const c0 = roadCenterAt(z0);
    const c1 = roadCenterAt(z1);
    const fade = hazeT(cam, z1);
    const wob = hash1(Math.floor(z / seg));
    const railCol = mixHex(mixHex('#8a5f38', '#6e6a58', wob * 0.6), stage.haze, fade);
    const postCol = mixHex(mixHex('#7a5230', '#5e5248', wob * 0.5), stage.haze, fade);
    for (const side of [-1, 1]) {
      const x0 = c0 + side * 4.4;
      const x1 = c1 + side * 4.4;
      // Two rails.
      worldLine(ctx, cam, x0, 0.55, z0, x1, 0.55, z1, 0.11, railCol);
      worldLine(ctx, cam, x0, 0.98, z0, x1, 0.98, z1, 0.11, railCol);
      // Post at the near end of the segment, with a cap and a soft shadow.
      worldLine(ctx, cam, x0, 0, z0, x0, 1.12, z0, 0.15, postCol);
      const cap = project(cam, x0, 1.16, z0);
      if (cap) {
        ctx.fillStyle = mixHex('#5e3d22', stage.haze, fade);
        ctx.beginPath();
        ctx.arc(cap.sx, cap.sy, Math.max(1.5, 0.11 * cap.s), 0, Math.PI * 2);
        ctx.fill();
      }
      groundShadowSun(ctx, cam, x0, z0, 0.28, 0.2, 0.22, { dx: stage.shade.dx * 0.7, dz: stage.shade.dz * 0.7 });
    }
  }
}

// One tree: trunk and a three-ball canopy, apples in the orchard stage.
// The tree stands at its offset from the road centre, so it follows bends.
// Canopy has three green tones + a sunlit highlight; distant trees fade
// toward the haze, and every tree casts a soft shadow away from the sun.
export function drawTree(ctx, cam, tree, stage) {
  const wx = roadCenterAt(tree.z) + tree.xOff;
  const base = project(cam, wx, 0, tree.z);
  if (!base) return;
  const s = base.s;
  const fade = hazeT(cam, tree.z);
  groundShadowSun(ctx, cam, wx, tree.z, 1.1 * tree.size, 0.8 * tree.size, 0.28, stage.shade);
  // Trunk, shaded on the side away from the sun.
  ctx.fillStyle = mixHex('#6b4423', stage.haze, fade);
  ctx.fillRect(base.sx - 0.09 * s, base.sy - 0.85 * s, 0.18 * s, 0.85 * s);
  ctx.fillStyle = mixHex('#54331a', stage.haze, fade);
  ctx.fillRect(base.sx + 0.02 * s, base.sy - 0.85 * s, 0.07 * s, 0.85 * s);
  // Canopy: dark base, mid tone, sunlit highlight.
  const cy = base.sy - (0.85 + tree.size * 0.55) * s;
  const r = tree.size * 0.85 * s;
  ctx.fillStyle = mixHex(stage.tree, stage.haze, fade);
  ctx.beginPath();
  ctx.arc(base.sx, cy, r, 0, Math.PI * 2);
  ctx.arc(base.sx - r * 0.7, cy + r * 0.35, r * 0.7, 0, Math.PI * 2);
  ctx.arc(base.sx + r * 0.7, cy + r * 0.35, r * 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = mixHex(stage.treeAlt, stage.haze, fade);
  ctx.beginPath();
  ctx.arc(base.sx - r * 0.3, cy - r * 0.35, r * 0.45, 0, Math.PI * 2);
  ctx.arc(base.sx + r * 0.45, cy + r * 0.2, r * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = mixHex('#cfe08a', stage.haze, fade);
  ctx.beginPath();
  ctx.arc(base.sx - r * 0.35, cy - r * 0.55, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
  // Apples.
  if (tree.apple) {
    ctx.fillStyle = mixHex('#d23b2e', stage.haze, fade);
    for (let i = 0; i < 4; i++) {
      const a = tree.seed * 6.28 + i * 1.7;
      ctx.beginPath();
      ctx.arc(base.sx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.45, Math.max(1.5, 0.07 * s), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// A barn: red box with a white-trimmed door and a pitched roof, wooden
// plank lines, a shaded side and a soft shadow. Distant barns fade to haze.
export function drawBarn(ctx, cam, barn, stage) {
  const wx = roadCenterAt(barn.z) + barn.xOff;
  const front = project(cam, wx, 0, barn.z);
  if (!front) return;
  const s = front.s;
  const fade = hazeT(cam, barn.z);
  groundShadowSun(ctx, cam, wx, barn.z, barn.w * 0.7, barn.d * 0.4, 0.3, { dx: stage.shade.dx * 1.4, dz: stage.shade.dz * 1.4 });
  const w = barn.w * s;
  const h = barn.h * s;
  const x0 = front.sx - w / 2;
  const y0 = front.sy - h;
  // Body.
  ctx.fillStyle = mixHex('#a63a2a', stage.haze, fade);
  ctx.fillRect(x0, y0, w, h);
  // Plank lines.
  ctx.strokeStyle = mixHex('#7c2d1e', stage.haze, fade);
  ctx.lineWidth = Math.max(1, 0.02 * s);
  for (let i = 1; i < 5; i++) {
    const py = y0 + (h * i) / 5;
    ctx.beginPath();
    ctx.moveTo(x0, py);
    ctx.lineTo(x0 + w, py);
    ctx.stroke();
  }
  // Shaded right side.
  ctx.fillStyle = mixHex('#7c2d1e', stage.haze, fade);
  ctx.fillRect(x0 + w * 0.82, y0, w * 0.18, h);
  // Roof: a triangle above the body.
  ctx.fillStyle = mixHex('#5e2f22', stage.haze, fade);
  ctx.beginPath();
  ctx.moveTo(x0 - w * 0.08, y0);
  ctx.lineTo(x0 + w / 2, y0 - h * 0.55);
  ctx.lineTo(x0 + w * 1.08, y0);
  ctx.closePath();
  ctx.fill();
  // Door with white cross trim.
  ctx.fillStyle = mixHex('#7c2d1e', stage.haze, fade);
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

// A windmill in the distance: a tapering tower and four blades turning
// slowly with time. A far landmark that gives the road depth.
export function drawWindmill(ctx, cam, mill, stage, time) {
  const wx = roadCenterAt(mill.z) + mill.xOff;
  const base = project(cam, wx, 0, mill.z);
  if (!base) return;
  const s = base.s;
  const fade = hazeT(cam, mill.z);
  groundShadowSun(ctx, cam, wx, mill.z, 2.2, 1.4, 0.25, { dx: stage.shade.dx * 1.6, dz: stage.shade.dz * 1.6 });
  const w = 2.2 * s;
  const h = mill.h * s;
  const hubX = base.sx;
  const hubY = base.sy - h * 0.82;
  // Tower.
  ctx.fillStyle = mixHex('#c9b18a', stage.haze, fade);
  ctx.beginPath();
  ctx.moveTo(base.sx - w * 0.5, base.sy);
  ctx.lineTo(base.sx - w * 0.22, base.sy - h * 0.8);
  ctx.lineTo(base.sx + w * 0.22, base.sy - h * 0.8);
  ctx.lineTo(base.sx + w * 0.5, base.sy);
  ctx.closePath();
  ctx.fill();
  // Cap.
  ctx.fillStyle = mixHex('#8a5f38', stage.haze, fade);
  ctx.beginPath();
  ctx.moveTo(base.sx - w * 0.26, base.sy - h * 0.8);
  ctx.lineTo(base.sx, base.sy - h);
  ctx.lineTo(base.sx + w * 0.26, base.sy - h * 0.8);
  ctx.closePath();
  ctx.fill();
  // Four blades, turning with time.
  const bladeLen = 3.4 * s;
  const ang0 = time * 0.5 + mill.z;
  ctx.strokeStyle = mixHex('#f5f0e6', stage.haze, fade);
  ctx.lineWidth = Math.max(1.5, 0.09 * s);
  for (let i = 0; i < 4; i++) {
    const a = ang0 + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(hubX, hubY);
    ctx.lineTo(hubX + Math.cos(a) * bladeLen, hubY + Math.sin(a) * bladeLen);
    ctx.stroke();
    // Blade sail (a small triangle trailing the arm).
    ctx.fillStyle = mixHex('#e8dcc0', stage.haze, fade);
    ctx.beginPath();
    ctx.moveTo(hubX + Math.cos(a) * bladeLen * 0.55, hubY + Math.sin(a) * bladeLen * 0.55);
    ctx.lineTo(hubX + Math.cos(a) * bladeLen, hubY + Math.sin(a) * bladeLen);
    ctx.lineTo(hubX + Math.cos(a + 0.35) * bladeLen * 0.9, hubY + Math.sin(a + 0.35) * bladeLen * 0.9);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = mixHex('#6b4423', stage.haze, fade);
  ctx.beginPath();
  ctx.arc(hubX, hubY, Math.max(1.5, 0.16 * s), 0, Math.PI * 2);
  ctx.fill();
}

// Recycle scenery that fell behind the camera: push it far ahead again.
export function recycleScenery(scenery, turkeyZ, rng) {
  for (const t of scenery.trees) {
    if (t.z < turkeyZ - 12) {
      t.z += 290;
      const side = rng() < 0.5 ? -1 : 1;
      t.xOff = side * (6 + rng() * 16);
      t.size = 0.9 + rng() * 0.9;
      t.apple = rng() < 0.45;
    }
  }
  for (const b of scenery.barns) {
    if (b.z < turkeyZ - 15) b.z += 420;
  }
  for (const m of scenery.windmills) {
    if (m.z < turkeyZ - 15) m.z += 900;
  }
}

// Falling autumn leaves drifting through the air ahead of the camera.
// Positions come from hashes (never flicker) and the fall is driven by
// time, so a frozen staged screenshot is deterministic. Fourteen small
// leaves, warm colours, never big enough to cover a label or the HUD.
export function drawLeaves(ctx, cam, turkeyZ, time) {
  const cols = ['#d88a2e', '#c0392b', '#e8b13c', '#a8642a', '#d8a93c'];
  for (let i = 0; i < 14; i++) {
    const h1 = hash1(i * 7 + 3);
    const h2 = hash1(i * 13 + 5);
    const h3 = hash1(i * 17 + 11);
    const z = turkeyZ + 8 + h1 * 110;
    const x = roadCenterAt(z) + (h2 - 0.5) * 26 + Math.sin(time * 0.7 + i * 1.3) * 0.9;
    // Fall slowly and recycle over a 5 m band: y wraps, so leaves never
    // pile up on the ground or vanish from the frame.
    const y = 1.0 + ((h3 * 5 + time * 0.35) % 5);
    const p = project(cam, x, y, z);
    if (!p) continue;
    const s = p.s;
    const r = (0.09 + h2 * 0.07) * s;
    if (r < 1.5) continue;
    ctx.save();
    ctx.translate(p.sx, p.sy);
    ctx.rotate(Math.sin(time * 1.1 + i * 2.1) * 0.9 + i);
    ctx.fillStyle = cols[i % cols.length];
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
