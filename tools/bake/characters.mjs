// The cast. Characters face +z, stand on y = 0 and are about 1 unit tall.
import { ell, cap, tor, box, cyl, shell, both, minus, grow, hex } from './sdf.mjs';

export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'earL', 'earR', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR', 'tail1', 'tail2', 'tail3'];
export const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', jaw: 'head', earL: 'head', earR: 'head', armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR', legL: 'hips', shinL: 'legL', footL: 'shinL', legR: 'hips', shinR: 'legR', footR: 'shinR', tail1: 'hips', tail2: 'tail1', tail3: 'tail2' };
const J = {
  hips: [0, 0.27, 0], spine: [0, 0.34, 0], chest: [0, 0.43, 0], neck: [0, 0.52, 0], head: [0, 0.56, 0], jaw: [0, 0.62, 0.08],
  earL: [0.17, 0.83, 0], armL: [0.12, 0.47, 0], foreL: [0.215, 0.385, 0.01], handL: [0.3, 0.31, 0.03],
  legL: [0.075, 0.24, 0], shinL: [0.085, 0.14, 0.01], footL: [0.09, 0.055, 0], tail1: [0, 0.26, -0.12], tail2: [0, 0.3, -0.26], tail3: [0, 0.42, -0.34],
};
const mir = (v) => [-v[0], v[1], v[2]];
const c = (h) => (typeof h === 'string' ? hex(h) : h);

class Sculpt {
  constructor(joints = {}) {
    this.layers = {}; this.j = { ...J, ...joints }; this.eyes = []; this.extra = {};
    for (const k of Object.keys(this.j)) if (k.endsWith('L')) this.j[k.slice(0, -1) + 'R'] = mir(this.j[k]);
  }
  layer(name, mat = {}) { this.cur = this.layers[name] || (this.layers[name] = { mat, prims: [] }); return this; }
  add(bone, f, col, o = {}) { this.cur.prims.push({ bone, f, c: c(col), k: 0.03, ...o }); return this; }
  sub(f, col, o = {}) { this.cur.prims.push({ op: 'sub', f, c: col && c(col), k: 0.012, ...o }); return this; }
  paint(f, col, o = {}) { this.cur.prims.push({ op: 'paint', f, c: c(col), ...o }); return this; }
  // both sides: fn(side letter, mirror for points, mirror for rotations, sign)
  sym(fn) { fn('L', (x, y, z) => [x, y, z], (x, y, z) => [x, y, z], 1); fn('R', (x, y, z) => [-x, y, z], (x, y, z) => [x, -y, -z], -1); return this; }
  eye(p, r, o = {}) { this.eyes.push({ p, r, iris: '#5a3418', lid: '#7a4a2b', ...o }); return this; }
}

// Shared chibi body: torso, arms with fingers, legs with toes.
function body(s, o) {
  const { fur = 0.6, main, belly = main, hand = main, foot = main, fat = 1, armR = 0.042, legR = 0.055, fingers = 3, toes = 3, handFur = 0, footFur = 0, feet = 1 } = o;
  const j = s.j;
  s.add('hips', ell([0, 0.29, 0], [0.135 * fat, 0.105, 0.115 * fat]), main, { fur, k: 0.05 });
  s.add('spine', ell([0, 0.375, 0.005], [0.13 * fat, 0.1, 0.112 * fat]), main, { fur, k: 0.06 });
  s.add('chest', ell([0, 0.46, 0], [0.118 * Math.sqrt(fat), 0.085, 0.098]), main, { fur, k: 0.06 });
  s.add('neck', cap([0, 0.49, 0], [0, 0.58, 0], 0.075, 0.08), main, { fur, k: 0.05 });
  s.paint(ell([0, 0.35, 0.1 * fat], [0.095 * fat, 0.145, 0.075]), belly, { soft: 0.03 });
  s.sym((S, p, r, sg) => {
    const m = (v) => p(...v), a = j.armL, e = j.foreL, h = j.handL;
    s.add('arm' + S, cap(m(a), m(e), armR * 1.12, armR), main, { fur, k: 0.035 });
    s.add('fore' + S, cap(m(e), m(h), armR, armR * 0.86), main, { fur: fur * 0.8, k: 0.025 });
    if (fingers) {
      const d = [h[0] - e[0], h[1] - e[1], h[2] - e[2]], l = Math.hypot(...d), u = d.map((v) => v / l), at = (t, x, y, z) => m([h[0] + u[0] * t + x, h[1] + u[1] * t + y, h[2] + u[2] * t + z]);
      s.add('hand' + S, ell(at(0.03, 0, 0, 0), [0.046, 0.04, 0.034], r(0, 0, -40)), hand, { fur: handFur, k: 0.02 });
      for (let i = 0; i < fingers; i++) { const w = (i - (fingers - 1) / 2) * 0.031; s.add('hand' + S, cap(at(0.045, w * 0.3, w * 0.3, w), at(0.1, w * 0.45, w * 0.45 - 0.004, w * 1.35), 0.0175, 0.0165), hand, { fur: 0, k: 0.008 }); }
      s.add('hand' + S, cap(at(0.015, -0.004, 0.02, 0.025), at(0.05, -0.012, 0.045, 0.05), 0.0165, 0.0155), hand, { fur: 0, k: 0.01 });
    }
    s.add('leg' + S, cap(m(j.legL), m(j.shinL), legR * 1.25, legR), main, { fur, k: 0.045 });
    s.add('shin' + S, cap(m(j.shinL), m([j.footL[0], j.footL[1] + 0.01, 0]), legR, legR * 0.82), main, { fur: fur * 0.8, k: 0.03 });
    if (feet) {
      s.add('foot' + S, ell(p(0.093, 0.035, 0.035), [0.052, 0.036, 0.078], r(0, 8, 0)), foot, { fur: footFur, k: 0.02 });
      for (let i = 0; i < toes; i++) { const w = (i - (toes - 1) / 2) * 0.034; s.add('foot' + S, ell(p(0.1 + w, 0.027, 0.103 - Math.abs(w) * 0.35), [0.0205, 0.022, 0.026]), foot, { fur: 0, k: 0.008 }); }
    }
  });
}
// A carved grin with teeth and tongue. w: half width, y/z: position, h: opening
function mouth(s, { y, z, w = 0.07, h = 0.018, up = 0.022, back = 0.03, teeth = true, tongue = '#e8707a', inner = '#4a1014', jaw = true, fang = 0 }) {
  up *= 1.75; h *= 1.08;
  const P = [[-w, y + up, z - back], [-w * 0.55, y + up * 0.18, z - back * 0.3], [0, y, z], [w * 0.55, y + up * 0.18, z - back * 0.3], [w, y + up, z - back]];
  for (let i = 0; i < 4; i++) { const r0 = [0.005, h * 0.85, h, h * 0.85, 0.005][i], r1 = [0.005, h * 0.85, h, h * 0.85, 0.005][i + 1]; s.sub(cap(P[i], P[i + 1], r0, r1), inner, { k: 0.009 }); s.sub(cap([P[i][0] * 0.8, P[i][1] - 0.001, P[i][2] - 0.03], [P[i + 1][0] * 0.8, P[i + 1][1] - 0.001, P[i + 1][2] - 0.03], r0, r1), inner, { k: 0.006 }); }
  s.layer('mouth', { rough: 0.25 });
  if (tongue) s.add(jaw ? 'jaw' : 'head', ell([0, y - h * 0.55, z - 0.028], [w * 0.5, h * 0.55, 0.035]), tongue, { k: 0 });
  if (teeth) s.add('head', box([0, y + h * 0.72, z - 0.017], [w * 0.36, h * 0.42, 0.008], 0.005), '#fffdf4', { k: 0 });
  if (fang) for (const x of [-1, 1]) s.add('head', cap([x * w * 0.5, y + h * 0.9, z - 0.012], [x * w * 0.5, y - h * 0.15, z - 0.006], 0.008, 0.002), '#fffdf4', { k: 0 });
}
const flower = (s, bone, p, r, petal, heart = '#ffd23c', out = [0, 0, 1]) => {
  const n = 6, l = Math.hypot(...out), o = out.map((v) => v / l), a = Math.abs(o[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = [a[1] * o[2] - a[2] * o[1], a[2] * o[0] - a[0] * o[2], a[0] * o[1] - a[1] * o[0]], ul = Math.hypot(...u), U = u.map((v) => v / ul), V = [o[1] * U[2] - o[2] * U[1], o[2] * U[0] - o[0] * U[2], o[0] * U[1] - o[1] * U[0]];
  for (let i = 0; i < n; i++) { const t = (i / n) * 6.283, d = [0, 1, 2].map((q) => U[q] * Math.cos(t) + V[q] * Math.sin(t)); s.add(bone, cap(p.map((v, q) => v + d[q] * r * 0.45), p.map((v, q) => v + d[q] * r * 0.95 + o[q] * r * 0.12), r * 0.25, r * 0.32), petal, { k: 0.002, soft: 0.002 }); }
  s.add(bone, ell(p.map((v, q) => v + o[q] * r * 0.15), [r * 0.36, r * 0.36, r * 0.36]), heart, { k: 0.002, soft: 0.002 });
};
function tail(s, pts, r, cols, fur = 0.6) {
  for (let i = 0; i + 1 < pts.length; i++) { const t = (i / (pts.length - 1)) * 3; s.add('tail' + (1 + Math.min(2, Math.floor(t))), cap(pts[i], pts[i + 1], r[i], r[i + 1]), Array.isArray(cols) ? cols[i] : cols, { fur, k: 0.03, soft: 0.015 }); }
}
const vest = (s, name, mat, t, col, o = {}) => { // sweater: the torso and upper arms, a little larger
  s.layer(name, mat);
  const f = o.fat || 1, low = (g) => minus(g, box([0, 0.12, 0], [0.4, o.hem || 0.12, 0.4], 0.01));
  s.add('hips', low(ell([0, 0.29, 0], [0.135 * f + t, 0.105 + t, 0.115 * f + t])), col, { k: 0.05 }).add('spine', ell([0, 0.375, 0.005], [0.13 * f + t, 0.1 + t, 0.112 * f + t]), col, { k: 0.06 }).add('chest', ell([0, 0.46, 0], [0.118 * Math.sqrt(f) + t, 0.085 + t, 0.098 + t]), col, { k: 0.06 });
  s.sym((S, p) => { const j = s.j; s.add('arm' + S, cap(p(...j.armL), p(...j.foreL), 0.047 + t, 0.043 + t), col, { k: 0.03 }); if (o.long) { const h = j.handL, e = j.foreL; s.add('fore' + S, cap(p(...e), p(e[0] + (h[0] - e[0]) * 0.75, e[1] + (h[1] - e[1]) * 0.75, e[2] + (h[2] - e[2]) * 0.75), 0.043 + t, 0.037 + t), col, { k: 0.02 }); s.add('fore' + S, tor(p(e[0] + (h[0] - e[0]) * 0.78, e[1] + (h[1] - e[1]) * 0.78, e[2] + (h[2] - e[2]) * 0.78), 0.036, 0.013, S === 'L' ? [0, 0, 48] : [0, 0, -48]), o.cuff || col, { k: 0.004 }); } });
};

export const CAST = {
  // ------------------------------------------------------------ Bosse, monkey
  bosse(s) {
    const F = '#7b4526', SK = '#efbf92';
    s.layer('body', { fur: 0.034, rough: 0.8 });
    body(s, { main: F, belly: '#c99767', hand: SK, foot: SK, fur: 0.7 });
    s.add('head', ell([0, 0.76, 0], [0.19, 0.175, 0.172]), F, { fur: 0.75, k: 0.04 });
    s.add('head', ell([0, 0.71, 0.03], [0.18, 0.12, 0.15]), F, { fur: 0.7, k: 0.05 });
    s.add('head', cap([0, 0.92, 0.03], [0, 0.985, 0.075], 0.035, 0.008), F, { fur: 1, k: 0.03 }).add('head', cap([0.02, 0.92, 0], [0.045, 0.98, 0.01], 0.03, 0.007), F, { fur: 1, k: 0.03 }).add('head', cap([-0.02, 0.92, 0], [-0.05, 0.965, 0.02], 0.03, 0.007), F, { fur: 1, k: 0.03 });
    s.sym((S, p, r) => {
      s.add('ear' + S, ell(p(0.215, 0.765, -0.005), [0.072, 0.078, 0.03], r(0, 18, 0)), F, { fur: 0.35, k: 0.02 });
      s.sub(ell(p(0.228, 0.765, 0.032), [0.048, 0.053, 0.022], r(0, 18, 0)), null, { k: 0.012 });
      s.paint(ell(p(0.225, 0.765, 0.015), [0.053, 0.058, 0.024], r(0, 18, 0)), '#f3a98c', { soft: 0.008, fur: 0 });
      s.paint(ell(p(0.068, 0.785, 0.15), [0.084, 0.088, 0.075]), SK, { soft: 0.014, fur: 0 });
      s.paint(ell(p(0.125, 0.7, 0.15), [0.036, 0.026, 0.05]), '#f2937c', { soft: 0.045, a: 0.7 });
    });
    s.add('head', ell([0, 0.685, 0.135], [0.118, 0.07, 0.088]), SK, { fur: 0, k: 0.035 });
    s.add('jaw', ell([0, 0.645, 0.125], [0.094, 0.045, 0.078]), SK, { fur: 0, k: 0.03 });
    s.paint(ell([0, 0.675, 0.17], [0.14, 0.085, 0.1]), SK, { soft: 0.012, fur: 0 });
    s.add('head', ell([0, 0.732, 0.208], [0.026, 0.017, 0.02]), '#c9835f', { k: 0.018 });
    s.sym((S, p) => s.sub(ell(p(0.011, 0.728, 0.227), [0.0055, 0.0045, 0.008]), '#5a2c1c', { k: 0.003 }));
    mouth(s, { y: 0.668, z: 0.222, w: 0.085, h: 0.0185, up: 0.026, back: 0.05 });
    s.layer('body');
    tail(s, [[0, 0.26, -0.1], [0, 0.24, -0.19], [0, 0.28, -0.28], [0, 0.38, -0.33], [0, 0.48, -0.3], [0, 0.51, -0.23], [0, 0.46, -0.2]], [0.028, 0.026, 0.024, 0.023, 0.022, 0.022, 0.024], F, 0.5);
    s.eye([0.066, 0.79, 0.142], 0.05, { iris: '#6b3a16', lid: SK });
    s.layer('cloth', { rough: 0.85, cloth: 1 });
    s.add('neck', tor([0, 0.545, 0.005], 0.1, 0.03, [6, 0, 0]), '#d8202c', { k: 0.02 }).add('neck', tor([0, 0.52, 0.01], 0.112, 0.026, [-4, 0, 4]), '#c91824', { k: 0.02 });
    s.add('chest', cap([0.05, 0.535, 0.12], [0.085, 0.43, 0.148], 0.026, 0.036), (p) => (Math.sin(p[1] * 190) > 0.35 && p[1] < 0.48 ? hex('#fff1dc') : hex('#d8202c')), { k: 0.02 });
    s.add('chest', cap([0.03, 0.535, 0.125], [0.02, 0.45, 0.158], 0.024, 0.032), (p) => (Math.sin(p[1] * 190) > 0.35 && p[1] < 0.49 ? hex('#fff1dc') : hex('#b81420')), { k: 0.01 });
    s.layer('leather', { rough: 0.55 });
    s.add('head', both(shell(ell([0, 0.76, 0], [0.197, 0.186, 0.182]), 0.007), box([0, 0.872, 0], [0.3, 0.021, 0.3], 0.006, [-12, 0, 0])), '#4a2a18', { k: 0 });
    s.layer('metal', { rough: 0.22, metal: 1 });
    s.sym((S, p, r) => s.add('head', tor(p(0.06, 0.898, 0.148), 0.046, 0.011, r(52, 14, 0)), '#d9a441', { k: 0 }));
    s.add('head', cap([-0.012, 0.9, 0.162], [0.012, 0.9, 0.162], 0.008), '#d9a441', { k: 0 });
    s.layer('glass', { rough: 0.04, metal: 0.3 });
    s.sym((S, p, r) => s.add('head', ell(p(0.06, 0.898, 0.147), [0.043, 0.013, 0.043], r(52, 14, 0)), '#59c8e8', { k: 0 }));
  },
  // ------------------------------------------------------------ Gunnar, moose
  gunnar(s) {
    const F = '#6a4329', M = '#b18d68';
    s.layer('body', { fur: 0.04, rough: 0.85 });
    body(s, { main: F, belly: '#8a6242', hand: '#3a2a22', foot: '#33241d', fur: 0.8, fat: 1.12, fingers: 2, toes: 2, legR: 0.052 });
    s.add('head', ell([0, 0.79, -0.015], [0.145, 0.15, 0.15]), F, { fur: 0.75, k: 0.05 });
    s.add('head', cap([0, 0.77, 0.06], [0, 0.7, 0.2], 0.105, 0.098), F, { fur: 0.45, k: 0.05, soft: 0.02 });
    s.add('head', ell([0, 0.695, 0.235], [0.112, 0.082, 0.085], [14, 0, 0]), M, { fur: 0.12, k: 0.045, soft: 0.02 });
    s.add('jaw', ell([0, 0.632, 0.195], [0.082, 0.042, 0.085], [10, 0, 0]), M, { fur: 0.15, k: 0.025 });
    s.add('jaw', cap([0, 0.6, 0.12], [0, 0.545, 0.125], 0.034, 0.014), F, { fur: 1, k: 0.03 });
    s.sym((S, p, r) => {
      s.sub(ell(p(0.045, 0.722, 0.308), [0.019, 0.013, 0.022], r(0, 25, -25)), '#2a1712', { k: 0.01 });
      s.add('ear' + S, cap(p(0.12, 0.85, -0.03), p(0.24, 0.865, -0.045), 0.022, 0.012), F, { fur: 0.5, k: 0.03 });
      s.add('ear' + S, ell(p(0.2, 0.862, -0.035), [0.065, 0.034, 0.018], r(10, 0, 8)), F, { fur: 0.4, k: 0.02 });
      s.paint(ell(p(0.2, 0.86, -0.015), [0.05, 0.022, 0.014], r(10, 0, 8)), '#d9a08c', { soft: 0.01, fur: 0.1 });
      s.paint(ell(p(0.07, 0.8, 0.12), [0.045, 0.05, 0.05]), '#8d6544', { soft: 0.03 });
    });
    mouth(s, { y: 0.655, z: 0.3, w: 0.082, h: 0.014, up: 0.024, back: 0.055 });
    s.layer('body');
    s.add('tail1', cap([0, 0.32, -0.13], [0, 0.28, -0.18], 0.03, 0.02), F, { fur: 1, k: 0.03 });
    s.layer('antler', { rough: 0.6 });
    s.sym((S, p, r) => {
      const A = '#e2c293', T = '#f4e3c4', b = p(0.075, 0.9, -0.02), m = p(0.18, 0.96, -0.035);
      s.add('head', cap(b, m, 0.022, 0.024), A, { k: 0.02 });
      s.add('head', ell(p(0.275, 1.01, -0.05), [0.105, 0.062, 0.02], r(-12, 0, 32)), A, { k: 0.03, soft: 0.03 });
      for (const [x0, y0, x1, y1] of [[0.2, 1.0, 0.17, 1.085], [0.25, 1.045, 0.235, 1.15], [0.305, 1.07, 0.315, 1.17], [0.345, 1.055, 0.39, 1.13], [0.35, 1.01, 0.42, 1.045], [0.16, 0.95, 0.15, 1.0]]) s.add('head', cap(p(x0, y0, -0.05), p(x1, y1, -0.02), 0.02, 0.008), T, { k: 0.022, soft: 0.03 });
    });
    s.eye([0.077, 0.82, 0.118], 0.04, { iris: '#3c2413', lid: '#5e3b24', sleepy: 0.18, brow: '#3c2416' });
    const knit = (p) => { const a = Math.atan2(p[0], p[2]) * 9, y = p[1]; if (y > 0.45 && y < 0.475) return hex('#ffcd2e'); if (y > 0.4 && y < 0.44) return (Math.abs(((a / 1.6) % 1 + 1) % 1 - 0.5) * 0.06 + 0.403 < y && y < 0.437) ? hex('#ffffff') : hex('#1f5fae'); if (y > 0.37 && y < 0.388) return hex('#ffcd2e'); return hex('#1f5fae'); };
    vest(s, 'cloth', { rough: 0.95, cloth: 2 }, 0.018, knit, { fat: 1.12, long: true, cuff: '#ffcd2e' });
    s.add('hips', tor([0, 0.255, 0], 0.142, 0.018, [0, 0, 0], [1.02, 0.92]), '#ffcd2e', { k: 0.004, soft: 0.002 });
    s.add('neck', tor([0, 0.535, 0], 0.088, 0.026), '#ffcd2e', { k: 0.004, soft: 0.002 });
  },
  // -------------------------------------------------------------- Signe, fox
  signe(s) {
    const F = '#e8691f', W = '#fff3e2', B = '#2c1a17';
    s.layer('body', { fur: 0.038, rough: 0.78 });
    body(s, { main: F, belly: W, hand: B, foot: B, fur: 0.75, fat: 0.94, armR: 0.037, legR: 0.048 });
    s.sym((S, p) => { s.paint(ell(p(0.27, 0.335, 0.02), [0.06, 0.055, 0.06]), B, { soft: 0.03 }); s.paint(ell(p(0.09, 0.05, 0.03), [0.09, 0.085, 0.13]), B, { soft: 0.04 }); });
    s.add('head', ell([0, 0.755, 0], [0.186, 0.158, 0.162]), F, { fur: 0.7, k: 0.04 });
    s.sym((S, p, r) => {
      s.add('head', cap(p(0.12, 0.71, 0.05), p(0.205, 0.665, 0.03), 0.075, 0.018), W, { fur: 1, k: 0.04, soft: 0.02 });
      s.add('ear' + S, cap(p(0.115, 0.85, -0.01), p(0.185, 1.0, -0.02), 0.066, 0.01), F, { fur: 0.55, k: 0.025 });
      s.sub(cap(p(0.125, 0.86, 0.055), p(0.18, 0.965, 0.03), 0.036, 0.004), null, { k: 0.02 });
      s.paint(cap(p(0.12, 0.85, 0.035), p(0.178, 0.955, 0.012), 0.04, 0.008), '#ffe0cc', { soft: 0.012, fur: 0.7 });
      s.paint(ell(p(0.19, 1.0, -0.02), [0.04, 0.06, 0.04]), B, { soft: 0.03 });
      s.paint(ell(p(0.075, 0.685, 0.17), [0.075, 0.04, 0.1]), W, { soft: 0.02 });
      s.paint(ell(p(0.06, 0.83, 0.17), [0.026, 0.014, 0.05]), W, { soft: 0.015 });
    });
    s.add('head', cap([0, 0.71, 0.1], [0, 0.692, 0.235], 0.075, 0.026), F, { fur: 0.25, k: 0.04 });
    s.add('jaw', cap([0, 0.668, 0.1], [0, 0.66, 0.205], 0.05, 0.02), W, { fur: 0.2, k: 0.02 });
    s.paint(ell([0, 0.655, 0.18], [0.1, 0.034, 0.12]), W, { soft: 0.015 });
    s.add('head', ell([0, 0.713, 0.254], [0.021, 0.016, 0.016]), B, { fur: 0, k: 0.006, soft: 0.002 });
    mouth(s, { y: 0.672, z: 0.222, w: 0.062, h: 0.0125, up: 0.022, back: 0.09, teeth: false, fang: 1 });
    s.layer('body');
    tail(s, [[0, 0.27, -0.1], [0, 0.26, -0.2], [0, 0.32, -0.31], [0, 0.43, -0.37], [0, 0.55, -0.37], [0, 0.63, -0.33]], [0.03, 0.055, 0.082, 0.085, 0.06, 0.012], [F, F, F, F, W], 1);
    s.eye([0.074, 0.775, 0.125], 0.043, { iris: '#3f8a3a', lid: F, lash: 1 });
    s.layer('flowers', { rough: 0.7 });
    s.add('head', tor([0, 0.873, 0.005], 0.142, 0.014, [-6, 0, 0], [1, 0.9]), '#3f8f3a', { k: 0.004 });
    for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283 + 0.28, x = Math.sin(a) * 0.15, z = Math.cos(a) * 0.136; flower(s, 'head', [x, 0.877 + z * 0.1, z], i % 2 ? 0.034 : 0.04, ['#ffffff', '#5a8cff', '#ff6f9f', '#ffffff', '#ffd84a'][i % 5], ['#ffd23c', '#fff1a0', '#ffe27a', '#ffd23c', '#ff9a2a'][i % 5], [x, 0.06, z]); s.add('head', ell([Math.sin(a + 0.28) * 0.15, 0.872 + z * 0.1, Math.cos(a + 0.28) * 0.136], [0.022, 0.01, 0.016], [0, (a * 180) / Math.PI, 20]), '#59b04d', { k: 0.002 }); }
  },
  // ---------------------------------------------------- Lars-Göran, capybara
  lars(s) {
    const F = '#a9743f', D = '#7d5230';
    s.layer('body', { fur: 0.03, rough: 0.85 });
    body(s, { main: F, belly: '#c79560', hand: D, foot: D, fur: 0.7, fat: 1.28, armR: 0.043, legR: 0.056 });
    s.add('head', ell([0, 0.765, -0.02], [0.158, 0.14, 0.15]), F, { fur: 0.6, k: 0.05 });
    s.add('head', box([0, 0.735, 0.13], [0.108, 0.098, 0.115], 0.085, [6, 0, 0]), F, { fur: 0.4, k: 0.06 });
    s.add('jaw', ell([0, 0.655, 0.12], [0.092, 0.05, 0.105]), F, { fur: 0.35, k: 0.04 });
    s.paint(ell([0, 0.74, 0.25], [0.105, 0.085, 0.045]), D, { soft: 0.05, fur: 0.15 });
    s.sym((S, p, r) => {
      s.add('ear' + S, ell(p(0.125, 0.88, -0.055), [0.034, 0.036, 0.018], r(0, 25, -15)), D, { fur: 0.2, k: 0.018 });
      s.sub(ell(p(0.13, 0.882, -0.036), [0.02, 0.022, 0.014], r(0, 25, -15)), '#5e3a28', { k: 0.008 });
      s.sub(ell(p(0.034, 0.775, 0.247), [0.013, 0.01, 0.018], r(0, 20, 20)), '#2c1712', { k: 0.01 });
      s.paint(ell(p(0.115, 0.715, 0.19), [0.03, 0.02, 0.05]), '#e08a62', { soft: 0.045, a: 0.6 });
    });
    mouth(s, { y: 0.678, z: 0.245, w: 0.06, h: 0.0095, up: 0.012, back: 0.03 });
    s.layer('body');
    s.eye([0.097, 0.808, 0.108], 0.036, { iris: '#2f1c10', lid: '#8f5f33', sleepy: 0.45, yaw: 18 });
    s.layer('fruit', { rough: 0.38, peel: 1 });
    s.add('head', ell([0, 0.955, -0.015], [0.066, 0.06, 0.066]), '#ff8d1a', { k: 0 }).sub(ell([0, 1.018, -0.015], [0.014, 0.012, 0.014]), null, { k: 0.02 });
    s.layer('leaf', { rough: 0.5 });
    s.add('head', cap([0, 1.005, -0.015], [0.004, 1.035, -0.018], 0.006, 0.005), '#6b4a22', { k: 0 }).add('head', ell([0.042, 1.036, -0.01], [0.042, 0.006, 0.02], [0, 15, 14]), '#4caf3f', { k: 0.006 });
    s.layer('cloth', { rough: 0.95, cloth: 2 });
    const st = (p) => (Math.abs(p[1] - 0.4) < 0.011 || Math.abs(p[1] - 0.372) < 0.006 ? hex('#2d7fc9') : hex('#fbf7ee'));
    s.add('neck', tor([0, 0.545, -0.005], 0.112, 0.032, [10, 0, 0]), '#fbf7ee', { k: 0.02 });
    s.sym((S, p, r) => s.add('chest', box(p(0.085, 0.44, 0.128), [0.037, 0.1, 0.013], 0.012, r(-10, 14, 0)), st, { k: 0.03 }));
  },
  // -------------------------------------------------------- Doktor Kvack, duck
  kvack(s) {
    const W = '#fffbea', O = '#ff9a1e';
    s.layer('body', { fur: 0.022, rough: 0.7 });
    body(s, { main: W, belly: '#ffffff', foot: O, fur: 0.8, fat: 1.16, fingers: 0, feet: 0, legR: 0.03 });
    s.sym((S, p, r) => {
      const j = s.j;
      s.add('fore' + S, ell(p(0.265, 0.345, 0.005), [0.095, 0.058, 0.024], r(0, 0, -42)), W, { fur: 0.7, k: 0.03 });
      for (let i = 0; i < 3; i++) s.add('hand' + S, cap(p(0.3 - i * 0.022, 0.315 - i * 0.012, 0.01), p(0.385 - i * 0.045, 0.262 - i * 0.02, 0.015), 0.024, 0.014), W, { fur: 0.6, k: 0.012 });
      s.add('shin' + S, cap(p(...j.shinL), p(0.09, 0.03, 0.0), 0.02, 0.018), O, { fur: 0, k: 0.012, soft: 0.004 });
      for (let i = -1; i <= 1; i++) s.add('foot' + S, cap(p(0.092, 0.022, 0), p(0.1 + i * 0.05, 0.014, 0.125 - Math.abs(i) * 0.012), 0.017, 0.014), O, { fur: 0, k: 0.034 });
      s.add('foot' + S, ell(p(0.098, 0.012, 0.07), [0.05, 0.01, 0.055]), O, { fur: 0, k: 0.02 });
    });
    s.add('head', ell([0, 0.77, 0], [0.168, 0.168, 0.158]), W, { fur: 0.7, k: 0.04 });
    s.sym((S, p) => { s.add('head', ell(p(0.095, 0.7, 0.05), [0.075, 0.06, 0.075]), W, { fur: 0.8, k: 0.05 }); s.paint(ell(p(0.13, 0.7, 0.11), [0.03, 0.022, 0.04]), '#ffb59a', { soft: 0.05, a: 0.7 }); });
    for (const [x, z, h] of [[0, 0, 0.09], [0.03, -0.02, 0.06], [-0.03, -0.015, 0.065]]) s.add('head', cap([x, 0.92, z], [x * 2.4, 0.93 + h, z - 0.045], 0.018, 0.007), W, { fur: 0.9, k: 0.02 });
    tail(s, [[0, 0.29, -0.11], [0, 0.32, -0.17], [0, 0.375, -0.2]], [0.06, 0.045, 0.012], W, 1);
    s.layer('beak', { rough: 0.32 });
    s.add('head', ell([0, 0.722, 0.185], [0.074, 0.024, 0.09], [6, 0, 0]), O, { k: 0.02 }).add('head', ell([0, 0.717, 0.255], [0.066, 0.015, 0.036], [-8, 0, 0]), O, { k: 0.025 }).add('head', ell([0, 0.748, 0.145], [0.034, 0.028, 0.05]), O, { k: 0.03 });
    s.sym((S, p) => s.sub(ell(p(0.018, 0.752, 0.183), [0.006, 0.006, 0.012], [0, 0, 0]), '#8f4a08', { k: 0.005 }));
    s.layer('beak2', { rough: 0.35 });
    s.add('jaw', ell([0, 0.68, 0.165], [0.062, 0.014, 0.088], [10, 0, 0]), '#f0820c', { k: 0.01 });
    s.layer('mouth', { rough: 0.25 }).add('jaw', ell([0, 0.694, 0.165], [0.038, 0.009, 0.062], [9, 0, 0]), '#e8606c', { k: 0 });
    s.eye([0.064, 0.812, 0.128], 0.045, { iris: '#2f6fb8', lid: W, brow: '#c9b98e' });
    s.layer('metal', { rough: 0.2, metal: 1 });
    s.sym((S, p, r) => { s.add('head', tor(p(0.07, 0.806, 0.176), 0.058, 0.0062, r(82, 12, 0)), '#c98f2b', { k: 0 }); s.add('head', cap(p(0.127, 0.815, 0.165), p(0.165, 0.82, 0.02), 0.005), '#c98f2b', { k: 0 }); });
    s.add('head', cap([-0.014, 0.812, 0.186], [0.014, 0.812, 0.186], 0.006), '#c98f2b', { k: 0.004 });
    s.layer('cloth', { rough: 0.6, cloth: 1 });
    const dot = (p) => (Math.sin(p[0] * 210) * Math.sin(p[1] * 210) > 0.55 ? hex('#fff6d8') : hex('#1f9a6b'));
    s.add('neck', tor([0, 0.56, 0], 0.092, 0.014), '#167a53', { k: 0 }).sym((S, p, r) => s.add('neck', cap(p(0.016, 0.556, 0.112), p(0.07, 0.56, 0.112), 0.012, 0.034), dot, { k: 0.006 })).add('neck', ell([0, 0.556, 0.118], [0.019, 0.021, 0.018]), '#167a53', { k: 0.002 });
  },
  // ----------------------------------------------------------- Greta, frog
  greta(s) {
    const G = '#58b63a', L = '#d9ee9a', D = '#2f7d2a';
    s.layer('body', { fur: 0, rough: 0.34, skin: 1 });
    body(s, { main: G, belly: L, hand: '#74cf4e', foot: '#74cf4e', fur: 0, fat: 1.14, armR: 0.034, legR: 0.047, toes: 0 });
    s.sym((S, p, r) => {
      for (let i = -1; i <= 1; i++) { s.add('foot' + S, cap(p(0.095, 0.022, 0.05), p(0.1 + i * 0.058, 0.014, 0.15 - Math.abs(i) * 0.02), 0.016, 0.012), '#74cf4e', { k: 0.03 }); s.add('foot' + S, ell(p(0.1 + i * 0.06, 0.017, 0.158 - Math.abs(i) * 0.02), [0.021, 0.016, 0.021]), '#e8a53c', { k: 0.01 }); }
      s.add('head', ell(p(0.098, 0.865, 0.035), [0.074, 0.076, 0.07]), G, { k: 0.035 });
      s.paint(ell(p(0.155, 0.68, 0.13), [0.03, 0.024, 0.05]), '#ff9a6e', { soft: 0.04, a: 0.75 });
      s.sub(ell(p(0.018, 0.775, 0.188), [0.005, 0.0045, 0.012]), '#24551f', { k: 0.004 });
    });
    s.add('head', ell([0, 0.735, 0], [0.2, 0.128, 0.168]), G, { k: 0.05 });
    s.add('jaw', ell([0, 0.68, 0.012], [0.188, 0.082, 0.156]), L, { k: 0.025, soft: 0.014 });
    s.paint(ell([0, 0.645, 0.08], [0.2, 0.062, 0.17]), L, { soft: 0.02 });
    for (const [x, y, z, r] of [[0.06, 0.45, -0.11, 0.03], [-0.05, 0.4, -0.125, 0.036], [0.02, 0.33, -0.135, 0.026], [-0.09, 0.8, -0.1, 0.04], [0.07, 0.8, -0.13, 0.034], [0.0, 0.86, -0.07, 0.028], [0.15, 0.77, -0.06, 0.026], [-0.16, 0.75, -0.04, 0.024]]) { s.paint(ell([x, y, z], [r, r, r]), D, { soft: 0.012 }); s.add('head', ell([x, y, z], [r * 0.7, r * 0.7, r * 0.45]), D, { k: 0.02 }); s.cur.prims[s.cur.prims.length - 1].bone = y > 0.6 ? 'head' : 'chest'; }
    mouth(s, { y: 0.695, z: 0.172, w: 0.145, h: 0.0165, up: 0.03, back: 0.09, teeth: false });
    s.eye([0.103, 0.878, 0.062], 0.057, { iris: '#e8a21c', lid: G, pupil: 'bar', yaw: 10 });
    s.layer('metal', { rough: 0.16, metal: 1 });
    s.add('head', both(shell(cyl([0, 0.905, -0.045], 0.056, 0.032, 0.002), 0.0055), box([0, 0.905, -0.045], [0.2, 0.028, 0.2], 0.002)), '#ffc933', { k: 0 }).add('head', tor([0, 0.878, -0.045], 0.056, 0.0085), '#ffd65c', { k: 0.004 });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; s.add('head', cap([Math.sin(a) * 0.056, 0.925, -0.045 + Math.cos(a) * 0.056], [Math.sin(a) * 0.064, 0.968, -0.045 + Math.cos(a) * 0.064], 0.014, 0.003), '#ffc933', { k: 0.008 }); s.add('head', ell([Math.sin(a) * 0.065, 0.975, -0.045 + Math.cos(a) * 0.065], [0.0085, 0.0085, 0.0085]), '#ffe28a', { k: 0.002 }); }
    s.layer('gem', { rough: 0.05, metal: 0.2, glow: 0.35 });
    for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * 6.283; s.add('head', ell([Math.sin(a) * 0.063, 0.899, -0.045 + Math.cos(a) * 0.063], [0.01, 0.01, 0.01]), i % 2 ? '#ff2f6d' : '#2fb4ff', { k: 0, soft: 0.001 }); }
    s.layer('cloth', { rough: 0.5, cloth: 1 });
    s.add('neck', tor([0, 0.55, 0], 0.092, 0.016), '#ff5aa5', { k: 0 }).sym((S, p) => s.add('neck', cap(p(0.012, 0.553, 0.108), p(0.058, 0.565, 0.112), 0.01, 0.03), '#ff5aa5', { k: 0.006 })).add('neck', ell([0, 0.553, 0.115], [0.016, 0.018, 0.014]), '#e03f8a', { k: 0.002 });
  },
  // ------------------------------------------------------------ Zorp, alien
  zorp(s) {
    const P = '#8a5be0', T = '#3fd8c8';
    s.layer('body', { fur: 0, rough: 0.3, skin: 1 });
    body(s, { main: P, belly: '#c9a8ff', hand: T, foot: T, fur: 0, fat: 1.02, armR: 0.031, legR: 0.046 });
    s.add('head', ell([0, 0.785, 0], [0.198, 0.178, 0.17]), P, { k: 0.05 }).add('head', ell([0, 0.68, 0.03], [0.135, 0.09, 0.125]), P, { k: 0.06 });
    s.add('jaw', ell([0, 0.645, 0.075], [0.09, 0.045, 0.08]), P, { k: 0.04 });
    s.sym((S, p, r) => {
      s.add('ear' + S, cap(p(0.075, 0.93, 0), p(0.12, 1.03, 0.015), 0.018, 0.01), P, { k: 0.03 }).add('ear' + S, cap(p(0.12, 1.03, 0.015), p(0.17, 1.095, 0.05), 0.01, 0.009), T, { k: 0.012, soft: 0.02 });
      s.paint(ell(p(0.13, 0.69, 0.12), [0.036, 0.026, 0.05]), '#ff7ad9', { soft: 0.05, a: 0.8 });
      for (const [x, y, z, q] of [[0.15, 0.86, -0.06, 0.022], [0.11, 0.91, -0.08, 0.016], [0.175, 0.8, -0.05, 0.015]]) s.add('head', ell(p(x, y, z), [q, q, q]), T, { k: 0.012 });
    });
    s.paint((x, y, z) => 0.012 - Math.abs(Math.sin((y - z * 0.35) * 46)) * 0.02 + (z > -0.02 ? 1 : 0), '#6a3cc4', { soft: 0.02 });
    mouth(s, { y: 0.672, z: 0.158, w: 0.078, h: 0.0175, up: 0.028, back: 0.04, tongue: '#5ff0b0', inner: '#2a0f4a', fang: 0 });
    s.eye([0.098, 0.782, 0.118], 0.043, { iris: '#19c37d', lid: P, yaw: 14 }); s.eyes.push({ p: [0, 0.862, 0.128], r: 0.053, iris: '#ffb020', lid: P, single: true, pitch: -12 });
    s.layer('body'); tail(s, [[0, 0.26, -0.09], [0, 0.22, -0.18], [0, 0.26, -0.27], [0, 0.35, -0.3]], [0.045, 0.034, 0.022, 0.014], P, 0);
    s.layer('gem', { rough: 0.15, glow: 1.6 });
    s.sym((S, p) => s.add('ear' + S, ell(p(0.178, 1.115, 0.058), [0.029, 0.029, 0.029]), '#9dff4a', { k: 0 })); s.add('tail3', ell([0, 0.375, -0.3], [0.024, 0.024, 0.024]), '#9dff4a', { k: 0 }).add('chest', ell([0, 0.47, 0.128], [0.016, 0.016, 0.01]), '#ff4a6a', { k: 0 });
    s.layer('metal', { rough: 0.28, metal: 0.9 });
    s.add('neck', tor([0, 0.548, 0], 0.103, 0.022, [4, 0, 0]), '#cfd8e6', { k: 0 }).add('chest', box([0, 0.44, -0.145], [0.07, 0.085, 0.036], 0.025), '#cfd8e6', { k: 0.01 });
    s.sym((S, p) => { s.add('chest', cyl(p(0.05, 0.43, -0.178), 0.03, 0.075, 0.018), '#ff7a2a', { k: 0.004 }); s.add('chest', cyl(p(0.05, 0.342, -0.178), 0.021, 0.018, 0.006), '#5b6475', { k: 0.004 }); });
    s.layer('leather', { rough: 0.6 }); s.add('chest', both(shell(ell([0, 0.46, 0], [0.128, 0.095, 0.108]), 0.008), box([0, 0.47, 0], [0.3, 0.014, 0.3], 0.004)), '#3a4152', { k: 0 });
  },
  // ----------------------------------------- Baron von Knäcke, badger, villain
  baron(s) {
    const G = '#767b85', B = '#1c1b20', W = '#fbfaf5';
    s.layer('body', { fur: 0.036, rough: 0.82 });
    body(s, { main: G, belly: '#2b2a30', hand: B, foot: B, fur: 0.8, fat: 1.16, legR: 0.05 });
    s.add('head', ell([0, 0.76, -0.01], [0.178, 0.15, 0.158]), W, { fur: 0.7, k: 0.04 });
    s.add('head', cap([0, 0.735, 0.09], [0, 0.705, 0.225], 0.088, 0.034), W, { fur: 0.3, k: 0.045 });
    s.add('jaw', cap([0, 0.672, 0.09], [0, 0.662, 0.192], 0.052, 0.024), W, { fur: 0.3, k: 0.025 });
    s.sym((S, p, r) => {
      s.add('head', cap(p(0.12, 0.7, 0.04), p(0.19, 0.66, 0.02), 0.07, 0.02), W, { fur: 1, k: 0.04 });
      s.paint((x, y, z) => { const X = x * (S === 'L' ? 1 : -1); return Math.max(Math.abs(X - (0.074 - Math.max(0, z - 0.1) * 0.24)) - 0.033, 0.69 - y); }, B, { soft: 0.014 });
      s.add('ear' + S, ell(p(0.13, 0.885, -0.03), [0.036, 0.034, 0.02], r(0, 15, -15)), B, { fur: 0.35, k: 0.015 });
      s.paint(ell(p(0.142, 0.918, -0.03), [0.03, 0.014, 0.03]), W, { soft: 0.01 });
      s.paint(ell(p(0.134, 0.882, -0.008), [0.02, 0.018, 0.012]), '#c98f8a', { soft: 0.008, fur: 0.1 });
    });
    s.add('head', ell([0, 0.728, 0.255], [0.028, 0.02, 0.019]), B, { fur: 0, k: 0.006, soft: 0.002 });
    mouth(s, { y: 0.672, z: 0.224, w: 0.062, h: 0.012, up: 0.016, back: 0.08, teeth: false, fang: 1 });
    s.eye([0.073, 0.79, 0.128], 0.038, { iris: '#c23a1a', lid: B, sleepy: 0.2, brow: '#0c0c10', angry: 1 });
    s.layer('body'); tail(s, [[0, 0.28, -0.11], [0, 0.27, -0.19], [0, 0.32, -0.25]], [0.045, 0.05, 0.02], [G, W], 1);
    s.layer('hair', { rough: 0.45 });
    s.sym((S, p) => { const M = '#201c20'; s.add('head', cap(p(0.008, 0.702, 0.246), p(0.06, 0.688, 0.236), 0.013, 0.015), M, { k: 0.01 }); s.add('head', cap(p(0.06, 0.688, 0.236), p(0.115, 0.7, 0.215), 0.015, 0.009), M, { k: 0.01 }); s.add('head', cap(p(0.115, 0.7, 0.215), p(0.142, 0.735, 0.21), 0.009, 0.006), M, { k: 0.008 }); s.add('head', cap(p(0.142, 0.735, 0.21), p(0.122, 0.752, 0.215), 0.006, 0.004), M, { k: 0.006 }); });
    s.layer('hat', { rough: 0.35, cloth: 1 });
    const hb = [-10, 0, 7];
    s.add('head', cyl([0.012, 0.905, -0.02], 0.158, 0.008, 0.007, hb), '#17151c', { k: 0.012 }).add('head', cyl([0.028, 0.998, -0.036], 0.102, 0.098, 0.012, hb), '#17151c', { k: 0.018 }).add('head', cyl([0.017, 0.935, -0.025], 0.1055, 0.02, 0.004, hb), '#b3202e', { k: 0, soft: 0.001 });
    s.layer('metal', { rough: 0.18, metal: 1 });
    s.add('head', tor([0.079, 0.79, 0.168], 0.045, 0.0068, [80, 14, 0]), '#e2b13c', { k: 0 }); for (let i = 0; i < 9; i++) { const t = i / 9, q = (i + 1) / 9, P = (u) => [0.115 + 0.06 * u, 0.765 - 0.24 * u + 0.09 * u * (1 - u) * -2, 0.16 - 0.04 * u]; s.add('head', cap(P(t), P(q), 0.0035), '#e2b13c', { k: 0 }); }
    s.add('neck', ell([0, 0.535, 0.125], [0.024, 0.024, 0.012]), '#e2b13c', { k: 0 });
    s.layer('cloth', { rough: 0.7, cloth: 1 });
    const V = '#5a1a7a', R = '#c42232';
    const cape = (x, y, z) => { const a = Math.atan2(x, -z), t = (0.56 - y) / 0.46, rad = 0.105 + 0.15 * t + 0.014 * t * Math.sin(a * 9), d = Math.abs(Math.hypot(x, z * 1.02) - rad) - 0.0085; return Math.max(d * 0.8, z - 0.02 - 0.08 * (1 - t), y - 0.565, 0.1 - y); };
    s.add('chest', cape, (p) => { const t = (0.56 - p[1]) / 0.46, a = Math.atan2(p[0], -p[2]); return Math.hypot(p[0], p[2]) > 0.105 + 0.15 * t + 0.014 * t * Math.sin(a * 9) ? hex(V) : hex(R); }, { k: 0 });
    s.sym((S, p, r) => s.add('neck', box(p(0.085, 0.585, -0.03), [0.055, 0.05, 0.01], 0.009, r(-18, 48, 0)), R, { k: 0.02 }));
    s.add('neck', tor([0, 0.545, 0], 0.103, 0.017), V, { k: 0.01 });
  },
};
export function sculpt(id) { const s = new Sculpt(); CAST[id](s); return s; }
