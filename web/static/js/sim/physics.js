// Deterministic fixed-step ball physics: spheres against triangle meshes.
// The stage is never rotated here. Tilting the stage is the same as tilting
// gravity, so the renderer shows the tilt and the simulation bends gravity.
import { clamp, qRot, qInv, qMul, qNorm, qAxis, fwd, right } from './math.js';

export const DT = 1 / 120, R = 0.5, G = 16, MAXTILT = 0.42;
const CELL = 3;
const SURF = { ice: { mu: 0.05 }, sticky: { mu: 2.6 }, bumper: { mu: 0.3 }, default: { mu: 0.42 } };

// Triangle soup with a uniform grid over x/z.
class TriMesh {
  constructor(parts, grid) {
    const v = [], tag = [];
    for (const m in parts) {
      const { pos, idx } = parts[m];
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
        const abx = pos[b] - pos[a], aby = pos[b + 1] - pos[a + 1], abz = pos[b + 2] - pos[a + 2], acx = pos[c] - pos[a], acy = pos[c + 1] - pos[a + 1], acz = pos[c + 2] - pos[a + 2];
        if (Math.hypot(aby * acz - abz * acy, abz * acx - abx * acz, abx * acy - aby * acx) < 1e-9) continue;
        v.push(pos[a], pos[a + 1], pos[a + 2], pos[b], pos[b + 1], pos[b + 2], pos[c], pos[c + 1], pos[c + 2]); tag.push(m);
      }
    }
    this.v = new Float64Array(v); this.tag = tag; this.n = tag.length; this.stamp = new Int32Array(this.n); this.mark = 0;
    this.all = Array.from({ length: this.n }, (_, i) => i);
    if (grid) {
      this.grid = new Map();
      for (let i = 0; i < this.n; i++) {
        const o = i * 9, x0 = Math.min(v[o], v[o + 3], v[o + 6]), x1 = Math.max(v[o], v[o + 3], v[o + 6]), z0 = Math.min(v[o + 2], v[o + 5], v[o + 8]), z1 = Math.max(v[o + 2], v[o + 5], v[o + 8]);
        for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (let z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) {
          const k = x * 73856 + z; let l = this.grid.get(k); if (!l) this.grid.set(k, (l = [])); l.push(i);
        }
      }
    }
  }
  near(x, y, z, r, out) {
    out.length = 0;
    const v = this.v;
    const test = (i) => {
      const o = i * 9;
      if (Math.max(v[o], v[o + 3], v[o + 6]) < x - r || Math.min(v[o], v[o + 3], v[o + 6]) > x + r) return;
      if (Math.max(v[o + 1], v[o + 4], v[o + 7]) < y - r || Math.min(v[o + 1], v[o + 4], v[o + 7]) > y + r) return;
      if (Math.max(v[o + 2], v[o + 5], v[o + 8]) < z - r || Math.min(v[o + 2], v[o + 5], v[o + 8]) > z + r) return;
      out.push(i);
    };
    if (!this.grid) { for (let i = 0; i < this.n; i++) test(i); return out; }
    const m = ++this.mark;
    for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) for (let b = Math.floor((z - r) / CELL); b <= Math.floor((z + r) / CELL); b++) {
      const l = this.grid.get(a * 73856 + b); if (!l) continue;
      for (const i of l) if (this.stamp[i] !== m) { this.stamp[i] = m; test(i); }
    }
    return out;
  }
  // is there anything below this point (used to end hopeless falls early)
  below(x, y, z) {
    const l = this.grid.get(Math.floor(x / CELL) * 73856 + Math.floor(z / CELL)); if (!l) return false;
    const v = this.v;
    for (const i of l) { const o = i * 9; if (Math.min(v[o + 1], v[o + 4], v[o + 7]) < y && Math.min(v[o], v[o + 3], v[o + 6]) < x + 1 && Math.max(v[o], v[o + 3], v[o + 6]) > x - 1 && Math.min(v[o + 2], v[o + 5], v[o + 8]) < z + 1 && Math.max(v[o + 2], v[o + 5], v[o + 8]) > z - 1) return true; }
    return false;
  }
}

// Closest point on triangle o of v to p (Ericson, Real-Time Collision Detection).
const Q = [0, 0, 0];
function closest(v, o, px, py, pz) {
  const ax = v[o], ay = v[o + 1], az = v[o + 2], bx = v[o + 3], by = v[o + 4], bz = v[o + 5], cx = v[o + 6], cy = v[o + 7], cz = v[o + 8];
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  const set = (x, y, z) => { Q[0] = x; Q[1] = y; Q[2] = z; };
  if (d1 <= 0 && d2 <= 0) return set(ax, ay, az);
  const bpx = px - bx, bpy = py - by, bpz = pz - bz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return set(bx, by, bz);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const t = d1 / (d1 - d3); return set(ax + abx * t, ay + aby * t, az + abz * t); }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return set(cx, cy, cz);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const t = d2 / (d2 - d6); return set(ax + acx * t, ay + acy * t, az + acz * t); }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const t = (d4 - d3) / (d4 - d3 + (d5 - d6)); return set(bx + (cx - bx) * t, by + (cy - by) * t, bz + (cz - bz) * t); }
  const den = 1 / (va + vb + vc), s = vb * den, t = vc * den;
  return set(ax + abx * s + acx * t, ay + aby * s + acy * t, az + abz * s + acz * t);
}

export const newBall = (p, o = {}) => ({
  p: [p[0], p[1] + R + 0.01, p[2]], v: [0, 0, 0], q: [0, 0, 0, 1], tilt: [0, 0], carry: [0, 0, 0],
  ground: false, gn: [0, 1, 0], mat: 'top', air: 0, lastY: p[1], mass: 1, grip: 1, speed: 1, dead: false, onMover: -1, cd: 0, ...o,
});
export const cloneBall = (b) => ({ ...b, p: [...b.p], v: [...b.v], q: [...b.q], tilt: [...b.tilt], carry: [...b.carry], gn: [...b.gn] });

export class World {
  constructor(level, rules = {}) {
    this.level = level;
    this.rules = { gravity: 1, friction: 1, bounce: 0.35, jump: false, wind: 1, ...rules };
    this.mesh = new TriMesh(level.stat.parts, true);
    this.movers = level.movers.map((m) => ({ ...m, mesh: new TriMesh(m.parts, false), dynamic: m.kind !== 'bumper' && m.kind !== 'crumble' }));
    this.t = 0;
    this.crumbled = new Map(); // mover id -> time of the first touch
    this.events = [];
    this.tmp = [];
  }
  poses(t) {
    if (this.pt !== t) {
      this.pt = t;
      for (const m of this.movers) {
        m.P = m.pose(t);
        if (m.dynamic) m.O = m.pose(t - DT); else m.O = m.P;
        if (m.crumble && this.crumbled.has(m.id)) {
          const k = t - this.crumbled.get(m.id) - m.crumble;
          if (k > 0) m.P = m.O = { p: [m.P.p[0], m.P.p[1] - 10 * k * k, m.P.p[2]], q: m.P.q };
          m.off = k > 0.05;
        } else m.off = false;
      }
    }
  }
  // Advance one ball by DT. input: wanted tilt direction in world space.
  stepBall(b, ix, iz, jump = false, quiet = false) {
    const ru = this.rules, t = this.t, k = 1 - Math.exp(-14 * DT);
    const l = Math.hypot(ix, iz); if (l > 1) { ix /= l; iz /= l; }
    b.tilt[0] += (ix - b.tilt[0]) * k; b.tilt[1] += (iz - b.tilt[1]) * k;
    const g = G * ru.gravity, tx = b.tilt[0] * MAXTILT, tz = b.tilt[1] * MAXTILT, v = b.v, p = b.p;
    v[0] += Math.sin(tx) * G * b.speed * DT; v[2] += Math.sin(tz) * G * b.speed * DT;
    v[1] -= g * Math.cos(Math.hypot(tx, tz)) * DT;
    if (b.cd > 0) b.cd -= DT;
    if (jump && ru.jump && b.air < 0.09 && b.cd <= 0) { v[1] = Math.max(v[1], 0) + 6.6; b.cd = 0.35; b.air = 1; if (!quiet) this.events.push({ type: 'jump', ball: b }); }
    this.zones(b, t, quiet);
    p[0] += v[0] * DT; p[1] += v[1] * DT; p[2] += v[2] * DT;
    b.ground = false;
    this.collide(b, quiet);
    if (b.ground) {
      b.air = 0; b.lastY = p[1];
      const mu = (SURF[b.mat] || SURF.default).mu * ru.friction * b.grip;
      const f = Math.exp(-mu * DT), c = b.carry;
      const n = b.gn, rx = v[0] - c[0], ry = v[1] - c[1], rz = v[2] - c[2], vn = rx * n[0] + ry * n[1] + rz * n[2];
      v[0] = c[0] + (rx - n[0] * vn) * f + n[0] * vn; v[1] = c[1] + (ry - n[1] * vn) * f + n[1] * vn; v[2] = c[2] + (rz - n[2] * vn) * f + n[2] * vn;
      // visual rolling without slipping
      const wx = (n[1] * (v[2] - c[2]) - n[2] * (v[1] - c[1])) / R, wy = (n[2] * (v[0] - c[0]) - n[0] * (v[2] - c[2])) / R, wz = (n[0] * (v[1] - c[1]) - n[1] * (v[0] - c[0])) / R;
      b.w = [wx, wy, wz];
    } else b.air += DT;
    if (b.w && !quiet) { const s = Math.hypot(...b.w); if (s > 1e-4) b.q = qNorm(qMul(qAxis([b.w[0] / s, b.w[1] / s, b.w[2] / s], s * DT), b.q)); }
  }
  collide(b, quiet) {
    const p = b.p, v = b.v, ru = this.rules, tmp = this.tmp;
    let ground = null, surf = null;
    const contact = (nx, ny, nz, depth, tag, sx, sy, sz, mv) => {
      p[0] += nx * depth; p[1] += ny * depth; p[2] += nz * depth;
      const rx = v[0] - sx, ry = v[1] - sy, rz = v[2] - sz, vn = rx * nx + ry * ny + rz * nz;
      if (vn < 0) {
        let e = vn < -2.2 ? ru.bounce : 0;
        let j = -(1 + e) * vn;
        if (mv && mv.bounce && Math.abs(ny) < 0.8) { j = -vn + mv.bounce; if (!quiet) this.events.push({ type: 'bumper', ball: b, mover: mv.id }); }
        v[0] += nx * j; v[1] += ny * j; v[2] += nz * j;
        if (!quiet && vn < -2.2) this.events.push({ type: 'hit', ball: b, power: -vn, n: [nx, ny, nz], mat: tag, p: [p[0] - nx * R, p[1] - ny * R, p[2] - nz * R] });
      }
      if (ny > 0.45 && (!ground || ny > ground[1])) { ground = [nx, ny, nz]; surf = [sx, sy, sz, tag, mv ? mv.id : -1]; }
    };
    const list = this.mesh.near(p[0], p[1], p[2], R + 0.05, tmp);
    if (list.length) this.resolve(this.mesh, list, p[0], p[1], p[2], (nx, ny, nz, d, tag) => { contact(nx, ny, nz, d, tag, 0, 0, 0); return p; });
    this.poses(this.t);
    for (const m of this.movers) {
      if (m.off) continue;
      const P = m.P, dx = p[0] - P.p[0], dy = p[1] - P.p[1], dz = p[2] - P.p[2], rr = m.radius + R + 0.05;
      if (dx * dx + dy * dy + dz * dz > rr * rr) continue;
      const qi = qInv(P.q);
      let L = qRot(qi, [dx, dy, dz]);
      const near = m.mesh.near(L[0], L[1], L[2], R + 0.05, tmp);
      if (!near.length) continue;
      this.resolve(m.mesh, near, L[0], L[1], L[2], (nx, ny, nz, d, tag) => {
        const N = qRot(P.q, [nx, ny, nz]), c = [L[0] - nx * (R - d), L[1] - ny * (R - d), L[2] - nz * (R - d)];
        let S = [0, 0, 0];
        if (m.dynamic) { const a = qRot(P.q, c), o = qRot(m.O.q, c); S = [(a[0] + P.p[0] - o[0] - m.O.p[0]) / DT, (a[1] + P.p[1] - o[1] - m.O.p[1]) / DT, (a[2] + P.p[2] - o[2] - m.O.p[2]) / DT]; }
        contact(N[0], N[1], N[2], d, tag, S[0], S[1], S[2], m);
        if (m.crumble && !this.crumbled.has(m.id)) { this.crumbled.set(m.id, this.t); if (!quiet) this.events.push({ type: 'crumble', p: P.p, mover: m.id }); }
        L = qRot(qi, [p[0] - P.p[0], p[1] - P.p[1], p[2] - P.p[2]]);
        return L;
      });
    }
    let s = [0, 0, 0];
    if (ground) {
      b.ground = true; b.gn = ground; b.mat = surf[3]; b.onMover = surf[4]; s = [surf[0], 0, surf[2]];
      if (surf[3] === 'belt') { const z = this.zoneAt(p, 'belt'); if (z) s = z.v; }
      // moving ground drags the ball along
      const k = 1 - Math.exp(-7 * DT);
      for (let i = 0; i < 3; i += 2) { const d = (s[i] - b.carry[i]) * k; b.carry[i] += d; v[i] += d; }
    }
  }
  // Push the sphere out of the deepest triangle first, a few times over.
  resolve(mesh, list, x, y, z, hit) {
    for (let it = 0; it < 4; it++) {
      let best = -1, bd = R * R, bx = 0, by = 0, bz = 0;
      for (const i of list) {
        closest(mesh.v, i * 9, x, y, z);
        const dx = x - Q[0], dy = y - Q[1], dz = z - Q[2], d = dx * dx + dy * dy + dz * dz;
        if (d < bd - 1e-9) { bd = d; best = i; bx = dx; by = dy; bz = dz; }
      }
      if (best < 0) return;
      const d = Math.sqrt(bd) || 1e-6;
      const P = hit(bx / d, by / d, bz / d, R - d, mesh.tag[best]);
      x = P[0]; y = P[1]; z = P[2];
    }
  }
  inZone(z, p) {
    const dx = p[0] - z.p[0], dz = p[2] - z.p[2], f = fwd(z.yaw), r = right(z.yaw);
    return Math.abs(dx * r[0] + dz * r[2]) < z.hw && Math.abs(dx * f[0] + dz * f[2]) < z.hl && Math.abs(p[1] - R - z.p[1]) < (z.hh || 0.8);
  }
  zoneAt(p, type) { return this.level.triggers.find((z) => z.type === type && this.inZone(z, p)); }
  windAt(z, t) { return z.T ? Math.max(0, Math.sin((t / z.T) * Math.PI * 2)) : 1; }
  zones(b, t, quiet) {
    for (const z of this.level.triggers) {
      if (z.type === 'belt' || !this.inZone(z, b.p)) continue;
      const f = fwd(z.yaw), v = b.v;
      if (z.type === 'wind') { const k = this.windAt(z, t) * this.rules.wind * DT; v[0] += z.f[0] * k; v[1] += z.f[1] * k; v[2] += z.f[2] * k; continue; }
      if (z.type === 'boost') { const s = v[0] * f[0] + v[2] * f[2]; if (s < z.v) { const a = Math.min(z.v - s, 60 * DT); v[0] += f[0] * a; v[2] += f[2] * a; if (b.cd <= 0) { b.cd = 0.5; if (!quiet) this.events.push({ type: 'boost', ball: b, p: z.p }); } } continue; }
      if (b.cd > 0) continue;
      if (z.type === 'spring') {
        b.cd = 0.5; v[1] = z.vy * Math.sqrt(this.rules.gravity);
        const r = right(z.yaw), sr = (v[0] * r[0] + v[2] * r[2]) * 0.35; // springs aim you at the landing pad
        const s = z.vf * (this.rules.gravity < 1 ? Math.sqrt(this.rules.gravity) : 1);
        v[0] = f[0] * s + r[0] * sr; v[2] = f[2] * s + r[2] * sr;
        if (!quiet) this.events.push({ type: 'spring', ball: b, p: z.p });
      } else if (z.type === 'portal') {
        const s = Math.max(2, Math.hypot(v[0], v[2]) * 0.7), o = fwd(z.yawTo);
        if (!quiet) this.events.push({ type: 'portal', ball: b, p: [...b.p], to: z.to, yaw: z.yawTo });
        b.p = [z.to[0], z.to[1] + R + 0.02, z.to[2]]; b.v = [o[0] * s, 0, o[2] * s]; b.cd = 0.5;
        return;
      }
    }
  }
  // did the ball fall out of the course?
  fallen(b) {
    if (b.p[1] < this.level.killY) return true;
    return b.air > 0.9 && b.p[1] < b.lastY - 6 && !this.mesh.below(b.p[0], b.p[1], b.p[2]);
  }
  goalHit(b, prev) {
    for (const g of this.level.goals) {
      const f = fwd(g.yaw), a = (prev[0] - g.p[0]) * f[0] + (prev[2] - g.p[2]) * f[2], c = (b.p[0] - g.p[0]) * f[0] + (b.p[2] - g.p[2]) * f[2];
      if (a * c > 0) continue;
      const r = right(g.yaw), s = (b.p[0] - g.p[0]) * r[0] + (b.p[2] - g.p[2]) * r[2], h = b.p[1] - g.p[1];
      if (Math.abs(s) < g.r && h > -0.2 && h < 2.6) return g;
    }
    return null;
  }
  // elastic collisions between balls (race and fight)
  pairs(balls, e = 0.9) {
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j]; if (a.dead || b.dead) continue;
      const d = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]], l = Math.hypot(...d), min = (a.r || R) + (b.r || R);
      if (l >= min || l < 1e-6) continue;
      const n = d.map((x) => x / l), pen = min - l, im = 1 / a.mass + 1 / b.mass;
      const vn = (b.v[0] - a.v[0]) * n[0] + (b.v[1] - a.v[1]) * n[1] + (b.v[2] - a.v[2]) * n[2];
      for (let k = 0; k < 3; k++) { a.p[k] -= (n[k] * pen) / a.mass / im; b.p[k] += (n[k] * pen) / b.mass / im; }
      if (vn < 0) {
        const J = (-(1 + e) * vn) / im;
        for (let k = 0; k < 3; k++) { a.v[k] -= (J * n[k]) / a.mass; b.v[k] += (J * n[k]) / b.mass; }
        if (vn < -1) this.events.push({ type: 'clack', a, b, power: -vn, p: [a.p[0] + n[0] * R, a.p[1] + n[1] * R, a.p[2] + n[2] * R] });
      }
    }
  }
  moverPoint(id, local) { const P = this.movers[id].pose(this.t), q = qRot(P.q, local); return [P.p[0] + q[0], P.p[1] + q[1], P.p[2] + q[2]]; }
  bunPos(b) { return b.mover === undefined ? b.p : this.moverPoint(b.mover, b.p); }
  // state snapshots for look-ahead simulation
  save() { return { t: this.t, c: new Map(this.crumbled) }; }
  load(s) { this.t = s.t; this.crumbled = new Map(s.c); this.pt = undefined; }
}
export { clamp };
