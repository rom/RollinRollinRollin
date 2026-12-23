// The level construction kit: a "turtle" that lays track pieces one after
// another. While building, it also records a route (waypoints with target
// speeds and decision points) that the solver bot follows; the route drives
// demo mode, CPU racers and the test that proves every level can be finished.
import { fwd, right, mad, add, mul, clamp, smooth, norm, cross, TAU, qAxis, qMul, qYaw, lerp, rng, hash } from './math.js';
import { MeshSet, slab, halfPipe, railProfile, sweep, box, disc, sphere, pillar, logZ, lathe } from './geom.js';

// Per-difficulty shaping of the geometry and of the rules.
export const DIFFS = {
  supereasy: { i: 0, width: 1.5, rails: 2, pace: 0.6, time: 2.0, lives: 9, score: 0.5 },
  easy: { i: 1, width: 1.22, rails: 1, pace: 0.8, time: 1.5, lives: 5, score: 0.75 },
  normal: { i: 2, width: 1, rails: 0, pace: 1, time: 1, lives: 3, score: 1 },
  hard: { i: 3, width: 0.88, rails: 0, pace: 1.12, time: 0.85, lives: 3, score: 1.5 },
  superhard: { i: 4, width: 0.78, rails: -1, pace: 1.22, time: 0.75, lives: 2, score: 2 },
  insane: { i: 5, width: 0.68, rails: -1, pace: 1.32, time: 0.65, lives: 1, score: 3 },
};
export const DIFF_IDS = Object.keys(DIFFS);

const vmaxFor = (w) => (w >= 4 ? 7.5 : w >= 2.6 ? 6 : w >= 1.8 ? 4.6 : w >= 1.2 ? 3.4 : 2.6);

export class Track {
  constructor(diff = 'normal', { mirror = false, seed = 1 } = {}) {
    this.d = DIFFS[diff];
    this.m = mirror ? -1 : 1;
    this.rand = rng(hash(seed) ^ 0x51ed);
    this.stat = new MeshSet();
    this.movers = []; this.triggers = []; this.buns = []; this.goals = []; this.route = []; this.decor = [];
    this.p = [0, 0, 0]; this.yaw = 0; this.s = 0; this.w = 5; this.rec = true;
    this.killY = -8; this.minY = 0;
  }
  // --- helpers ------------------------------------------------------------
  width(w) { return Math.max(0.8, w * this.d.width); }
  pace(T) { return T / this.d.pace; }
  mover(kind, ms, pose, extra = {}) {
    let r = 0;
    for (const k in ms.parts) { const q = ms.parts[k].pos; for (let i = 0; i < q.length; i += 3) r = Math.max(r, Math.hypot(q[i], q[i + 1], q[i + 2])); }
    const mv = { id: this.movers.length, kind, parts: ms.parts, pose, radius: r, ...extra };
    this.movers.push(mv);
    return mv;
  }
  // way adds a route point. hold: the bot stops here and looks ahead.
  way(p, v, o = {}) {
    if (!this.rec) return null;
    const w = { p: [...p], v, w: this.w, ...o };
    this.route.push(w);
    return w;
  }
  hold(p = this.p, o = {}) { this.trim(p); return this.way(p, 3, { hold: true, ...o }); }
  trim(p) { // drop waypoints that lie beyond p
    const f = fwd(this.yaw), rt = this.route;
    while (this.rec && rt.length > 1) { const q = rt[rt.length - 1]; if (q.hold || q.warp || q.mover !== undefined || (q.p[0] - p[0]) * f[0] + (q.p[2] - p[2]) * f[2] < -0.4) break; rt.pop(); }
  }
  at(f = 0, side = 0, up = 0) { return add(mad(mad(this.p, fwd(this.yaw), f), right(this.yaw), side * this.m), [0, up, 0]); }
  // stop before a moving piece, unless we already stand on a travelling one
  preHold(p) { const l = this.route[this.route.length - 1]; if (!(l && l.mover !== undefined && l.hold)) this.hold(p); }
  move(f = 0, side = 0, up = 0) { this.p = this.at(f, side, up); this.s += f; this.minY = Math.min(this.minY, this.p[1]); return this; }
  bun(p, n = 1) { this.buns.push({ p: [p[0], p[1] + 0.75, p[2]], n }); return this; }
  // cake places a bonus (worth ten buns) next to the current position.
  cake(f = 0, side = 0, up = 0) { return this.bun(this.at(f, side, up), 10); }
  bunLine(n, l, side = 0, up = 0, from = 0) { for (let i = 0; i < n; i++) this.bun(this.at(from + ((i + 0.5) * l) / n, side, up)); return this; }
  bunRing(n, r, f = 0, up = 0) { for (let i = 0; i < n; i++) { const a = (i / n) * TAU; this.bun(this.at(f + Math.cos(a) * r, Math.sin(a) * r, up)); } return this; }
  railsFor(o, turning) {
    if (o.rail !== undefined) { if (o.rail === false) return this.d.rails === 2 ? 'LR' : ''; return this.d.rails < 0 && o.rail === true ? '' : o.rail === true ? 'LR' : o.rail; }
    if (this.d.rails === 2) return 'LR';
    return this.d.rails === 1 && turning ? 'LR' : '';
  }
  // --- the one general track piece --------------------------------------
  // len, dy (height change), turn (degrees, + = right), w/w1 (width in/out),
  // bank (deg), pipe, mat, rail, amp/n (waves), linear (no easing), v, buns
  seg(o) {
    const L = o.len, turn = ((o.turn || 0) * Math.PI) / 180 * this.m, y0 = this.p[1], yaw0 = this.yaw;
    const w0 = o.raw ? o.w : this.width(o.w ?? 5), w1 = o.w1 ? this.width(o.w1) : w0;
    this.w = Math.min(w0, w1);
    const dy = o.dy || 0, bank = ((o.bank || 0) * Math.PI) / 180 * Math.sign(turn || 1);
    const curved = turn || dy || o.amp || o.bank;
    const n = curved ? Math.max(4, Math.ceil(Math.max(L / 0.8, Math.abs(o.turn || 0) / 7))) : Math.max(1, Math.ceil(L / 4));
    const pts = [];
    let p = [...this.p];
    const h = L / n;
    const height = (t) => dy * (o.linear ? t : smooth(t)) + (o.amp ? o.amp * (0.5 - 0.5 * Math.cos(t * TAU * (o.n || 1))) : 0);
    for (let i = 0; i <= n; i++) {
      const t = i / n, yaw = yaw0 + turn * t;
      if (i) { const m = yaw0 + turn * (t - 0.5 / n); p = mad(p, fwd(m), h * (turn ? Math.sin(turn / n / 2) / (turn / n / 2) : 1)); }
      p = [p[0], y0 + height(t), p[2]];
      pts.push({ p, yaw, t });
    }
    const frames = pts.map((q, i) => {
      const a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(n, i + 1)].p;
      const e = 0.001, slope = (height(Math.min(1, q.t + e)) - height(Math.max(0, q.t - e))) / ((Math.min(1, q.t + e) - Math.max(0, q.t - e)) * L);
      const flat = fwd(q.yaw), f = norm([flat[0], slope, flat[2]]);
      let r = right(q.yaw), u = norm(cross(r, f));
      const k = bank * smooth(clamp(Math.min(q.t, 1 - q.t) * 4, 0, 1));
      if (k) { const c = Math.cos(k), s = Math.sin(k); [r, u] = [add(mul(r, c), mul(u, -s)), add(mul(u, c), mul(r, s))]; }
      return { p: q.p, r, u, s: this.s + q.t * L, yaw: q.yaw, a, b };
    });
    const top = o.mat || 'top';
    const W = (t) => lerp(w0, w1, smooth(t));
    const ms = this.stat;
    if (o.pipe) sweep(ms, frames, (t) => halfPipe(W(t), 0.35, top));
    else sweep(ms, frames, (t) => slab(W(t), 0.6, top));
    const rails = o.pipe ? '' : this.railsFor(o, turn);
    if (rails.includes('L')) sweep(ms, frames, (t) => railProfile(-W(t) / 2 * this.m, o.railH));
    if (rails.includes('R')) sweep(ms, frames, (t) => railProfile(W(t) / 2 * this.m, o.railH));
    if (o.belt) this.triggers.push({ type: 'belt', p: mad(this.p, fwd(this.yaw), L / 2), yaw: this.yaw, hw: w0 / 2, hl: L / 2, v: mul(fwd(this.yaw), o.belt), speed: o.belt });
    // route
    if (this.rec) {
      const R = turn ? L / Math.abs(turn) : 1e9;
      let v = o.v ?? Math.min(vmaxFor(this.w), Math.sqrt(R * (o.pipe || o.bank ? 6.5 : 2.4)));
      if (dy < -0.5) v = Math.min(v, 7);
      const step = turn ? 1.2 : dy || o.amp ? 1.5 : 3, k = Math.max(1, Math.ceil(L / step));
      for (let i = 1; i <= k; i++) { const f = frames[Math.round((i / k) * n)]; this.way(f.p, v, { air: o.air }); }
    }
    if (o.buns) for (let i = 0; i < o.buns; i++) { const f = frames[Math.round(((i + 0.5) / o.buns) * n)]; this.bun(mad(f.p, f.r, (o.bside || 0) * this.m * w0 / 2)); }
    const last = frames[n];
    this.p = [...last.p]; this.yaw = yaw0 + turn; this.s += L;
    for (const f of frames) this.minY = Math.min(this.minY, f.p[1]);
    return this;
  }
  // --- simple pieces -------------------------------------------------------
  start(w = 6, l = 6) {
    this.startP = [...this.p]; this.startYaw = this.yaw;
    const back = this.at(-l / 2);
    const p = this.p; this.p = back; const rec = this.rec; this.rec = false;
    this.seg({ len: l, w });
    this.rec = rec;
    this.startP = [p[0], p[1], p[2]];
    this.w = this.width(w);
    this.way(this.startP, 3, { hold: true });
    this.way(this.p, 5);
    return this;
  }
  go(len, o = {}) { return this.seg({ len, ...o }); }
  ramp(len, dy, o = {}) { return this.seg({ len, dy, ...o }); }
  turn(deg, r = 8, o = {}) { return this.seg({ len: (Math.abs(deg) * Math.PI) / 180 * r, turn: deg, ...o }); }
  pipe(len, o = {}) { return this.seg({ len, pipe: true, w: 6, ...o }); }
  wave(len, amp, n, o = {}) { return this.seg({ len, amp, n, v: 6, ...o }); }
  narrow(len, w = 1.6, o = {}) { return this.seg({ len, w, ...o }); }
  ice(len, o = {}) { return this.seg({ len, mat: 'ice', v: 4.5, ...o }); }
  sticky(len, o = {}) { return this.seg({ len, mat: 'sticky', ...o }); }
  belt(len, speed, o = {}) { return this.seg({ len, mat: 'belt', belt: speed, ...o }); }
  zig(n, l, dx, o = {}) { // zig-zag made of gentle s-curves
    for (let i = 0; i < n; i++) { const s = i % 2 ? -1 : 1; this.turn(s * dx, l, o); this.turn(-s * dx, l, o); }
    return this;
  }
  stairs(n, dy = -0.6, l = 3, o = {}) {
    for (let i = 0; i < n; i++) { this.seg({ len: l, w: 5, v: 4, ...o }); this.move(0.02, 0, dy); }
    return this;
  }
  gap(l, dy = 0) { this.move(l, 0, dy); return this; }
  goal(type = 'blue', l = 6, w = 6) {
    this.seg({ len: l, w, rail: false });
    const g = { p: this.at(-l / 2 + 0.5), yaw: this.yaw, type, r: 1.35 };
    this.goals.push(g);
    if (this.rec) {
      this.route = this.route.filter((r, i, a) => i < a.length - Math.ceil(l / 3));
      const v = Math.min(5, vmaxFor(this.w));
      this.way(mad(g.p, fwd(this.yaw), -1.5), v); this.way(mad(g.p, fwd(this.yaw), 1.2), v, { end: true });
    }
    return this;
  }
  // A side branch: built with the same kit but not part of the main route.
  branch(fn, f = 0, side = 0, yaw = 0) {
    const s = { p: this.p, yaw: this.yaw, s: this.s, w: this.w, rec: this.rec };
    this.p = this.at(f, side); this.yaw += (yaw * Math.PI) / 180 * this.m; this.rec = false;
    fn(this);
    Object.assign(this, s);
    return this;
  }
  // --- moving pieces ---------------------------------------------------------
  // slider: a platform of length l that moves along an axis; the track
  // continues behind it.
  slider(l = 5, { axis = 'x', amp = 4, T = 5, w = 5, ph = 0, gap = 0.35, mat = 'topB', buns = 0 } = {}) {
    T = this.pace(T);
    const W = this.width(w), ms = new MeshSet();
    box(ms, W, 0.6, l, mat);
    const c = this.at(gap + l / 2), yaw = this.yaw, q = qYaw(yaw);
    const ax = axis === 'x' ? right(yaw) : axis === 'z' ? fwd(yaw) : [0, 1, 0];
    const m = this.mover('slide', ms, (t) => ({ p: mad(c, ax, amp * Math.sin((t / T + ph) * TAU)), q }));
    this.preHold(this.at(-1.0));
    this.w = W;
    this.way([0, 0, 0], 5, { mover: m.id, hold: true });
    for (let i = 0; i < buns; i++) this.buns.push({ p: [0, 0.75, ((i + 0.5) / buns - 0.5) * -l * 0.7], n: 1, mover: m.id });
    this.move(l + 2 * gap);
    return this;
  }
  // ferry: crosses a gap of length dist, moving along the track direction.
  ferry(dist = 10, { l = 4, w = 5, T = 8, ph = 0.75, dy = 0 } = {}) {
    T = this.pace(T);
    const W = this.width(w), ms = new MeshSet();
    box(ms, W, 0.6, l, 'topB');
    const a = this.at(0.25 + l / 2), b = this.at(dist - 0.25 - l / 2, 0, dy), q = qYaw(this.yaw);
    const m = this.mover('ferry', ms, (t) => {
      const k = 0.5 + 0.5 * clamp(1.35 * Math.sin((t / T + ph) * TAU), -1, 1), e = smooth(k);
      return { p: [lerp(a[0], b[0], e), lerp(a[1], b[1], e), lerp(a[2], b[2], e)], q };
    });
    this.preHold(this.at(-1.0));
    this.w = W;
    this.way([0, 0, 0], 4, { mover: m.id, hold: true });
    this.move(dist, 0, dy);
    return this;
  }
  lift(l = 5, dy = 4, { T = 8, w = 5, ph = 0.75 } = {}) { return this.ferry(l + 0.5, { l, dy, T, w, ph }); }
  spinDisc(r = 5, { T = 9, hole = 0, buns = 0, dir = 1 } = {}) {
    T = this.pace(T);
    const R = Math.max(2.2, r * Math.sqrt(this.d.width)), ms = new MeshSet();
    disc(ms, R, 0.6, 'topB', 44, hole);
    const c = this.at(R + 0.15), sgn = dir * this.m, q0 = qYaw(this.yaw);
    const m = this.mover('spin', ms, (t) => ({ p: c, q: qMul(qAxis([0, 1, 0], (sgn * t * TAU) / T), q0) }));
    this.w = R;
    if (hole) { for (const a of [-0.9, 0, 0.9]) this.way(add(c, add(mul(fwd(this.yaw), Math.sin(a) * (R + hole) / 2), mul(right(this.yaw), Math.cos(a) * (R + hole) / 2 * this.m))), 3.6); } else this.way(c, 4.5);
    for (let i = 0; i < buns; i++) { const a = (i / buns) * TAU; this.buns.push({ p: [Math.cos(a) * R * 0.65, 0.75, Math.sin(a) * R * 0.65], n: 1, mover: m.id }); }
    this.move(2 * R + 0.3);
    return this;
  }
  // spinner: a rotating sweeper bar on a round plaza.
  spinner(r = 4.5, { T = 5, arms = 2, dir = 1, buns = 0 } = {}) {
    T = this.pace(T) * 1.15;
    const R = Math.max(3, r * Math.sqrt(this.d.width)), ms = new MeshSet();
    const c = this.at(R + 0.05);
    const st = new MeshSet(); disc(st, R, 0.6, 'top', 44); this.addStatic(st, c);
    pillar(ms, 'metal', 0.55, 1.3);
    for (let i = 0; i < arms; i++) this.arm(ms, (i / arms) * TAU, R * 0.93, 0.28, 0.45);
    this.mover('sweep', ms, (t) => ({ p: c, q: qAxis([0, 1, 0], (dir * this.m * t * TAU) / T) }));
    this.preHold(this.at(-1.2));
    this.w = R / 2;
    const f = fwd(this.yaw), rt = right(this.yaw);
    for (const a of [-1.1, -0.4, 0.4, 1.1]) this.way(add(c, add(mul(f, Math.sin(a) * R * 0.68), mul(rt, dir * this.m * Math.cos(a) * R * 0.68))), 5.5);
    this.bunRing(buns, R * 0.7, R);
    this.move(2 * R + 0.1);
    this.w = this.width(4);
    return this;
  }
  arm(ms, a, l, r, y) {
    const t = new MeshSet(); logZ(t, 'danger', r, l, 14);
    const q = qAxis([0, 1, 0], a), off = [0, y, -l / 2];
    this.append(ms, t, q, off, true);
  }
  // append mesh b into a, rotated by q after moving by off
  append(a, b, q, off, before) {
    for (const k in b.parts) {
      const s = b.parts[k], d = a.part(k), base = d.pos.length / 3;
      for (let i = 0; i < s.pos.length; i += 3) {
        const v = [s.pos[i], s.pos[i + 1], s.pos[i + 2]], n = [s.nor[i], s.nor[i + 1], s.nor[i + 2]];
        d.pos.push(...(before ? rot(q, add(v, off)) : add(rot(q, v), off))); d.nor.push(...rot(q, n));
      }
      for (const u of s.uv) d.uv.push(u);
      for (const i of s.idx) d.idx.push(base + i);
    }
  }
  addStatic(ms, off, q = [0, 0, 0, 1]) { this.append(this.stat, ms, q, off, false); }
  // hammers: n giant swinging balls over a straight piece
  hammers(n = 2, { gap = 5, T = 3.2, w = 4, amp = 60, h = 5, r = 1.0 } = {}) {
    T = this.pace(T);
    this.preHold(this.at(-0.4));
    for (let i = 0; i < n; i++) {
      const c = this.at(gap / 2, 0, h), yaw = this.yaw, ms = new MeshSet(), R = r;
      logZ(ms, 'metal', 0.45, 0.8, 14);
      const rod = new MeshSet(); pillar(rod, 'metal', 0.11, h - R - 0.5); this.append(ms, rod, [0, 0, 0, 1], [0, -(h - R - 0.5), 0]);
      sphere(ms, 'danger', R, [0, -(h - R - 0.15), 0], 18);
      const ph = i * 0.27;
      this.mover('swing', ms, (t) => ({ p: c, q: qMul(qYaw(yaw), qAxis([0, 0, 1], ((amp * Math.PI) / 180) * Math.sin((t / T + ph) * TAU))) }), { arch: { h, w: this.width(w) + 2.6, yaw, p: this.at(gap / 2) } });
      this.seg({ len: gap, w, v: 7 });
      this.hold(this.p);
    }
    return this;
  }
  // presses: n crispbread presses that stamp on the track
  presses(n = 2, { gap = 4.5, T = 3.4, w = 4 } = {}) {
    T = this.pace(T);
    const W = this.width(w);
    this.preHold(this.at(-0.4));
    for (let i = 0; i < n; i++) {
      const c = this.at(gap / 2), ms = new MeshSet(), q = qYaw(this.yaw), ph = i * 0.31;
      box(ms, W + 0.3, 1.2, 2.2, 'danger', 'danger');
      const rod = new MeshSet(); pillar(rod, 'metal', 0.35, 3.4); this.append(ms, rod, [0, 0, 0, 1], [0, 0, 0]);
      this.mover('press', ms, (t) => {
        const k = (((t / T + ph) % 1) + 1) % 1;
        const y = k < 0.5 ? 1 : k < 0.58 ? 1 - ((k - 0.5) / 0.08) ** 2 : k < 0.72 ? 0 : smooth((k - 0.72) / 0.28);
        return { p: [c[0], c[1] + 1.22 + y * 2.6, c[2]], q };
      }, { arch: { h: 5.6, w: W + 1.2, yaw: this.yaw, p: c } });
      this.seg({ len: gap, w, v: 7 });
      this.hold(this.p);
    }
    return this;
  }
  // pushers: blocks that slide out from the side and push the ball off
  pushers(n = 3, { gap = 4, T = 3.6, w = 4 } = {}) {
    T = this.pace(T);
    const W = this.width(w);
    this.preHold(this.at(-0.4));
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1, r = mul(right(this.yaw), side), c = this.at(gap / 2, 0, 1.25), q = qYaw(this.yaw), ph = i * 0.4, ms = new MeshSet();
      box(ms, W * 0.9, 1.15, 1.8, 'danger', 'danger');
      this.mover('push', ms, (t) => {
        const k = 0.5 + 0.5 * clamp(1.6 * Math.sin((t / T + ph) * TAU), -1, 1);
        return { p: mad(c, r, W * 0.98 - k * W * 0.72), q };
      });
      this.seg({ len: gap, w, v: 7 });
      this.hold(this.p);
    }
    return this;
  }
  rocker(l = 8, { w = 4, amp = 14, T = 5, mat = 'topB', buns = 0 } = {}) {
    T = this.pace(T);
    const W = this.width(w), ms = new MeshSet(), c = this.at(l / 2 + 0.1), f = fwd(this.yaw), q = qYaw(this.yaw);
    box(ms, W, 0.6, l, mat);
    const m = this.mover('rock', ms, (t) => ({ p: c, q: qMul(qAxis(f, ((amp * Math.PI) / 180) * Math.sin((t / T) * TAU)), q) }));
    this.preHold(this.at(-0.8));
    this.w = W * 0.7;
    for (const k of [-0.35, 0, 0.35]) this.way(mad(c, f, k * l), 5);
    for (let i = 0; i < buns; i++) this.buns.push({ p: [0, 0.75, ((i + 0.5) / buns - 0.5) * -l * 0.8], n: 1, mover: m.id });
    this.move(l + 0.2);
    return this;
  }
  // log: a slowly rotating cylinder to balance along
  log(l = 8, { r = 1.6, T = 14, dir = 1, buns = 0 } = {}) {
    T = this.pace(T);
    const R = r * Math.sqrt(this.d.width) + 0.2, ms = new MeshSet(), f = fwd(this.yaw), c = this.at(l / 2 + 0.1, 0, -R), q = qYaw(this.yaw);
    logZ(ms, 'log', R, l);
    this.mover('log', ms, (t) => ({ p: c, q: qMul(qAxis(f, (dir * this.m * t * TAU) / T), q) }));
    this.preHold(this.at(-0.8));
    this.w = 1.2;
    for (let i = 1; i <= Math.ceil(l / 1.5); i++) this.way(this.at((i * l) / Math.ceil(l / 1.5)), 4.4);
    this.bunLine(buns, l);
    this.move(l + 0.2);
    return this;
  }
  // tiles drawn as text, one row per line, first row nearest:
  // '#' tile, '.' hole, 'c' crumbling, 'i' ice, 'W' wall, 'o' tile with bun,
  // 'O' tile with cake, 'S' sticky. Enter/leave at the centre column.
  tiles(rows, { s = 2, v } = {}) {
    s = this.width(s); if (s < 1.45) s = 1.45;
    const nc = Math.max(...rows.map((r) => r.length)), mid = (nc - 1) / 2, H = rows.length;
    const cell = (r, c) => (rows[r] && rows[r][this.m < 0 ? nc - 1 - c : c]) || '.';
    const pos = (r, c) => mad(mad(this.p, fwd(this.yaw), (r + 0.5) * s), right(this.yaw), (c - mid) * s);
    const q = qYaw(this.yaw);
    for (let r = 0; r < H; r++) for (let c = 0; c < nc; c++) {
      const k = cell(r, c);
      if (k === '.') continue;
      const P = pos(r, c), ms = new MeshSet();
      if (k === 'c') {
        box(ms, s * 0.97, 0.35, s * 0.97, 'crumble', 'crumble');
        this.mover('crumble', ms, () => ({ p: P, q }), { crumble: 0.95 / Math.sqrt(this.d.pace) });
      } else {
        box(ms, s, k === 'W' ? 1.8 : 0.6, s, k === 'i' ? 'ice' : k === 'S' ? 'sticky' : (r + c) % 2 ? 'top' : 'topB', k === 'W' ? 'wall' : 'edge');
        this.addStatic(ms, k === 'W' ? add(P, [0, 1.2, 0]) : P, q);
      }
      if (k === 'o' || k === 'O') this.bun(P, k === 'O' ? 10 : 1);
    }
    // shortest path from the entry to the exit column (breadth first)
    const ok = (r, c) => r >= 0 && r < H && c >= 0 && c < nc && !'.W'.includes(cell(r, c));
    const cc = Math.round(mid), prev = new Map(), queue = [[0, cc]], key = (r, c) => r * 100 + c;
    prev.set(key(0, cc), null);
    let end = null;
    while (queue.length) {
      const [r, c] = queue.shift();
      if (r === H - 1 && c === cc) { end = [r, c]; break; }
      for (const [dr, dc] of [[1, 0], [0, 1], [0, -1], [-1, 0]]) if (ok(r + dr, c + dc) && !prev.has(key(r + dr, c + dc))) { prev.set(key(r + dr, c + dc), [r, c]); queue.push([r + dr, c + dc]); }
    }
    if (end) {
      const path = [];
      for (let e = end; e; e = prev.get(key(...e))) path.unshift(e);
      this.w = s;
      path.forEach(([r, c], i) => {
        const a = path[i - 1], b = path[i + 1], corner = a && b && (a[0] !== b[0] && a[1] !== b[1]);
        this.way(pos(r, c), v ?? (corner ? 2.2 : 3.2));
      });
      this.way(this.at(H * s), 3.4);
    } else if (this.rec) throw new Error('tiles: no path');
    this.move(H * s);
    return this;
  }
  // bumpers: a plaza with bouncing pins; rows is like tiles, 'B' = bumper
  bumpers(rows, { s = 2.2, w } = {}) {
    s *= Math.sqrt(this.d.width);
    const nc = rows[0].length, W = w ? this.width(w) : nc * s, H = rows.length, L = H * s;
    const base = this.at(0), yaw = this.yaw, rail = W;
    const wasRec = this.rec; this.rec = false; this.seg({ len: L, w: rail, raw: true, rail: this.d.i >= 4 ? '' : 'LR' }); this.rec = wasRec;
    const pos = (r, c) => mad(mad(base, fwd(yaw), (r + 0.5) * s), right(yaw), (c - (nc - 1) / 2) * s * this.m);
    let cur = (nc - 1) / 2;
    this.w = 0.6;
    rows.forEach((row, r) => {
      const open = [];
      for (let c = 0; c < nc; c++) {
        if (row[c] === 'B') {
          const ms = new MeshSet(); pillar(ms, 'bumper', 0.55, 1.1);
          const P = pos(r, c); this.mover('bumper', ms, () => ({ p: P, q: [0, 0, 0, 1] }), { bounce: 7 });
        } else { open.push(c); if (row[c] === 'o') this.bun(pos(r, c)); }
      }
      cur = open.reduce((a, b) => (Math.abs(b - cur) < Math.abs(a - cur) ? b : a));
      this.way(pos(r, cur), 2.8);
    });
    this.way(this.p, 4);
    return this;
  }
  // spring: a jump pad throwing the ball over a gap of length dist
  spring(dist = 8, dy = 0, { w = 5, pad = 4 } = {}) {
    this.preHold(this.at(-0.5));
    const g = 16, h = Math.max(3, dy + 2.4), vy = Math.sqrt(2 * g * h);
    const air = vy / g + Math.sqrt((2 * (h - dy)) / g), vf = (dist + 1.6) / air;
    this.seg({ len: pad, w, v: vf });
    this.triggers.push({ type: 'spring', p: this.at(-0.9), yaw: this.yaw, hw: Math.min(1.6, this.width(w) / 2), hl: 0.8, vy, vf });
    this.way(this.at(-0.9), vf, { air: true });
    for (let i = 1; i < 5; i++) this.bun(this.at(-0.9 + (dist + 1.6) * (i / 5), 0, vy * air * (i / 5) - 0.5 * g * (air * i / 5) ** 2));
    this.gap(dist, dy);
    this.way(this.at(0.9), vf, { air: true });
    return this;
  }
  boost(v = 13, { w = 5, len = 4 } = {}) {
    this.seg({ len, w });
    this.triggers.push({ type: 'boost', p: this.at(-len / 2), yaw: this.yaw, hw: Math.min(1.8, this.width(w) / 2), hl: 1.4, v });
    return this;
  }
  // kicker: boost, ramp up and fly over a gap
  kicker(dist = 9, { v = 13, h = 1.6, drop = 1.2, w = 5 } = {}) {
    this.preHold(this.at(-0.5));
    this.boost(v, { w }); this.route.length && this.rec && (this.route[this.route.length - 1].v = v);
    this.seg({ len: 4.5, dy: h, linear: true, w, v, air: true });
    this.bunLine(3, dist * 0.8, 0, 0.8);
    this.gap(dist, -drop);
    this.way(this.at(3), v * 0.8, { air: true });
    return this;
  }
  // wind: a fan zone blowing sideways (or up, with dir 'u') across a piece
  wind(len, force = 3, { w = 5, side = 1, T = 0, ...o } = {}) {
    const p = this.at(len / 2, 0, 1.5), yaw = this.yaw;
    this.triggers.push({ type: 'wind', p, yaw, hw: this.width(w) / 2 + 1, hl: len / 2, hh: 2.5, f: mul(right(yaw), force * side * this.m), T: T && this.pace(T), side: side * this.m });
    return this.seg({ len, w, v: 4, ...o });
  }
  teleport(f, side, up, dyaw = 0) {
    const from = this.at(-1.2), yf = this.yaw;
    this.trim(from); this.way(from, 4, { warp: true });
    this.move(f, side, up); this.yaw += (dyaw * Math.PI) / 180 * this.m;
    this.triggers.push({ type: 'portal', p: from, yaw: yf, hw: 1, hl: 0.5, to: this.at(1.6), yawTo: this.yaw });
    this.way(this.at(1.8), 3.5);
    return this;
  }
  // bowl: roll into a funnel and drop through the hole to the level below
  bowl(R = 6, depth = 2, { drop = 4 } = {}) {
    R *= Math.sqrt(this.d.width);
    const hole = 1.25, ms = new MeshSet(), c = this.at(R + 0.05), pts = [], n = 10;
    for (let i = 0; i <= n; i++) { const t = i / n, r = lerp(hole, R, t); pts.push([r, depth * (Math.pow(t, 1.6) - 1)]); }
    const m = Array(n).fill('topB');
    pts.push([R + 0.15, -0.1], [R + 0.1, -0.5], [hole + 0.2, -depth - 0.5], [hole, -depth]); m.push('edge', 'edge', 'under', 'edge');
    lathe(ms, m, pts, 44); this.addStatic(ms, c);
    this.way(mad(c, fwd(this.yaw), -R * 0.7), 4); this.way(c, 3, { fall: true });
    this.bunRing(8, R * 0.7, R, -depth * 0.35);
    this.p = [c[0], c[1] - depth - drop, c[2]];
    const back = this.at(-3); this.p = back; const rec = this.rec; this.rec = false; this.seg({ len: 6, w: 6 }); this.rec = rec;
    this.way(this.at(-2.6), 2.5); this.way(this.p, 4);
    return this;
  }
  text(k) { this.decor.push({ type: 'sign', p: this.at(0, this.w / 2 + 0.7), yaw: this.yaw, k }); return this; }
  finish() {
    this.killY = this.minY - 7;
    return this;
  }
}
function rot(q, v) {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
