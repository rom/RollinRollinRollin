// The bot follows a level's route. At decision points it simulates the next
// stretch ahead with the real physics and only goes when that works out, so
// it can time moving obstacles without any level-specific knowledge.
import { DT, G, MAXTILT, cloneBall } from './physics.js';
import { clamp } from './math.js';

export class Bot {
  constructor(world, o = {}) {
    this.w = world; this.route = world.level.route; this.i = 1; this.go = true; this.k = 1; this.think = 0;
    this.skill = o.skill ?? 1; this.look = o.look ?? 7; this.phase = o.phase ?? 0; this.lane = o.lane ?? 0;
    this.noLook = !!o.noLook; this.waited = 0;
    this.armed = !this.noLook; // the start itself is a decision point
    if (this.armed) this.go = false;
  }
  pos(r) { return r.mover === undefined ? r.p : this.w.moverPoint(r.mover, r.p); }
  // tilt wanted for the given state; advances st.i along the route
  steer(b, st) {
    const route = this.route;
    let r = route[st.i];
    if (!r) return [0, 0];
    let P = this.pos(r);
    for (let guard = 0; guard < 6; guard++) {
      const dx = P[0] - b.p[0], dz = P[2] - b.p[2], d = Math.hypot(dx, dz), prev = route[st.i - 1];
      if (r.warp && d > 2.5 && route[st.i + 1] && Math.hypot(route[st.i + 1].p[0] - b.p[0], route[st.i + 1].p[2] - b.p[2]) < d) { st.i++; r = route[st.i]; P = this.pos(r); continue; }
      let pass = d < (r.hold ? 0.35 : Math.min(0.9, 0.3 + r.w * 0.12));
      if (!pass && prev && !r.hold && prev.mover === undefined && !r.warp) {
        const ex = P[0] - prev.p[0], ez = P[2] - prev.p[2], L = Math.hypot(ex, ez) || 1;
        if ((dx * ex + dz * ez) / L < 0.05 && d < Math.max(1.5, r.w)) pass = true;
      }
      if (!pass || !route[st.i + 1]) break;
      if (r.fall && b.p[1] > P[1] - 2.5) break;
      if (r.hold) { st.held = st.i; if (st.stop) break; }
      if (r.warp) break;
      st.i++; r = route[st.i]; P = this.pos(r);
    }
    // the point to aim for lies a little ahead along the route
    const prev = route[st.i - 1] || r, next = route[st.i + 1] || r;
    let dx = P[0] - b.p[0], dz = P[2] - b.p[2], d = Math.hypot(dx, dz) || 1e-6;
    let v = r.v * st.k;
    for (let j = st.i + 1, D = d, a = P; j < st.i + 6 && route[j] && !r.air; j++) { // brake early for what comes next
      const n = route[j]; if (n.air || n.mover !== undefined) break;
      v = Math.min(v, Math.sqrt(n.v * n.v * st.k * st.k + 2 * 3.0 * D));
      D += Math.hypot(n.p[0] - a[0], n.p[2] - a[2]); a = n.p;
      if (n.hold && st.stop) { v = Math.min(v, Math.sqrt(2 * 2.4 * D) * 0.9); break; }
    }
    // slow down for sharp corners and stop at decision points
    if (r.hold && st.stop) v = Math.min(v, Math.sqrt(2 * 2.4 * d) * 0.9, d * 2.4);
    else if (next !== r && r.mover === undefined && next.mover === undefined && !r.air) {
      const nx = next.p[0] - P[0], nz = next.p[2] - P[2], nl = Math.hypot(nx, nz) || 1, c = (dx * nx + dz * nz) / (d * nl);
      if (c < 0.9 && nl > 0.5) v = Math.min(v, 1.6 + 2.2 * Math.max(0, c) + d * 1.5);
    }
    if (r.end) v = r.v;
    // cross-track correction
    let ux = dx / d, uz = dz / d;
    if (prev !== r && prev.mover === undefined && r.mover === undefined && d > 0.8 && !prev.warp) {
      const ex = P[0] - prev.p[0], ez = P[2] - prev.p[2], L = Math.hypot(ex, ez);
      if (L > 0.3 && dx * ex + dz * ez > 0.4 * L) { const tx = ex / L, tz = ez / L, cr = (b.p[0] - prev.p[0]) * tz - (b.p[2] - prev.p[2]) * tx, k = clamp(cr * 0.9, -0.8, 0.8); ux = tx - tz * k; uz = tz + tx * k; const l = Math.hypot(ux, uz); ux /= l; uz /= l; }
    }
    const base = r.mover === undefined ? [0, 0, 0] : b.carry, a = 4.2;
    const ax = (ux * v + base[0] - b.v[0]) * a + b.v[0] * 0.4, az = (uz * v + base[2] - b.v[2]) * a + b.v[2] * 0.4;
    // feed the slope forward so ramps and banks do not push us off line
    const n = b.ground ? b.gn : [0, 1, 0], g = G * Math.sin(MAXTILT) * b.speed;
    return [(ax - n[0] * n[1] * G * this.w.rules.gravity) / g, (az - n[2] * n[1] * G * this.w.rules.gravity) / g];
  }
  // simulate from the current state until the next decision point
  trial(b, from, k) {
    const w = this.w, s = w.save(), c = cloneBall(b), st = { i: from, k, stop: true, held: -1 };
    let ok = false, T = 0;
    const max = this.look / Math.max(0.5, k);
    for (; T < max; T += DT) {
      const u = this.steer(c, st), prev = [c.p[0], c.p[1], c.p[2]];
      w.t += DT;
      w.stepBall(c, u[0], u[1], false, true);
      if (w.fallen(c)) break;
      if (w.goalHit(c, prev)) { ok = true; break; }
      if (st.held >= from) { ok = Math.hypot(c.v[0] - c.carry[0], c.v[2] - c.carry[2]) < 2.2 && c.ground; if (ok) break; }
    }
    w.load(s);
    return { ok, i: st.i, T, timeout: T >= max };
  }
  // returns the tilt input for this step
  update(b) {
    const st = this.st || (this.st = { i: this.i, k: 1, stop: true, held: -1 });
    if (this.noLook) { st.stop = false; st.k = this.skill; this.i = st.i; return this.noise(this.steer(b, st)); }
    if (!this.go) {
      this.waited += DT; this.think -= DT;
      if (this.think <= 0) {
        this.think = 0.12;
        const from = this.first ? st.i + 1 : (this.first = true, 1);
        const settled = Math.hypot(b.v[0] - b.carry[0], b.v[2] - b.carry[2]) < 1.2;
        if (settled) {
          for (const k of this.waited > 12 ? [1, 0.75, 1.25, 0.55, 1.5] : this.waited > 1 ? [1, 0.75, 1.25] : [1]) {
            const r = this.trial(b, from, k);
            if (r.ok || (this.waited > 40) || (r.timeout && r.i > from + 3)) { this.go = true; st.i = from; st.k = k; st.held = -1; this.waited = 0; break; }
          }
          if (!this.go) this.first = st.i === 1 && !st.moved ? false : true;
        }
      }
      if (!this.go) return this.stay(b, st);
    }
    st.moved = true;
    const u = this.steer(b, st);
    if (st.held === st.i) { this.go = false; this.think = 0; this.first = true; st.held = -1; }
    this.i = st.i;
    return u;
  }
  stay(b, st) {
    const r = this.route[st.moved ? st.i : 0], P = this.pos(r), g = G * Math.sin(MAXTILT);
    const n = b.ground ? b.gn : [0, 1, 0];
    return [((P[0] - b.p[0]) * 9 - (b.v[0] - b.carry[0]) * 5 - n[0] * n[1] * G) / g, ((P[2] - b.p[2]) * 9 - (b.v[2] - b.carry[2]) * 5 - n[2] * n[1] * G) / g];
  }
  noise(u) { const t = this.w.t, a = (1.15 - this.skill) * 0.5 + 0.08; return [u[0] + Math.sin(t * 1.7 + this.phase) * a, u[1] + Math.cos(t * 1.3 + this.phase * 2) * a]; }
}

// Run a level headless; used by tests and by the par time tool.
export function solve(world, newBall, limit = 120) {
  const b = newBall(world.level.start.p), bot = new Bot(world);
  while (world.t < limit) {
    const u = bot.update(b), prev = [...b.p];
    world.t += DT;
    world.stepBall(b, u[0], u[1], false, true);
    if (world.fallen(b)) return { ok: false, why: 'fell', t: world.t, i: bot.i, n: bot.route.length, p: b.p };
    const g = world.goalHit(b, prev); if (g) return { ok: true, t: world.t, goal: g.type };
  }
  return { ok: false, why: 'timeout', t: world.t, i: bot.i, n: bot.route.length, p: b.p };
}
