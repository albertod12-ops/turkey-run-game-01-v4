// The farm the turkey runs through: sky, ground, road, fences, trees, barns
// and clouds, in three stages that grow warmer and busier as the run goes on.
//
// v4.9: the environment (ground, fences, trees, barns, windmill) is built as
// WebGL triangles (gl3d.js) instead of flat Canvas 2D shapes — smooth
// Lambert shading, soft shadows and distance fog, so the farm reads as 3D.
// The sky, leaves, characters, props, light effects and HUD stay Canvas 2D.
// Staging, positions and the palette are unchanged from v4.8; only the
// rendering of the environment is smooth now.
import { project, mixHex, hash1, radialGlow } from './render3d.js';
import { tri, quad, quad4, box, frustum, beam, cylinder, sphere, pyramid, shadowFan, hexRgb, mixRgb } from './gl3d.js';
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
// with shaded undersides, and birds drifting across. (Canvas 2D, unchanged.)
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

// ------------------------------------------------------------ GL emitters
// Every draw* below appends triangles to the frame's list instead of
// painting on a 2D context. Colours are per-vertex, faded toward the stage
// haze with depth, so the ground has no banding and the trees are smooth
// shaded volumes instead of flat circles.

const UP = [0, 1, 0];
const TAG_GROUND = [1, 0, 1]; // terrain: value-noise mottle in the shader
const TAG_CLEAN = [1, 0, 0]; // clean paint: no noise

// A ground colour at depth z: the base colour faded toward the haze, with a
// slow smooth variation along the road (never the hard alternating bands
// the 2D renderer used — those read as stripes).
function groundCol(stage, cam, hex, z) {
  const f = hazeT(cam, z);
  const c = mixRgb(hexRgb(hex), hexRgb(stage.haze), f);
  const v = 1 + 0.035 * Math.sin(z * 0.33) + 0.025 * Math.sin(z * 0.11 + 2.1);
  return [c[0] * v, c[1] * v, c[2] * v];
}

function fadeCol(stage, cam, hex, z) {
  return mixRgb(hexRgb(hex), hexRgb(stage.haze), hazeT(cam, z));
}

// Emit the ground: fields either side of the road, the road itself with
// wheel ruts, stones, tufts, dirt patches, lane dashes and edge lines.
// Every band follows the road centre at its own depth, so the road bends.
// Small features sit a few centimetres above the surface so the depth
// buffer keeps them visible instead of z-fighting the ground.
export function drawGround(list, cam, stage, turkeyZ) {
  const zNear = Math.max(0, Math.floor(turkeyZ - 9));
  const zFar = turkeyZ + 132;
  const step = 4;
  const rutCol = mixHex(stage.road, '#6b4423', 0.35);
  for (let z = zFar; z > zNear; z -= step) {
    const band = Math.floor(z / step) % 2 === 0;
    const z0 = z - step;
    const z1 = z;
    const c0 = roadCenterAt(z0);
    const c1 = roadCenterAt(z1);
    const cm = roadCenterAt((z0 + z1) / 2);
    // Fields, left and right.
    quad4(list,
      [c0 - FIELD_EDGE, 0, z0], [c0 - ROAD_HALF, 0, z0], [c1 - ROAD_HALF, 0, z1], [c1 - FIELD_EDGE, 0, z1], UP,
      groundCol(stage, cam, stage.field, z0), groundCol(stage, cam, stage.field, z0),
      groundCol(stage, cam, stage.field, z1), groundCol(stage, cam, stage.field, z1), TAG_GROUND);
    quad4(list,
      [c0 + ROAD_HALF, 0, z0], [c0 + FIELD_EDGE, 0, z0], [c1 + FIELD_EDGE, 0, z1], [c1 + ROAD_HALF, 0, z1], UP,
      groundCol(stage, cam, stage.field, z0), groundCol(stage, cam, stage.field, z0),
      groundCol(stage, cam, stage.field, z1), groundCol(stage, cam, stage.field, z1), TAG_GROUND);
    // Road, split in two halves so the centre reads slightly lighter than
    // the edges (a crowned dirt road catching the sun).
    const rc = (zz, edge) => {
      const c = groundCol(stage, cam, stage.road, zz);
      const m = edge ? 0.94 : 1.05;
      return [c[0] * m, c[1] * m, c[2] * m];
    };
    quad4(list,
      [c0 - ROAD_HALF, 0, z0], [cm, 0, z0], [cm, 0, z1], [c1 - ROAD_HALF, 0, z1], UP,
      rc(z0, true), rc(z0, false), rc(z1, false), rc(z1, true), TAG_GROUND);
    quad4(list,
      [cm, 0, z0], [c0 + ROAD_HALF, 0, z0], [c1 + ROAD_HALF, 0, z1], [cm, 0, z1], UP,
      rc(z0, false), rc(z0, true), rc(z1, true), rc(z1, false), TAG_GROUND);
    // Wheel ruts: two darker worn strips where cart wheels run.
    const rut = (zz) => groundCol(stage, cam, rutCol, zz);
    quad4(list,
      [c0 - 1.15, 0.015, z0], [c0 - 0.75, 0.015, z0], [c1 - 0.75, 0.015, z1], [c1 - 1.15, 0.015, z1], UP,
      rut(z0), rut(z0), rut(z1), rut(z1), TAG_GROUND);
    quad4(list,
      [c0 + 0.75, 0.015, z0], [c0 + 1.15, 0.015, z0], [c1 + 1.15, 0.015, z1], [c1 + 0.75, 0.015, z1], UP,
      rut(z0), rut(z0), rut(z1), rut(z1), TAG_GROUND);
    // Stones in the dirt, placed by a hash of the band so they never flicker.
    const h = hash1(Math.floor(z / step));
    if (h > 0.45) {
      const sx = cm - 2.6 + h * 5.2;
      const sc = groundCol(stage, cam, mixHex(stage.road, '#4a3421', 0.3), z0 + 1.2);
      quad(list, [sx - 0.07, 0.02, z0 + 1.2], [sx + 0.07, 0.02, z0 + 1.2], [sx + 0.07, 0.02, z0 + 1.35], [sx - 0.07, 0.02, z0 + 1.35], UP, sc, TAG_GROUND);
    }
    if (h > 0.8) {
      const sx = cm - 2.2 + hash1(Math.floor(z / step) + 7) * 4.4;
      const sc = groundCol(stage, cam, mixHex(stage.road, '#e8d5a8', 0.25), z0 + 2.6);
      quad(list, [sx - 0.05, 0.02, z0 + 2.6], [sx + 0.05, 0.02, z0 + 2.6], [sx + 0.05, 0.02, z0 + 2.72], [sx - 0.05, 0.02, z0 + 2.72], UP, sc, TAG_GROUND);
    }
    // Grass tufts along both road edges.
    const g1 = hash1(Math.floor(z / step) + 31);
    if (g1 > 0.35) {
      const gx = cm + (g1 > 0.67 ? 1 : -1) * (ROAD_HALF + 0.5 + hash1(Math.floor(z / step) + 53) * 1.2);
      const gc = groundCol(stage, cam, mixHex(stage.field, '#2e5d23', 0.45), z0 + 0.8);
      quad(list, [gx - 0.14, 0.02, z0 + 0.8], [gx + 0.14, 0.02, z0 + 0.8], [gx + 0.14, 0.02, z0 + 2.2], [gx - 0.14, 0.02, z0 + 2.2], UP, gc, TAG_GROUND);
    }
    // Dirt patches: two layered quads (a wide faint one, a smaller
    // slightly darker one inside) so the edge reads as worn dirt, never
    // as a hard-edged dark slab. Hash-placed so they never flicker.
    const dp = hash1(Math.floor(z / step) + 91);
    if (dp > 0.68) {
      const px = cm - 2.2 + hash1(Math.floor(z / step) + 97) * 4.4;
      const pw = 0.35 + hash1(Math.floor(z / step) + 103) * 0.55;
      const pc1 = groundCol(stage, cam, mixHex(stage.road, '#5a3d22', 0.12), z0 + 0.8);
      const pc2 = groundCol(stage, cam, mixHex(stage.road, '#5a3d22', 0.18), z0 + 1.1);
      quad(list, [px - pw, 0.012, z0 + 0.8], [px + pw, 0.012, z0 + 0.8], [px + pw, 0.012, z0 + 2.2], [px - pw, 0.012, z0 + 2.2], UP, pc1, TAG_GROUND);
      quad(list, [px - pw * 0.55, 0.015, z0 + 1.1], [px + pw * 0.55, 0.015, z0 + 1.1], [px + pw * 0.55, 0.015, z0 + 2.0], [px - pw * 0.55, 0.015, z0 + 2.0], UP, pc2, TAG_GROUND);
    }
    if (dp > 0.88) {
      const px2 = cm - 2.0 + hash1(Math.floor(z / step) + 113) * 4.0;
      const pc = groundCol(stage, cam, mixHex(stage.road, '#e8d5a8', 0.18), z0 + 2.0);
      quad(list, [px2 - 0.3, 0.012, z0 + 2.0], [px2 + 0.3, 0.012, z0 + 2.0], [px2 + 0.3, 0.012, z0 + 3.0], [px2 - 0.3, 0.012, z0 + 3.0], UP, pc, TAG_GROUND);
    }
    // A grass patch in the field, darker than its band.
    const fp = hash1(Math.floor(z / step) + 127);
    if (fp > 0.68) {
      const fx = cm + (fp > 0.84 ? 1 : -1) * (ROAD_HALF + 3 + hash1(Math.floor(z / step) + 131) * 18);
      const fc = groundCol(stage, cam, mixHex(stage.field, '#2e5d23', 0.18), z0 + 0.6);
      quad(list, [fx - 0.9, 0.012, z0 + 0.6], [fx + 0.9, 0.012, z0 + 0.6], [fx + 0.9, 0.012, z0 + 3.0], [fx - 0.9, 0.012, z0 + 3.0], UP, fc, TAG_GROUND);
    }
    // Lane dashes on the two lane borders — earth brown, clearly darker
    // than the road surface so they read as BROWN lane markers, never
    // white/cream (v4.8, '#7a4a1f'). Only on alternating bands: a dashed line.
    if (band) {
      const dc = fadeCol(stage, cam, '#7a4a1f', (z0 + z1) / 2);
      quad(list, [c0 - 1.28, 0.03, z0], [c0 - 1.12, 0.03, z0], [c1 - 1.12, 0.03, z1], [c1 - 1.28, 0.03, z1], UP, dc, TAG_CLEAN);
      quad(list, [c0 + 1.12, 0.03, z0], [c0 + 1.28, 0.03, z0], [c1 + 1.28, 0.03, z1], [c1 + 1.12, 0.03, z1], UP, dc, TAG_CLEAN);
    }
    // Road edge lines, drawn per band so they follow the bends — dark
    // brown, the outer border of the dirt road.
    const ec = fadeCol(stage, cam, '#5f3d1e', (z0 + z1) / 2);
    quad(list, [c0 - ROAD_HALF - 0.045, 0.04, z0], [c0 - ROAD_HALF + 0.045, 0.04, z0], [c1 - ROAD_HALF + 0.045, 0.04, z1], [c1 - ROAD_HALF - 0.045, 0.04, z1], UP, ec, TAG_CLEAN);
    quad(list, [c0 + ROAD_HALF - 0.045, 0.04, z0], [c0 + ROAD_HALF + 0.045, 0.04, z0], [c1 + ROAD_HALF + 0.045, 0.04, z1], [c1 + ROAD_HALF - 0.045, 0.04, z1], UP, ec, TAG_CLEAN);
  }
}

// Chunky wooden fences along both road edges: two thick rails and posts
// every 5 m, all following the road bends, so the fences read clearly in
// every shot as the visual border of the road. Rails weather differently
// per segment (grey-brown variation) and fade toward the haze with distance.
export function drawFences(list, cam, turkeyZ, stage) {
  const zNear = Math.max(0, Math.floor(turkeyZ - 9));
  const zFar = turkeyZ + 130;
  const seg = 5;
  const shadeLen = Math.hypot(stage.shade.dx, stage.shade.dz);
  const rot = Math.atan2(stage.shade.dz, stage.shade.dx);
  for (let z = zFar; z > zNear; z -= seg) {
    const z0 = Math.max(zNear, z - seg);
    const z1 = z;
    const c0 = roadCenterAt(z0);
    const c1 = roadCenterAt(z1);
    const fade = hazeT(cam, z1);
    const wob = hash1(Math.floor(z / seg));
    const railCol = mixRgb(mixRgb(hexRgb('#8a5f38'), hexRgb('#6e6a58'), wob * 0.6), hexRgb(stage.haze), fade);
    const postCol = mixRgb(mixRgb(hexRgb('#7a5230'), hexRgb('#5e5248'), wob * 0.5), hexRgb(stage.haze), fade);
    const capCol = mixRgb(hexRgb('#5e3d22'), hexRgb(stage.haze), fade);
    for (const side of [-1, 1]) {
      const x0 = c0 + side * 4.4;
      const x1 = c1 + side * 4.4;
      // Two rails.
      beam(list, x0, 0.55, z0, x1, 0.55, z1, 0.11, railCol, TAG_CLEAN);
      beam(list, x0, 0.98, z0, x1, 0.98, z1, 0.11, railCol, TAG_CLEAN);
      // Post at the near end of the segment, with a cap and a soft shadow.
      beam(list, x0, 0, z0, x0, 1.12, z0, 0.15, postCol, TAG_CLEAN);
      sphere(list, x0, 1.16, z0, 0.11, 0.11, 0.11, capCol, capCol, 6, 8, TAG_CLEAN);
      shadowFan(list, x0 + stage.shade.dx * 0.35, z0 + stage.shade.dz * 0.35,
        0.28 + shadeLen * 0.7 * 0.55, 0.2, rot, 0.22, 0.02);
    }
  }
}

// One tree: trunk and a three-ball canopy, apples in the orchard stage.
// The tree stands at its offset from the road centre, so it follows bends.
// The canopy is three smooth-shaded spheres (Lambert + a top-to-bottom
// colour blend), distant trees fade toward the haze, and every tree casts
// a soft shadow away from the sun.
export function drawTree(list, cam, tree, stage) {
  const wx = roadCenterAt(tree.z) + tree.xOff;
  const fade = hazeT(cam, tree.z);
  const haze = hexRgb(stage.haze);
  const shadeLen = Math.hypot(stage.shade.dx, stage.shade.dz);
  const rot = Math.atan2(stage.shade.dz, stage.shade.dx);
  shadowFan(list, wx + stage.shade.dx * 0.5, tree.z + stage.shade.dz * 0.5,
    1.1 * tree.size + shadeLen * 0.55, 0.8 * tree.size, rot, 0.28, 0.02);
  // Trunk, shaded on the side away from the sun by the Lambert term.
  const trunkCol = mixRgb(hexRgb('#6b4423'), haze, fade);
  cylinder(list, wx, 0, tree.z, 0.13 * tree.size, 0.09 * tree.size, 0.85 * tree.size, trunkCol, trunkCol, 8, TAG_CLEAN);
  // Canopy: dark base, mid tone, sunlit highlight — the sphere's own
  // top-to-bottom colour blend plus Lambert do the shading.
  const cy = 0.85 + tree.size * 0.55;
  const r = tree.size * 0.85;
  const treeCol = mixRgb(hexRgb(stage.tree), haze, fade);
  const treeAlt = mixRgb(hexRgb(stage.treeAlt), haze, fade);
  const hiCol = mixRgb(hexRgb('#cfe08a'), haze, fade);
  sphere(list, wx, cy, tree.z, r, r, r, treeAlt, treeCol, 8, 12, TAG_CLEAN);
  sphere(list, wx - r * 0.7, cy + r * 0.35, tree.z, r * 0.7, r * 0.7, r * 0.7, treeAlt, treeCol, 6, 10, TAG_CLEAN);
  sphere(list, wx + r * 0.7, cy + r * 0.35, tree.z, r * 0.7, r * 0.7, r * 0.7, treeAlt, treeCol, 6, 10, TAG_CLEAN);
  sphere(list, wx - r * 0.35, cy + r * 0.55, tree.z, r * 0.28, r * 0.28, r * 0.28, hiCol, hiCol, 6, 8, TAG_CLEAN);
  // Apples, on the camera-facing side of the canopy.
  if (tree.apple) {
    const apCol = mixRgb(hexRgb('#d23b2e'), haze, fade);
    for (let i = 0; i < 4; i++) {
      const a = tree.seed * 6.28 + i * 1.7;
      sphere(list, wx + Math.cos(a) * r * 0.6, cy - Math.sin(a) * r * 0.45, tree.z - r * 0.55,
        0.07, 0.07, 0.07, apCol, apCol, 6, 8, TAG_CLEAN);
    }
  }
}

// A barn: red box with a white-trimmed door and a pitched roof, wooden
// plank lines, a shaded side and a soft shadow. Distant barns fade to haze.
export function drawBarn(list, cam, barn, stage) {
  const wx = roadCenterAt(barn.z) + barn.xOff;
  const fade = hazeT(cam, barn.z);
  const haze = hexRgb(stage.haze);
  const shadeLen = Math.hypot(stage.shade.dx * 1.4, stage.shade.dz * 1.4);
  const rot = Math.atan2(stage.shade.dz, stage.shade.dx);
  shadowFan(list, wx + stage.shade.dx * 0.7, barn.z + stage.shade.dz * 0.7,
    barn.w * 0.7 + shadeLen * 0.55, barn.d * 0.4, rot, 0.3, 0.02);
  const body = mixRgb(hexRgb('#a63a2a'), haze, fade);
  const bodyDark = mixRgb(hexRgb('#7c2d1e'), haze, fade);
  const roofCol = mixRgb(hexRgb('#5e2f22'), haze, fade);
  const trimCol = mixRgb(hexRgb('#f5e9c8'), haze, fade);
  const w = barn.w;
  const h = barn.h;
  const d = barn.d;
  const z0 = barn.z - d / 2;
  const z1 = barn.z + d / 2;
  // Body.
  box(list, wx, h / 2, barn.z, w, h, d, { top: bodyDark, side: bodyDark, front: body }, TAG_CLEAN);
  // Roof: a gable prism — two sloped quads and two gable triangles.
  const y0 = h;
  const yR = h + h * 0.55;
  const x0 = wx - w * 0.58;
  const x1 = wx + w * 0.58;
  const nL = [-0.55 * h, 0.58 * w, 0];
  const nR = [0.55 * h, 0.58 * w, 0];
  const nl = Math.hypot(nL[0], nL[1]) || 1;
  const nr = Math.hypot(nR[0], nR[1]) || 1;
  const nLv = [nL[0] / nl, nL[1] / nl, 0];
  const nRv = [nR[0] / nr, nR[1] / nr, 0];
  quad(list, [x0, y0, z0], [x0, y0, z1], [wx, yR, z1], [wx, yR, z0], nLv, roofCol, TAG_CLEAN);
  quad(list, [x1, y0, z1], [x1, y0, z0], [wx, yR, z0], [wx, yR, z1], nRv, roofCol, TAG_CLEAN);
  tri(list, [x0, y0, z0], [wx, yR, z0], [x1, y0, z0], [0, 0, -1], [0, 0, -1], [0, 0, -1], bodyDark, bodyDark, bodyDark, TAG_CLEAN);
  tri(list, [x1, y0, z1], [wx, yR, z1], [x0, y0, z1], [0, 0, 1], [0, 0, 1], [0, 0, 1], bodyDark, bodyDark, bodyDark, TAG_CLEAN);
  // Door with white cross trim, slightly in front of the front face.
  const dz = z0 - 0.02;
  const dw = w * 0.28;
  const dx0 = wx - dw / 2;
  const dx1 = wx + dw / 2;
  const dy0 = h * 0.45;
  const dy1 = h;
  quad(list, [dx0, dy0, dz], [dx1, dy0, dz], [dx1, dy1, dz], [dx0, dy1, dz], [0, 0, -1], bodyDark, TAG_CLEAN);
  const tz = dz - 0.01;
  // Trim frame: four thin quads around the door.
  quad(list, [dx0 - 0.03, dy0, tz], [dx1 + 0.03, dy0, tz], [dx1 + 0.03, dy0 + 0.05, tz], [dx0 - 0.03, dy0 + 0.05, tz], [0, 0, -1], trimCol, TAG_CLEAN);
  quad(list, [dx0 - 0.03, dy1 - 0.05, tz], [dx1 + 0.03, dy1 - 0.05, tz], [dx1 + 0.03, dy1, tz], [dx0 - 0.03, dy1, tz], [0, 0, -1], trimCol, TAG_CLEAN);
  quad(list, [dx0 - 0.03, dy0, tz], [dx0 + 0.02, dy0, tz], [dx0 + 0.02, dy1, tz], [dx0 - 0.03, dy1, tz], [0, 0, -1], trimCol, TAG_CLEAN);
  quad(list, [dx1 - 0.02, dy0, tz], [dx1 + 0.03, dy0, tz], [dx1 + 0.03, dy1, tz], [dx1 - 0.02, dy1, tz], [0, 0, -1], trimCol, TAG_CLEAN);
  // Cross braces on the door.
  beam(list, dx0, dy0, tz, dx1, dy1, tz, 0.05, trimCol, TAG_CLEAN);
  beam(list, dx1, dy0, tz, dx0, dy1, tz, 0.05, trimCol, TAG_CLEAN);
  // Plank lines across the front face.
  for (let i = 1; i < 5; i++) {
    const py = (h * i) / 5;
    quad(list, [wx - w / 2, py - 0.01, dz], [wx + w / 2, py - 0.01, dz], [wx + w / 2, py + 0.01, dz], [wx - w / 2, py + 0.01, dz], [0, 0, -1], bodyDark, TAG_CLEAN);
  }
}

// A windmill in the distance: a tapering tower and four blades turning
// slowly with time. A far landmark that gives the road depth.
export function drawWindmill(list, cam, mill, stage, time) {
  const wx = roadCenterAt(mill.z) + mill.xOff;
  const fade = hazeT(cam, mill.z);
  const haze = hexRgb(stage.haze);
  const shadeLen = Math.hypot(stage.shade.dx * 1.6, stage.shade.dz * 1.6);
  const rot = Math.atan2(stage.shade.dz, stage.shade.dx);
  shadowFan(list, wx + stage.shade.dx * 0.8, mill.z + stage.shade.dz * 0.8,
    2.2 + shadeLen * 0.55, 1.4, rot, 0.25, 0.02);
  const towerCol = mixRgb(hexRgb('#c9b18a'), haze, fade);
  const capCol = mixRgb(hexRgb('#8a5f38'), haze, fade);
  const bladeCol = mixRgb(hexRgb('#f5f0e6'), haze, fade);
  const sailCol = mixRgb(hexRgb('#e8dcc0'), haze, fade);
  const hubCol = mixRgb(hexRgb('#6b4423'), haze, fade);
  // Tower: a tapered box, 2.2 m at the base, 0.98 m at the top, 11.2 m tall.
  frustum(list, wx, 0, mill.z, 2.2, 0.98, 11.2, 2.2, 0.98, { top: towerCol, side: towerCol, front: towerCol }, TAG_CLEAN);
  // Cap.
  pyramid(list, wx, 11.2, mill.z, 1.14, 2.8, 1.14, capCol, TAG_CLEAN);
  // Four blades, turning with time, in the plane just in front of the tower.
  const hubX = wx;
  const hubY = mill.h * 0.82;
  const hubZ = mill.z - 0.6;
  const bladeLen = 3.4;
  const ang0 = time * 0.5 + mill.z;
  for (let i = 0; i < 4; i++) {
    const a = ang0 + (i * Math.PI) / 2;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    beam(list, hubX, hubY, hubZ, hubX + dx * bladeLen, hubY + dy * bladeLen, hubZ, 0.09, bladeCol, TAG_CLEAN);
    // Blade sail: a small triangle trailing the arm.
    const dx2 = Math.cos(a + 0.35);
    const dy2 = Math.sin(a + 0.35);
    tri(list,
      [hubX + dx * 1.87, hubY + dy * 1.87, hubZ],
      [hubX + dx * 3.4, hubY + dy * 3.4, hubZ],
      [hubX + dx2 * 3.06, hubY + dy2 * 3.06, hubZ],
      [0, 0, -1], [0, 0, -1], [0, 0, -1], sailCol, sailCol, sailCol, TAG_CLEAN);
  }
  sphere(list, hubX, hubY, hubZ, 0.16, 0.16, 0.16, hubCol, hubCol, 6, 8, TAG_CLEAN);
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
// (Canvas 2D, unchanged.)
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
