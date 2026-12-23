// Geometry builders: everything a level is made of is produced here as plain
// triangle meshes, used both for collision (physics.js) and for drawing.
import { add, mad, cross, norm, sub, TAU, mul } from './math.js';

// A MeshSet collects triangles per material tag.
export class MeshSet {
  constructor() { this.parts = {}; }
  part(mat) { return this.parts[mat] || (this.parts[mat] = { pos: [], nor: [], uv: [], idx: [], belt: null }); }
  quad(mat, a, b, c, d, na, nb, nc, nd, ua, ub, uc, ud) {
    const p = this.part(mat), i = p.pos.length / 3;
    p.pos.push(...a, ...b, ...c, ...d);
    p.nor.push(...na, ...nb, ...nc, ...nd);
    p.uv.push(...ua, ...ub, ...uc, ...ud);
    p.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  flat(mat, a, b, c, d, uvs = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const n = norm(cross(sub(b, a), sub(c, a)));
    this.quad(mat, a, b, c, d, n, n, n, n, ...uvs);
  }
}

// Profiles are lists of cross-section edges: {m: material, a: [x,y], b: [x,y],
// na, nb: 2D normals, u0, u1}. x is to the right, y is up.
export function slab(w, th = 0.6, top = 'top') {
  const h = w / 2, b = Math.min(0.12, h * 0.4), s = Math.SQRT1_2;
  return [
    { m: top, a: [-h + b, 0], b: [h - b, 0], na: [0, 1], nb: [0, 1], u0: -h + b, u1: h - b },
    { m: 'edge', a: [h - b, 0], b: [h, -b], na: [s * 0.5, 0.86], nb: [1, 0], u0: 0, u1: 0.15 },
    { m: 'edge', a: [h, -b], b: [h, -th], na: [1, 0], nb: [1, 0], u0: 0.15, u1: 1 },
    { m: 'under', a: [h, -th], b: [0, -th - Math.min(0.5, h * 0.3)], na: [0.2, -1], nb: [0, -1], u0: 0, u1: h },
    { m: 'under', a: [0, -th - Math.min(0.5, h * 0.3)], b: [-h, -th], na: [0, -1], nb: [-0.2, -1], u0: h, u1: 2 * h },
    { m: 'edge', a: [-h, -th], b: [-h, -b], na: [-1, 0], nb: [-1, 0], u0: 1, u1: 0.15 },
    { m: 'edge', a: [-h, -b], b: [-h + b, 0], na: [-1, 0], nb: [-s * 0.5, 0.86], u0: 0.15, u1: 0 },
  ];
}
export function halfPipe(w, th = 0.35, top = 'top', deg = 72) {
  const max = (deg * Math.PI) / 180, R = w / 2 / Math.sin(max), n = 12, out = [];
  const pt = (a, r) => [Math.sin(a) * r, R - Math.cos(a) * r];
  for (let i = 0; i < n; i++) {
    const a = -max + (2 * max * i) / n, b = -max + (2 * max * (i + 1)) / n;
    out.push({ m: top, a: pt(a, R), b: pt(b, R), na: [-Math.sin(a), Math.cos(a)], nb: [-Math.sin(b), Math.cos(b)], u0: a * R, u1: b * R });
    out.push({ m: 'edge', a: pt(b, R + th), b: pt(a, R + th), na: [Math.sin(b), -Math.cos(b)], nb: [Math.sin(a), -Math.cos(a)], u0: 0.5, u1: 1 });
  }
  out.push({ m: 'rail', a: pt(max, R), b: pt(max, R + th), na: [Math.cos(max), Math.sin(max)], nb: [Math.cos(max), Math.sin(max)], u0: 0, u1: 1 });
  out.push({ m: 'rail', a: pt(-max, R + th), b: pt(-max, R), na: [-Math.cos(max), Math.sin(max)], nb: [-Math.cos(max), Math.sin(max)], u0: 0, u1: 1 });
  return out;
}
export function railProfile(x, h = 0.5, t = 0.12) {
  const pts = [[t, 0], [t, h * 0.8], [t * 0.6, h], [-t * 0.6, h], [-t, h * 0.8], [-t, 0]], out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], l = Math.hypot(bx - ax, by - ay), n = [(by - ay) / l, -(bx - ax) / l];
    out.push({ m: 'rail', a: [x + bx, by], b: [x + ax, ay], na: n, nb: n, u0: i / 5, u1: (i + 1) / 5 });
  }
  return out;
}

// Sweep a profile (or a function s -> profile) along frames {p, r, u, s}.
export function sweep(ms, frames, profile, caps = true) {
  const at = typeof profile === 'function' ? profile : () => profile;
  const world = (f, v) => add(add(f.p, mul(f.r, v[0])), mul(f.u, v[1]));
  const dir = (f, v) => norm(add(mul(f.r, v[0]), mul(f.u, v[1])));
  let P0 = at(0);
  for (let i = 0; i + 1 < frames.length; i++) {
    const f0 = frames[i], f1 = frames[i + 1], P1 = at((i + 1) / (frames.length - 1));
    for (let k = 0; k < P0.length; k++) {
      const e = P0[k], g = P1[k];
      ms.quad(e.m, world(f0, e.a), world(f0, e.b), world(f1, g.b), world(f1, g.a),
        dir(f0, e.na), dir(f0, e.nb), dir(f1, g.nb), dir(f1, g.na),
        [e.u0, f0.s], [e.u1, f0.s], [g.u1, f1.s], [g.u0, f1.s]);
    }
    P0 = P1;
  }
  if (!caps) return;
  for (const [f, sgn, P] of [[frames[0], -1, at(0)], [frames[frames.length - 1], 1, at(1)]]) {
    const n = mul(norm(cross(f.u, f.r)), sgn); // forward = up x right
    const c = P.reduce((m, e) => [m[0] + e.a[0] / P.length, m[1] + e.a[1] / P.length], [0, 0]);
    const part = ms.part('edge');
    if (P.length > 20) { // half-pipe: close the ring between inner and outer arc
      for (let i = 0; i + 1 < P.length - 2; i += 2) {
        const q = [P[i].a, P[i].b, P[i + 1].a, P[i + 1].b].map((v) => world(f, v));
        if (sgn > 0) q.reverse();
        ms.quad('edge', ...q, n, n, n, n, [0, 0], [1, 0], [1, 1], [0, 1]);
      }
      continue;
    }
    for (const e of P) {
      const i = part.pos.length / 3;
      const tri = sgn > 0 ? [c, e.a, e.b] : [c, e.b, e.a];
      for (const v of tri) { part.pos.push(...world(f, v)); part.nor.push(...n); part.uv.push(v[0], -v[1]); }
      part.idx.push(i, i + 1, i + 2);
    }
  }
}

// A box with a "top" face, centred in x/z, its top at y = 0.
export function box(ms, w, h, l, top = 'top', side = 'edge') {
  const x = w / 2, z = l / 2;
  const v = (sx, y, sz) => [sx * x, y, sz * z];
  const uv = (a, b) => [[-a, -b], [a, -b], [a, b], [-a, b]];
  ms.flat(top, v(-1, 0, 1), v(1, 0, 1), v(1, 0, -1), v(-1, 0, -1), uv(x, z));
  ms.flat(side, v(-1, -h, 1), v(1, -h, 1), v(1, 0, 1), v(-1, 0, 1), uv(x, h / 2));
  ms.flat(side, v(1, -h, 1), v(1, -h, -1), v(1, 0, -1), v(1, 0, 1), uv(z, h / 2));
  ms.flat(side, v(1, -h, -1), v(-1, -h, -1), v(-1, 0, -1), v(1, 0, -1), uv(x, h / 2));
  ms.flat(side, v(-1, -h, -1), v(-1, -h, 1), v(-1, 0, 1), v(-1, 0, -1), uv(z, h / 2));
  ms.flat('under', v(-1, -h, -1), v(1, -h, -1), v(1, -h, 1), v(-1, -h, 1), uv(x, z));
}

// Surface of revolution: pts = [[radius, y], ...] from top/centre outwards.
export function lathe(ms, mat, pts, n = 32, c = [0, 0, 0], flat = false) {
  const nrm = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const dr = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = Math.hypot(dr, dy) || 1;
    nrm.push([-dy / l, dr / l]);
  }
  let v = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const A = pts[i], B = pts[i + 1], len = Math.hypot(A[0] - B[0], A[1] - B[1]);
    const sm = (a, b) => (a && b && !flat && a[0] * b[0] + a[1] * b[1] > 0.6 ? norm([a[0] + b[0], a[1] + b[1], 0]) : null);
    const nA = sm(nrm[i - 1], nrm[i]) || nrm[i], nB = sm(nrm[i], nrm[i + 1]) || nrm[i];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU, b = ((k + 1) / n) * TAU;
      const P = (r, y, t) => [c[0] + Math.cos(t) * r, c[1] + y, c[2] + Math.sin(t) * r];
      const N = (m, t) => [Math.cos(t) * m[0], m[1], Math.sin(t) * m[0]];
      const planar = Math.abs(nrm[i][1]) > 0.7;
      const U = (r, t, w) => (planar ? [Math.cos(t) * r, Math.sin(t) * r] : [(t / TAU) * Math.max(4, Math.round(r * TAU / 2) * 2), w]);
      ms.quad(mat[i] && Array.isArray(mat) ? mat[i] : mat, P(A[0], A[1], a), P(A[0], A[1], b), P(B[0], B[1], b), P(B[0], B[1], a),
        N(nA, a), N(nA, b), N(nB, b), N(nB, a), U(A[0], a, v), U(A[0], b, v), U(B[0], b, v + len), U(B[0], a, v + len));
    }
    v += len;
  }
}
export function disc(ms, r, h, top = 'top', n = 40, hole = 0) {
  const b = 0.1;
  const pts = [[hole, 0], [r - b, 0], [r, -b], [r, -h], [Math.max(hole, r * 0.4), -h - r * 0.12]];
  const m = [top, 'edge', 'edge', 'under'];
  if (hole) { pts.push([hole, -h], [hole, 0]); m.push('under', 'edge'); } else { pts.push([0, -h - r * 0.12]); m.push('under'); }
  lathe(ms, m, pts, n);
}
export function sphere(ms, mat, r, c = [0, 0, 0], n = 16) {
  const pts = [];
  for (let i = 0; i <= n / 2; i++) { const a = (i / (n / 2)) * Math.PI; pts.push([Math.sin(a) * r, Math.cos(a) * r]); }
  lathe(ms, mat, pts, n, c);
}
export function pillar(ms, mat, r, h, c = [0, 0, 0], n = 20) {
  lathe(ms, mat, [[0, h], [r * 0.85, h], [r, h - r * 0.15], [r, 0]], n, c);
}
// Cylinder lying along z (rolling log), axis at the origin.
export function logZ(ms, mat, r, l, n = 28) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU, b = ((k + 1) / n) * TAU;
    const P = (t, z, q = r) => [Math.cos(t) * q, Math.sin(t) * q, z], N = (t) => [Math.cos(t), Math.sin(t), 0];
    ms.quad(mat, P(a, l / 2), P(b, l / 2), P(b, -l / 2), P(a, -l / 2), N(a), N(b), N(b), N(a), [k / 2, 0], [(k + 1) / 2, 0], [(k + 1) / 2, l], [k / 2, l]);
    for (const s of [1, -1]) {
      const [t0, t1] = s > 0 ? [a, b] : [b, a];
      ms.quad('edge', [0, 0, s * l / 2], P(t0, s * l / 2), P(t1, s * l / 2), [0, 0, s * l / 2], ...Array(4).fill([0, 0, s]), [0, 0], [1, 0], [1, 1], [0, 0]);
    }
  }
}
export function frameLine(p, yaw, l, n = 1) {
  const f = [Math.sin(yaw), 0, -Math.cos(yaw)], r = [Math.cos(yaw), 0, Math.sin(yaw)], out = [];
  for (let i = 0; i <= n; i++) out.push({ p: mad(p, f, (l * i) / n), r, u: [0, 1, 0], s: (l * i) / n });
  return out;
}
