// gl3d.js — a small WebGL renderer for the farm environment of Gobble Dash 3D.
//
// The environment (ground, trees, barns, windmill, fences, ground shadows)
// is built as a triangle list each frame and drawn on an offscreen canvas,
// which the main 2D canvas composites under the characters, HUD and labels.
// The sky, characters, props, light effects and HUD stay Canvas 2D.
//
// Shading is Lambert against a stage sun, with distance fog toward the
// stage haze and a subtle value-noise mottle on terrain, so the farm reads
// as smooth 3D instead of flat coloured shapes. Everything is deterministic:
// the same scene, camera and stage always build the same triangles.
//
// Vertex layout: 12 floats — position(3), normal(3), colour(3),
// misc(3: alpha, emissive, terrain-tag).
import { clamp } from './rng.js';

const VS = [
  'attribute vec3 aP;attribute vec3 aN;attribute vec3 aC;attribute vec3 aM;',
  'uniform mat4 uM;',
  'varying vec3 vN;varying vec3 vC;varying vec3 vM;varying vec3 vW;varying float vD;',
  'void main(){vec4 c=uM*vec4(aP,1.0);gl_Position=c;vD=c.w;vW=aP;vN=aN;vC=aC;vM=aM;}',
].join('\n');

const FS = [
  'precision highp float;',
  'uniform vec3 uSun;uniform vec3 uFog;uniform float uFogFar;',
  'varying vec3 vN;varying vec3 vC;varying vec3 vM;varying vec3 vW;varying float vD;',
  'float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}',
  'float vn(vec2 p){vec2 i=floor(p);vec2 f=fract(p);vec2 u=f*f*(3.0-2.0*f);',
  'return mix(mix(h21(i),h21(i+vec2(1.0,0.0)),u.x),mix(h21(i+vec2(0.0,1.0)),h21(i+vec2(1.0,1.0)),u.x),u.y);}',
  'void main(){',
  'vec3 n=vec3(0.0,1.0,0.0);',
  'if(length(vN)>0.01)n=normalize(vN);',
  'float em=vM.y;float tag=vM.z;',
  'float shade=1.0;',
  'if(em<0.5&&length(vN)>0.01){float dl=max(dot(n,uSun),0.0);shade=0.78+0.30*dl;}',
  'vec3 col=vC*shade;',
  'if(tag>0.5&&em<0.5){float t=vn(vW.xz*0.5)*0.6+vn(vW.xz*0.125+7.3)*0.4;col*=0.95+0.10*t;}',
  'float ft=clamp((vD-uFogFar*0.15)/(uFogFar*0.85),0.0,0.82);',
  'gl_FragColor=vec4(mix(col,uFog,ft),vM.x);}',
].join('\n');

const states = new WeakMap();

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.warn('gl3d shader', gl.getShaderInfoLog(s));
    return null;
  }
  return s;
}

// Create (once per 2D canvas) the offscreen WebGL state. Returns null when
// this browser has no WebGL at all.
export function createGL(ctx, W, H) {
  let st = states.get(ctx);
  if (st) return st;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const gl =
    cv.getContext('webgl2', { antialias: true, alpha: true, depth: true, premultipliedAlpha: true }) ||
    cv.getContext('webgl', { antialias: true, alpha: true, depth: true, premultipliedAlpha: true });
  if (!gl) {
    console.warn('gl3d: no WebGL context');
    states.set(ctx, { gl: null });
    return states.get(ctx);
  }
  const vs = compile(gl, gl.VERTEX_SHADER, VS);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FS);
  if (!vs || !fs) {
    states.set(ctx, { gl: null });
    return states.get(ctx);
  }
  const pr = gl.createProgram();
  gl.attachShader(pr, vs);
  gl.attachShader(pr, fs);
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
    console.warn('gl3d link', gl.getProgramInfoLog(pr));
    states.set(ctx, { gl: null });
    return states.get(ctx);
  }
  gl.useProgram(pr);
  const loc = {};
  for (const n of ['aP', 'aN', 'aC', 'aM']) loc[n] = gl.getAttribLocation(pr, n);
  for (const n of ['uM', 'uSun', 'uFog', 'uFogFar']) loc[n] = gl.getUniformLocation(pr, n);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clearDepth(1);
  gl.disable(gl.CULL_FACE);
  st = { gl, cv, pr, loc, W, H, buf: gl.createBuffer(), M: new Float32Array(16) };
  states.set(ctx, st);
  return st;
}

// A fresh triangle list: opaque triangles (depth-tested) and transparent
// ones (soft shadows, drawn after, without depth testing so they can never
// z-fight the ground they lie on).
export function newList() {
  return { opaque: [], trans: [] };
}

// The projection matrix that reproduces the 2D pinhole camera exactly:
// screen x = cx + (x-camX)*focal/dz, screen y = horizonY + (camY-y)*focal/dz.
// Column-major, for uniformMatrix4fv.
export function projectionMatrix(cam, out) {
  const m = out || new Float32Array(16);
  const fx = cam.focal / (cam.w / 2);
  const fy = cam.focal / (cam.h / 2);
  const near = 0.15;
  const far = 250;
  const A = (far + near) / (far - near);
  const B = (-2 * far * near) / (far - near);
  m[0] = fx; m[1] = 0; m[2] = 0; m[3] = 0;
  m[4] = 0; m[5] = fy; m[6] = 0; m[7] = 0;
  m[8] = 0; m[9] = 0.2; m[10] = A; m[11] = 1;
  m[12] = -fx * cam.camX;
  m[13] = -fy * cam.camY - 0.2 * cam.camZ;
  m[14] = -A * cam.camZ + B;
  m[15] = -cam.camZ;
  return m;
}

// Project a world point through the matrix, in JS, so a probe can check
// the GL projection against the 2D one. Returns screen {sx, sy} or null
// when behind the camera.
export function projectGL(cam, x, y, z) {
  const m = projectionMatrix(cam);
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
  const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
  const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
  if (cw < 0.15) return null;
  const nx = cx / cw;
  const ny = cy / cw;
  return { sx: (nx + 1) * (cam.w / 2), sy: (1 - ny) * (cam.h / 2) };
}

// ---------------------------------------------------------------- colours

export function hexRgb(c) {
  if (c[0] === '#') {
    const p = parseInt(c.slice(1), 16);
    return [(p >> 16) / 255, ((p >> 8) & 255) / 255, (p & 255) / 255];
  }
  // 'rgb(r,g,b)' — what render3d.js mixHex returns. A '#rrggbb' parser
  // turns it into NaN, which WebGL renders black.
  const m = c.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (m) return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
  return [0, 0, 0];
}

// Mix colour a toward b by t (0..1), in 0..1 rgb space.
export function mixRgb(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// ---------------------------------------------------------------- builders

function pushVert(arr, p, n, c, misc) {
  arr.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], misc[0], misc[1], misc[2]);
}

// One triangle, three positions, three normals, three colours, one misc
// triplet shared by the three vertices (alpha, emissive, terrain-tag).
export function tri(list, p1, p2, p3, n1, n2, n3, c1, c2, c3, misc) {
  const a = list.opaque;
  pushVert(a, p1, n1, c1, misc);
  pushVert(a, p2, n2, c2, misc);
  pushVert(a, p3, n3, c3, misc);
}

// A quad (two triangles) with one normal and one colour for all vertices.
export function quad(list, a, b, c, d, n, col, misc) {
  tri(list, a, b, c, n, n, n, col, col, col, misc);
  tri(list, a, c, d, n, n, n, col, col, col, misc);
}

// A quad whose four corners can each carry their own colour (smooth
// gradients across the face, e.g. the ground fading into the haze).
export function quad4(list, a, b, c, d, n, ca, cb, cc, cd, misc) {
  tri(list, a, b, c, n, n, n, ca, cb, cc, misc);
  tri(list, a, c, d, n, n, n, ca, cc, cd, misc);
}

const UP = [0, 1, 0];

// A solid box centred at (cx, cy, cz), width w, height h, depth d.
// colours: { top, side, front } — the top is brightest, the side facing
// away from the sun falls dark through the Lambert term.
export function box(list, cx, cy, cz, w, h, d, cols, misc) {
  const m = misc || [1, 0, 0];
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const y0 = cy - h / 2;
  const y1 = cy + h / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;
  // Top and bottom.
  quad(list, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], UP, cols.top, m);
  quad(list, [x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], [0, -1, 0], cols.side, m);
  // Front (near, -z) and back (+z).
  quad(list, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], cols.front, m);
  quad(list, [x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [0, 0, 1], cols.front, m);
  // Right (+x) and left (-x).
  quad(list, [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], cols.side, m);
  quad(list, [x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [-1, 0, 0], cols.side, m);
}

// A four-sided pyramid (roof cap): base rectangle at y0, apex at y1.
export function pyramid(list, cx, y0, cz, w, h, d, col, misc) {
  const m = misc || [1, 0, 0];
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const z0 = cz - d / 2;
  const z1 = cz + d / 2;
  const apex = [cx, y0 + h, cz];
  const nF = [0, 0.45, -0.89];
  const nB = [0, 0.45, 0.89];
  const nR = [0.89, 0.45, 0];
  const nL = [-0.89, 0.45, 0];
  tri(list, [x0, y0, z0], [x1, y0, z0], apex, nF, nF, nF, col, col, col, m);
  tri(list, [x1, y0, z1], [x0, y0, z1], apex, nB, nB, nB, col, col, col, m);
  tri(list, [x1, y0, z0], [x1, y0, z1], apex, nR, nR, nR, col, col, col, m);
  tri(list, [x0, y0, z1], [x0, y0, z0], apex, nL, nL, nL, col, col, col, m);
}

// A tapered box (frustum): width w0/depth d0 at the bottom, w1/d1 at the
// top, height h. colours { top, side, front } like box().
export function frustum(list, cx, y0, cz, w0, w1, h, d0, d1, cols, misc) {
  const m = misc || [1, 0, 0];
  const xb0 = cx - w0 / 2;
  const xb1 = cx + w0 / 2;
  const xt0 = cx - w1 / 2;
  const xt1 = cx + w1 / 2;
  const zb0 = cz - d0 / 2;
  const zb1 = cz + d0 / 2;
  const zt0 = cz - d1 / 2;
  const zt1 = cz + d1 / 2;
  const y1 = y0 + h;
  quad(list, [xt0, y1, zt0], [xt1, y1, zt0], [xt1, y1, zt1], [xt0, y1, zt1], UP, cols.top, m);
  quad(list, [xb0, y0, zb0], [xb1, y0, zb0], [xt1, y1, zt0], [xt0, y1, zt0], [0, 0.35, -0.94], cols.front, m);
  quad(list, [xb1, y0, zb1], [xb0, y0, zb1], [xt0, y1, zt1], [xt1, y1, zt1], [0, 0.35, 0.94], cols.front, m);
  quad(list, [xb1, y0, zb0], [xb1, y0, zb1], [xt1, y1, zt1], [xt1, y1, zt0], [0.94, 0.35, 0], cols.side, m);
  quad(list, [xb0, y0, zb1], [xb0, y0, zb0], [xt0, y1, zt0], [xt0, y1, zt1], [-0.94, 0.35, 0], cols.side, m);
}

// A square-cross-section beam between two points (fence rails and posts):
// four side faces, ends left open (they hide inside other geometry).
export function beam(list, ax, ay, az, bx, by, bz, w, col, misc) {
  const m = misc || [1, 0, 0];
  let dx = bx - ax;
  let dy = by - ay;
  let dz = bz - az;
  const dl = Math.hypot(dx, dy, dz) || 1;
  dx /= dl; dy /= dl; dz /= dl;
  // u is horizontal and perpendicular to the beam; v = u x d completes
  // the frame (both unit length, so the face normals are outward).
  let ux = -dz;
  let uz = dx;
  const ul = Math.hypot(ux, uz);
  if (ul < 0.01) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
  const u = [ux, 0, uz];
  let vx = -dx * dy;
  let vy = dx * dx + dz * dz;
  let vz = -dz * dy;
  const vl = Math.hypot(vx, vy, vz) || 1;
  const v = [vx / vl, vy / vl, vz / vl];
  const hw = w / 2;
  const a = [ax, ay, az];
  const b = [bx, by, bz];
  const off = (p, s1, s2) => [p[0] + u[0] * s1 + v[0] * s2, p[1] + u[1] * s1 + v[1] * s2, p[2] + u[2] * s1 + v[2] * s2];
  quad(list, off(a, hw, hw), off(b, hw, hw), off(b, hw, -hw), off(a, hw, -hw), u, col, m);
  quad(list, off(a, -hw, -hw), off(b, -hw, -hw), off(b, -hw, hw), off(a, -hw, hw), [-u[0], -u[1], -u[2]], col, m);
  quad(list, off(a, hw, hw), off(a, -hw, hw), off(b, -hw, hw), off(b, hw, hw), v, col, m);
  quad(list, off(a, -hw, -hw), off(a, hw, -hw), off(b, hw, -hw), off(b, -hw, -hw), [-v[0], -v[1], -v[2]], col, m);
}

// A tapered cylinder (tower, trunk): radius r0 at the bottom, r1 at the top.
export function cylinder(list, cx, y0, cz, r0, r1, h, colTop, colBottom, segs, misc) {
  const m = misc || [1, 0, 0];
  const n = segs || 10;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const x0b = cx + Math.cos(a0) * r0;
    const z0b = cz + Math.sin(a0) * r0;
    const x1b = cx + Math.cos(a1) * r0;
    const z1b = cz + Math.sin(a1) * r0;
    const x0t = cx + Math.cos(a0) * r1;
    const z0t = cz + Math.sin(a0) * r1;
    const x1t = cx + Math.cos(a1) * r1;
    const z1t = cz + Math.sin(a1) * r1;
    const na = [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)];
    quad(list, [x0b, y0, z0b], [x1b, y0, z1b], [x1t, y0 + h, z1t], [x0t, y0 + h, z0t], na, colBottom, m);
  }
  // Top cap.
  const ct = [cx, y0 + h, cz];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    tri(
      list,
      ct,
      [cx + Math.cos(a0) * r1, y0 + h, cz + Math.sin(a0) * r1],
      [cx + Math.cos(a1) * r1, y0 + h, cz + Math.sin(a1) * r1],
      UP, UP, UP, colTop, colTop, colTop, m,
    );
  }
}

// A sphere (ellipsoid) with smooth normals: the colour blends from
// colBottom at the south pole to colTop at the north pole, and the Lambert
// term adds the sun-side light on top. latSegs x lonSegs grid.
export function sphere(list, cx, cy, cz, rx, ry, rz, colTop, colBottom, latSegs, lonSegs, misc) {
  const m = misc || [1, 0, 0];
  const la = Math.max(4, latSegs || 8);
  const lo = Math.max(6, lonSegs || 12);
  const pt = (i, j) => {
    const th = (i / la) * Math.PI; // 0 = north pole
    const ph = (j / lo) * Math.PI * 2;
    const sx = Math.sin(th) * Math.cos(ph);
    const sy = Math.cos(th);
    const sz = Math.sin(th) * Math.sin(ph);
    const p = [cx + sx * rx, cy + sy * ry, cz + sz * rz];
    // Normal of the ellipsoid at this point (gradient of x²/rx² + ...).
    let n = [sx / rx, sy / ry, sz / rz];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / l, n[1] / l, n[2] / l];
    const t = clamp((sy + 1) / 2, 0, 1);
    const c = mixRgb(colBottom, colTop, t);
    return { p, n, c };
  };
  for (let i = 0; i < la; i++) {
    for (let j = 0; j < lo; j++) {
      const a = pt(i, j);
      const b = pt(i, j + 1);
      const c = pt(i + 1, j + 1);
      const d = pt(i + 1, j);
      tri(list, a.p, b.p, c.p, a.n, b.n, c.n, a.c, b.c, c.c, m);
      tri(list, a.p, c.p, d.p, a.n, c.n, d.n, a.c, c.c, d.c, m);
    }
  }
}

// A soft shadow: a flat fan on the ground whose alpha fades from the centre
// to the rim, so the edge never reads as a hard sticker. The fan is pushed
// into the transparent list (drawn after the opaque pass, no depth test).
// rx/rz are the half-extents in metres; rot rotates it along the sun.
export function shadowFan(list, cx, cz, rx, rz, rot, alpha, y) {
  const a = list.trans;
  const segs = 16;
  const centre = [cx, y, cz];
  const n = UP;
  const miscC = [alpha, 0, 0];
  const miscR = [0, 0, 0];
  const black = [0, 0, 0];
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const rim = [];
  for (let i = 0; i <= segs; i++) {
    const t = (i / segs) * Math.PI * 2;
    const lx = Math.cos(t) * rx;
    const lz = Math.sin(t) * rz;
    rim.push([cx + lx * cos - lz * sin, y, cz + lx * sin + lz * cos]);
  }
  for (let i = 0; i < segs; i++) {
    // Centre and rim vertices carry different alphas in the misc triplet.
    a.push(
      centre[0], centre[1], centre[2], n[0], n[1], n[2], black[0], black[1], black[2], miscC[0], miscC[1], miscC[2],
      rim[i][0], rim[i][1], rim[i][2], n[0], n[1], n[2], black[0], black[1], black[2], miscR[0], miscR[1], miscR[2],
      rim[i + 1][0], rim[i + 1][1], rim[i + 1][2], n[0], n[1], n[2], black[0], black[1], black[2], miscR[0], miscR[1], miscR[2],
    );
  }
}

// ---------------------------------------------------------------- render

function upload(gl, loc, buf, data) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
  const stride = 12 * 4;
  const attrs = [
    [loc.aP, 3, 0],
    [loc.aN, 3, 3 * 4],
    [loc.aC, 3, 6 * 4],
    [loc.aM, 3, 9 * 4],
  ];
  for (const [l, size, off] of attrs) {
    if (l < 0) continue;
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, size, gl.FLOAT, false, stride, off);
  }
}

function drawList(st, data) {
  const { gl, loc } = st;
  if (data.length === 0) return;
  upload(gl, loc, st.buf, data);
  gl.drawArrays(gl.TRIANGLES, 0, data.length / 12);
}

// Render one frame's triangle lists onto the offscreen canvas and return
// it, so the caller can composite it onto the main 2D canvas. cam is the
// 2D camera (makeCamera), stage the current stage (sun, haze, shade).
export function renderGL(st, list, cam, stage) {
  const { gl, loc } = st;
  if (!gl) return null;
  // Sun direction: opposite the shadow offset, raised by how short the
  // shadow is (short shadow = high sun, long shadow = low sun).
  const dx = stage.shade.dx;
  const dz = stage.shade.dz;
  const len = Math.hypot(dx, dz);
  const sunY = clamp(1.6 - len * 0.45, 0.35, 1.6);
  let sl = Math.hypot(-dx, sunY, -dz) || 1;
  const sun = [-dx / sl, sunY / sl, -dz / sl];
  projectionMatrix(cam, st.M);
  gl.viewport(0, 0, st.W, st.H);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(loc.uM, false, st.M);
  gl.uniform3fv(loc.uSun, sun);
  gl.uniform3fv(loc.uFog, hexRgb(stage.haze));
  gl.uniform1f(loc.uFogFar, 130);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  drawList(st, list.opaque);
  // Soft shadows: blend over the ground, no depth test (they lie on it).
  if (list.trans.length > 0) {
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    drawList(st, list.trans);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  return st.cv;
}
