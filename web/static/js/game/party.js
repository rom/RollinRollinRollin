// Party games: race, bowling, glide-and-splat, and the bumper brawl.
import * as THREE from '../../vendor/three.bundle.min.js';
import { World, newBall, DT, R } from '../sim/physics.js';
import { buildLevel, RACES } from '../sim/levels.js';
import { Track, DIFFS } from '../sim/track.js';
import { MeshSet, box, disc } from '../sim/geom.js';
import { Bot } from '../sim/bot.js';
import { clamp, fwd, right, rng } from '../sim/math.js';
import { Stage, prop, M, toGeometry } from '../render/stage.js';
import { Roller, STATS } from './roller.js';
import { Arena, physicsRules } from './play.js';
import { CAST } from '../render/character.js';
import { settings, progress, saveProgress } from './settings.js';
import { fmt } from './run.js';
import { t } from '../i18n.js';

const others = (me, n) => { const l = CAST.filter((c) => c !== me); for (let i = l.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [l[i], l[j]] = [l[j], l[i]]; } return l.slice(0, n); };
const mine = () => ({ a: settings.ballA, b: settings.ballB, pattern: settings.pattern });
const level = (tr, world, id) => { tr.finish(); return { id, world, def: {}, stat: tr.stat, movers: tr.movers, triggers: tr.triggers, buns: tr.buns, goals: tr.goals, route: tr.route, decor: [], start: { p: tr.startP, yaw: tr.startYaw }, killY: tr.killY, gravity: 1, time: 60 }; };
const keyName = () => (settings.keys.jump[0] || 'Space').replace('Key', '');

class Party extends Arena {
  constructor(app, o) { super(app); this.o = o; this.pressed = 0; }
  act(a, src, pad) { if (a === 'jump') this.press(pad || 0); }
  press() {}
  open(lv, seed) { this.lv = lv; this.w = new World(lv, physicsRules(lv, 'classic', {})); this.e.setWorld(lv.world, lv, seed); this.e.envKey = null; this.stage = new Stage(lv, { goalText: t('goalsign') }); this.tiltG.add(this.stage.group); this.a.play(lv.world, lv.id); }
  names(n) { return Array.from({ length: n }, (_, i) => (n === 1 ? t('you') : t('player', i + 1))); }
}

// ------------------------------------------------------------------- race
export class Race extends Party {
  async load() {
    const o = this.o, d = RACES[o.track], lv = buildLevel(d, o.diff); this.open(lv, lv.id); const r = right(lv.start.yaw), f = fwd(lv.start.yaw), who = [o.char, ...others(o.char, 5)], base = { supereasy: 0.74, easy: 0.84, normal: 0.95, hard: 1.04, superhard: 1.11, insane: 1.18 }[o.diff];
    this.rs = await Promise.all(who.map(async (c, i) => { const s = STATS[c], lane = (i % 3) - 1, row = i < 3 ? 0 : 1, p = lv.start.p, b = newBall([p[0] + r[0] * lane * 1.7 - f[0] * (row * 1.6 - 1), p[1], p[2] + r[2] * lane * 1.7 - f[2] * (row * 1.6 - 1)], { mass: s.mass, speed: s.speed, grip: s.grip }); const v = await Roller.make(this.e, { char: c, lo: i > 0 || this.e.q.lo, shells: i ? Math.min(5, this.e.q.shells) : this.e.q.shells, ...(i ? {} : mine()) }); v.yaw = lv.start.yaw; return { c, b, v, i, pos: 0, wp: 0, bot: i ? new Bot(this.w, { noLook: true, skill: base * (0.94 + 0.03 * i), phase: i * 2.1 }) : null, done: 0, dead: 0 }; }));
    if (this.over) return this.dispose(); for (const x of this.rs) { this.e.scene.add(x.v.group); x.v.sync(x.b, 0); } this.b = this.rs[0].b; this.roller = this.rs[0].v; this.cam.snap(lv.start.yaw); this.time = 0; this.set('count'); this.n = 4; this.hud.party(this);
    const pr = [0]; lv.route.forEach((q, i) => { if (i) pr.push(pr[i - 1] + Math.hypot(q.p[0] - lv.route[i - 1].p[0], q.p[2] - lv.route[i - 1].p[2])); }); this.pr = pr; this.lvr = lv.route;
  }
  update(dt) {
    if (this.phase === 'load' || this.over) return; this.pt += dt; const w = this.w, me = this.rs[0]; let ix = 0, iz = 0;
    if (this.phase === 'count') { const n = 4 - Math.floor(this.pt / 0.85); if (n !== this.n) { this.n = n; if (n > 0) { this.hud.banner(String(n), 'ready'); this.a.sfx('count'); } else { this.hud.banner(t('go'), 'go'); this.a.sfx('go'); this.set('race'); } } }
    if (this.phase === 'race') { if (this.o.auto) me.bot ||= new Bot(this.w, { noLook: true, skill: 1 }); else [ix, iz] = this.cam.world(...this.app.input.move(0)); }
    this.acc = Math.min(0.1, this.acc + dt);
    while (this.acc >= DT) {
      this.acc -= DT; w.t += DT; const run = this.phase !== 'count'; if (run) this.time += DT;
      for (const x of this.rs) {
        const b = x.b; if (x.dead > 0) { x.dead -= DT; if (x.dead <= 0) this.respawn(x); continue; } let u = [0, 0]; if (run && !x.done) { u = x.bot ? x.bot.update(b) : [ix, iz]; if (x.bot && x.i) { const gap = x.wpd - (me.wpd || 0); const k = clamp(1 - gap * 0.006, 0.86, 1.12); u = [u[0] * k, u[1] * k]; } }
        const prev = [...b.p]; w.stepBall(b, u[0], u[1]); if (!run) { b.v[0] = b.v[2] = 0; } if (x.done) { b.v[0] *= 0.985; b.v[2] *= 0.985; }
        if (!x.done && w.goalHit(b, prev)) this.finish(x); if (w.fallen(b) || b.p[1] < (this.lvr[x.wp]?.p[1] ?? 0) - 9) { if (x.done) { b.v = [0, 0, 0]; b.p[1] += 3; } else { x.dead = 0.9; if (!x.i) { this.a.sfx('fall'); this.hud.banner(t('fallout'), 'fall'); } } }
        this.track(x);
      }
      w.pairs(this.rs.map((x) => ({ __proto__: x.b, p: x.b.p, v: x.b.v, mass: x.b.mass, dead: x.dead > 0 || x.done })).map((q, i) => { q.dead = this.rs[i].dead > 0 || !!this.rs[i].done; return q; }));
    }
    this.events(w, me.b); this.tilt(me.b.p, me.done ? 0 : me.b.tilt[0], me.done ? 0 : me.b.tilt[1]);
    const q = this.tq, c = this.tiltG.position; for (const x of this.rs) { x.v.sync(x.b, dt, { anim: x.done ? (x.pos < 3 ? 'dance' : 'sad') : undefined }); x.v.group.visible = x.dead <= 0; if (x.i) x.v.group.position.sub(c).applyQuaternion(q).add(c); }
    [...this.rs].sort((a, b) => (a.done || 1e9) - (b.done || 1e9) || b.wpd - a.wpd).forEach((x, i) => { x.pos = i; });
    const s = Math.hypot(me.b.v[0], me.b.v[2]); this.a.roll(me.dead > 0 ? 0 : s, me.b.ground); this.cam.update(me.b, dt, { tilt: me.b.tilt }); this.stage.update(w, w.t, dt); this.fx.update(dt, this.e.h); this.e.focus.set(...me.b.p); this.hud.race(this, s);
    if (this.phase === 'end' && this.pt > 4 && !this.done) { this.done = true; const ms = Math.round(me.done * 1000), k = `race${this.o.track + 1}|${this.o.diff}`; const best = !progress.best[k] || me.done < progress.best[k]; if (best) { progress.best[k] = me.done; saveProgress(); } this.o.onEnd({ title: () => t('place', me.pos + 1), win: me.pos === 0, lines: () => this.rs.slice().sort((a, b) => a.pos - b.pos).map((x) => [`${x.pos + 1}. ${t('c_' + x.c)}`, x.done ? fmt(x.done) : '…', x.i === 0]), score: Math.max(1, Math.round((1e6 - ms) * 1)), ms, level: this.o.track + 1, best }); }
  }
  track(x) { const r = this.lvr, p = x.b.p; for (let k = x.wp; k < Math.min(r.length, x.wp + 12); k++) if (r[k].mover === undefined && Math.hypot(r[k].p[0] - p[0], r[k].p[2] - p[2]) < 5 && Math.abs(r[k].p[1] - p[1]) < 4) x.wp = k; const q = r[x.wp], n = r[Math.min(r.length - 1, x.wp + 1)]; const L = Math.hypot(n.p[0] - q.p[0], n.p[2] - q.p[2]) || 1; x.wpd = this.pr[x.wp] + ((p[0] - q.p[0]) * (n.p[0] - q.p[0]) + (p[2] - q.p[2]) * (n.p[2] - q.p[2])) / L; }
  respawn(x) { let i = x.wp; while (i > 0 && (this.lvr[i].air || this.lvr[i].mover !== undefined)) i--; const q = this.lvr[i], n = this.lvr[Math.min(i + 1, this.lvr.length - 1)], b = newBall(q.p, x.b), y = Math.atan2(n.p[0] - q.p[0], -(n.p[2] - q.p[2])); Object.assign(x.b, b, { p: [q.p[0], q.p[1] + 1.4, q.p[2]], v: [0, 0, 0], tilt: [0, 0], carry: [0, 0, 0], air: 0, lastY: q.p[1], mass: x.b.mass }); x.v.yaw = y; if (x.bot) { x.bot.st = { i: i + 1, k: 1, stop: false, held: -1 }; } if (!x.i) this.cam.snap(y); this.fx.puff(x.b.p, '#ffffff', 12); }
  finish(x) { x.done = this.time; if (!x.i) { this.stage.tear(this.lv.goals[0], this.w.t); this.set('end'); this.a.sfx('goal'); this.hud.banner(t('finish'), 'goal'); this.fx.confetti(x.b.p, 220); } }
  dispose() { this.over = true; for (const x of this.rs || []) x.v.dispose(); this.roller = null; super.dispose(); }
}

// ---------------------------------------------------------------- bowling
let pinGeo;
export const pinGeometry = () => { // crispbread guards: moustache, bow tie and a paper hat
  if (pinGeo) return pinGeo; const pts = [[0, 0], [0.13, 0], [0.16, 0.05], [0.215, 0.27], [0.22, 0.38], [0.17, 0.58], [0.105, 0.73], [0.1, 0.8], [0.135, 0.92], [0.14, 1.0], [0.11, 1.08], [0, 1.12]].map((p) => new THREE.Vector2(...p));
  const S = (r, x = 14, y = 10) => new THREE.SphereGeometry(r, x, y), L = [[new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(44), 30), '#fdfaf2'], [new THREE.TorusGeometry(0.125, 0.022, 8, 28), '#d8261d', M(0, 0.7, 0, Math.PI / 2)], [new THREE.TorusGeometry(0.108, 0.022, 8, 28), '#d8261d', M(0, 0.78, 0, Math.PI / 2)]];
  for (const s of [-1, 1]) L.push([S(0.043), '#ffffff', M(s * 0.05, 1.0, 0.115)], [S(0.021), '#141414', M(s * 0.046, 0.998, 0.153)], [S(0.05), '#3a2418', M(s * 0.05, 0.915, 0.135, 0, 0, s * -0.35, 1.3, 0.42, 0.5)], [new THREE.ConeGeometry(0.05, 0.1, 10), '#d8261d', M(s * 0.055, 0.64, 0.16, 0, 0, s * Math.PI / 2)], [new THREE.BoxGeometry(0.07, 0.014, 0.02), '#3a2418', M(s * 0.052, 1.06, 0.14, 0, 0, s * -0.4)]);
  L.push([S(0.025), '#ff9a8a', M(0, 0.955, 0.15)], [new THREE.CylinderGeometry(0.1, 0.12, 0.13, 20), '#c98f4a', M(0, 1.14, 0)], [new THREE.CylinderGeometry(0.17, 0.17, 0.02, 24), '#c98f4a', M(0, 1.08, 0)]); return (pinGeo = prop(L));
};
export function bowlScore(rolls) { // running totals per frame, null while undecided
  const out = []; let i = 0, sum = 0;
  for (let f = 0; f < 10; f++) { const a = rolls[i], b = rolls[i + 1], c = rolls[i + 2]; if (a === undefined) { out.push(null); continue; } if (a === 10) { if (b === undefined || c === undefined) out.push(null); else out.push((sum += 10 + b + c)); i += 1; } else { if (b === undefined) { out.push(null); i += 2; continue; } if (a + b === 10) { if (c === undefined) out.push(null); else out.push((sum += 10 + c)); } else out.push((sum += a + b)); i += 2; } if (out[f] === null) for (; out.length < f + 1; ) out.push(null); }
  return out;
}
const LANE = 23, LW = 3.4;
export class Bowling extends Party {
  async load() {
    const T = new Track('normal', { seed: 'bowl' }); T.start(LW + 1.2, 5); const lane = new MeshSet(); box(lane, LW, 0.5, LANE + 5, 'top'); T.addStatic(lane, [0, 0.0, -(LANE + 5) / 2]);
    for (const s of [-1, 1]) { const g = new MeshSet(); box(g, 0.9, 0.3, LANE + 5, 'edge'); T.addStatic(g, [s * (LW / 2 + 0.45), -0.55, -(LANE + 5) / 2]); const k = new MeshSet(); box(k, 0.3, 1.2, LANE + 9, 'rail', 'rail'); T.addStatic(k, [s * (LW / 2 + 1.05), 0.35, -(LANE + 5) / 2]); }
    const bk = new MeshSet(); box(bk, LW + 2.6, 3.4, 0.4, 'wall', 'wall'); T.addStatic(bk, [0, 2.6, -LANE - 5.2]); const roof = new MeshSet(); box(roof, LW + 2.9, 1.2, 1.4, 'rail', 'wall'); T.addStatic(roof, [0, 3.6, -LANE + 0.9]); T.minY = -1;
    const lv = level(T, this.o.world || 'beach', 'bowling'); for (let z = 8; z > -LANE - 10; z -= 3) for (const x of [-3, 3]) lv.route.push({ p: [x, 0, z] }); // no trees on the lane
    this.open(lv, 'bowling');
    this.ps = this.names(this.o.players).map((n, i) => ({ n, c: i ? others(this.o.char, 8)[i] : this.o.char, rolls: [], frames: Array.from({ length: 10 }, () => []) })); const cs = others(this.o.char, 4); this.ps.forEach((p, i) => { p.c = i ? cs[i - 1] : this.o.char; });
    this.rollers = await Promise.all(this.ps.map((p, i) => Roller.make(this.e, { char: p.c, ...(i ? {} : mine()) }))); if (this.over) return this.dispose(); this.rollers.forEach((r) => { this.e.scene.add(r.group); r.group.visible = false; });
    this.pm = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.25, clearcoat: 0.8 }); this.pins = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(pinGeometry(), this.pm); m.castShadow = true; m.scale.setScalar(1.25); this.tiltG.add(m); return { m }; });
    const ar = new THREE.Shape(); ar.moveTo(-0.12, 0); ar.lineTo(-0.12, 2.6); ar.lineTo(-0.36, 2.6); ar.lineTo(0, 3.4); ar.lineTo(0.36, 2.6); ar.lineTo(0.12, 2.6); ar.lineTo(0.12, 0); this.arrow = new THREE.Mesh(new THREE.ShapeGeometry(ar), new THREE.MeshBasicMaterial({ color: '#ffe14a', transparent: true, opacity: 0.85, side: THREE.DoubleSide })); this.arrow.rotation.x = -Math.PI / 2; const h = (this.arrowH = new THREE.Group()); h.add(this.arrow); this.e.scene.add(h);
    this.turn = 0; this.frame = 0; this.rack(); this.next(true); this.hud.party(this);
  }
  rack() { let i = 0; for (let r = 0; r < 4; r++) for (let k = 0; k <= r; k++) { const p = this.pins[i++]; Object.assign(p, { x: (k - r / 2) * 0.86, z: -LANE - r * 0.75, vx: 0, vz: 0, fall: 0, dir: 0, up: true, gone: false, drop: 1.6 + r * 0.2 }); } }
  get p() { return this.ps[this.turn]; }
  next(first) { const x = this.p; this.b = newBall([0, 0, 1.2]); this.rollers.forEach((r, i) => { r.group.visible = i === this.turn; }); this.roller = this.rollers[this.turn]; this.roller.yaw = 0; this.x = 0; this.ang = 0; this.pow = 0; this.cam.snap(0); this.set('pos'); if (first && this.ps.length > 1) this.hud.banner(t('turnof', x.n), 'ready'); this.hint(); }
  hint() { this.hud.hint(t('aimhint', keyName())); }
  press() { if (this.pt < 0.15) return; if (this.phase === 'pos') { this.set('aim'); this.a.sfx('ok'); } else if (this.phase === 'aim') { this.set('pow'); this.a.sfx('ok'); } else if (this.phase === 'pow') { const v = 8 + this.pow * 10; this.b.v = [Math.sin(this.ang) * v, 0, -Math.cos(this.ang) * v]; this.set('roll'); this.a.sfx('whoosh'); this.a.babble(this.p.c, 'jippiiii', 1.4); this.hud.hint(''); this.down0 = this.pins.filter((q) => q.up).length; } }
  update(dt) {
    if (this.phase === 'load' || this.over) return; this.pt += dt; const w = this.w, b = this.b, [mx] = this.app.input.move(0); const ph = this.phase;
    if (this.o.auto && ph !== 'roll' && ph !== 'score' && this.pt > 0.9) { if (ph === 'aim' ? Math.abs(this.ang) < 0.02 : ph === 'pow' ? this.pow > 0.8 : true) this.press(); }
    if (ph === 'pos') { this.x = clamp(this.x + mx * dt * 2.2, -LW / 2 + 0.55, LW / 2 - 0.55); b.p[0] = this.x; b.p[2] = 1.2; b.v = [0, 0, 0]; } else if (ph === 'aim') { this.ang = Math.sin(this.pt * 2.3) * 0.17; } else if (ph === 'pow') this.pow = 0.5 - 0.5 * Math.cos(this.pt * 3.4);
    this.acc = Math.min(0.1, this.acc + dt);
    while (this.acc >= DT) { this.acc -= DT; w.t += DT; w.stepBall(b, this.phase === 'roll' && b.p[2] > -LANE + 1 ? mx * 0.28 : 0, 0); if (this.phase === 'roll') this.simPins(); else if (this.phase === 'score') { this.simPins(); } }
    this.events(w, b); if (this.phase === 'roll') { const slow = Math.hypot(b.v[0], b.v[2]) < 0.4; if (this.pt > 8 || (b.p[2] < -LANE - 2.5 && this.pt > 1) || (slow && this.pt > 1.5) || w.fallen(b)) { if ((this.wait = (this.wait || 0) + dt) > 1.6) { this.wait = 0; this.score(); } } }
    for (const p of this.pins) { p.drop = Math.max(0, p.drop - dt * 2.4); const y = (p.gone ? -9 : 0) + p.drop ** 2; const a = Math.min(1, p.fall) * 1.5; p.m.position.set(p.x, y + Math.sin(a) * 0.2, p.z); p.m.quaternion.setFromAxisAngle(new THREE.Vector3(Math.cos(p.dir), 0, -Math.sin(p.dir)), a); if (p.up && Math.hypot(b.p[0] - p.x, b.p[2] - p.z) < 5 && this.phase === 'roll') p.m.rotation.z = Math.sin(w.t * 40 + p.x * 9) * 0.05; }
    this.arrowH.visible = ['pos', 'aim', 'pow'].includes(this.phase); this.arrowH.position.set(b.p[0], 0.04, b.p[2]); this.arrowH.rotation.y = -this.ang; this.arrow.scale.y = this.phase === 'pow' ? 0.4 + this.pow * 1.2 : 1; this.arrow.material.color.setHSL(0.15 - (this.phase === 'pow' ? this.pow * 0.15 : 0), 1, 0.6);
    this.tilt(b.p, this.phase === 'roll' ? b.tilt[0] : 0, 0); this.roller.sync(b, dt, { anim: this.phase === 'score' ? (this.good ? 'cheer' : 'sad') : this.phase === 'roll' ? undefined : 'balance', face: this.phase === 'score' ? Math.PI : this.phase === 'roll' ? undefined : this.ang }); this.a.roll(this.phase === 'roll' ? Math.hypot(b.v[0], b.v[2]) : 0, b.ground);
    const c = this.e.cam, z = Math.max(b.p[2], -LANE + 3.4); c.up.set(0, 1, 0); if (this.phase === 'score') c.position.lerp(new THREE.Vector3(1.6, 2, -LANE + 3.5), dt * 2); else c.position.lerp(new THREE.Vector3(b.p[0] * 0.6, 2.2, z + 4.8), Math.min(1, dt * 6)); this.look ||= new THREE.Vector3(0, 0, -6); this.look.lerp(new THREE.Vector3(b.p[0] * 0.5, 0.5, Math.max(z - 7, -LANE - 1)), Math.min(1, dt * 5)); c.lookAt(this.look);
    this.stage.update(w, w.t, dt); this.fx.update(dt, this.e.h); this.e.focus.set(0, 0, Math.max(-LANE + 2, b.p[2] - 6)); this.hud.bowl(this); if (this.phase === 'score' && this.pt > 2.4) this.advance();
  }
  simPins() {
    const b = this.b, P = this.pins, bump = (p, nx, nz, v) => { p.vx += nx * v; p.vz += nz * v; if (p.up && v > 0.35) { p.up = false; p.dir = Math.atan2(p.vx, p.vz); this.a.sfx('pin', Math.min(3, v / 3)); this.fx.hit([p.x, 0.8, p.z], Math.min(9, v)); } };
    for (const p of P) { if (p.gone) continue; const dx = p.x - b.p[0], dz = p.z - b.p[2], d = Math.hypot(dx, dz), m = R + (p.up ? 0.24 : 0.2); if (d < m && b.p[1] < 1.6 && d > 1e-4) { const nx = dx / d, nz = dz / d, v = (b.v[0] - p.vx) * nx + (b.v[2] - p.vz) * nz; if (v > 0) { bump(p, nx, nz, v * 1.45); b.v[0] -= nx * v * 0.17; b.v[2] -= nz * v * 0.17; } p.x += nx * (m - d); p.z += nz * (m - d); } }
    for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) { const p = P[i], q = P[j]; if (p.gone || q.gone) continue; const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), m = (p.up ? 0.26 : 0.4) + (q.up ? 0.26 : 0.4); if (d < m && d > 1e-4) { const nx = dx / d, nz = dz / d, v = (p.vx - q.vx) * nx + (p.vz - q.vz) * nz; if (v > 0) { const J = v * 0.86; bump(q, nx, nz, J); p.vx -= nx * J; p.vz -= nz * J; if (p.up && J > 0.5) bump(p, -nx, -nz, 0.4); } if (!p.up && !q.up) { const k = (m - d) * 0.06; p.x -= nx * k; p.z -= nz * k; q.x += nx * k; q.z += nz * k; } } }
    for (const p of P) { const f = Math.exp(-DT * 1.7); p.vx *= f; p.vz *= f; p.x += p.vx * DT; p.z += p.vz * DT; if (!p.up) p.fall = Math.min(1, p.fall + DT * 4); const W = LW / 2 + 0.7; if (Math.abs(p.x) > W) { p.x = Math.sign(p.x) * W; p.vx *= -0.4; } if (p.z < -LANE - 4.7) { p.z = -LANE - 4.7; p.vz *= -0.4; } if (p.up && Math.hypot(p.vx, p.vz) > 0.7) { p.up = false; p.dir = Math.atan2(p.vx, p.vz); } }
  }
  score() {
    const x = this.p, f = x.frames[this.frame], left = this.pins.filter((p) => p.up).length, n = this.down0 - left; f.push(n); x.rolls.push(n); this.set('score'); const sum = f.reduce((a, b) => a + b, 0); this.good = n > 4; const strike = this.down0 === 10 && n === 10, spare = !strike && left === 0;
    this.hud.banner(strike ? t('strike') : spare ? t('spare') : n ? t('pins', n) : t('gutter'), strike || spare ? 'goal' : 'ready'); if (strike || spare) { this.a.sfx('goal'); this.fx.confetti([0, 1.5, -LANE], 200); this.a.sfx('cheer'); } else if (!n) this.a.sfx('over'); this.a.babble(x.c, n > 4 ? 'jaaa hahaha' : 'åhh nej', 1.2);
    const last = this.frame === 9; this.again = last ? (f.length === 1 ? true : f.length === 2 ? f[0] === 10 || sum === 10 : false) : f.length === 1 && n < 10; this.clear = left === 0 || !this.again;
  }
  advance() {
    if (this.clear) this.rack(); else for (const p of this.pins) if (!p.up) p.gone = true; if (this.again) return this.next(); this.turn = (this.turn + 1) % this.ps.length; if (!this.turn) this.frame++;
    if (this.frame > 9) { if (this.done) return; this.done = true; this.set('end'); const s = this.ps.map((p) => ({ n: p.n, s: bowlScore(p.rolls)[9] || 0, c: p.c })).sort((a, b) => b.s - a.s); return this.o.onEnd({ title: () => this.ps.length > 1 ? t('wins', s[0].n) : t('points', s[0].s), win: s[0].s >= 100 || this.ps.length > 1, lines: () => s.map((x) => [x.n, x.s, false]), score: s[0].s, best: false }); } this.next(true);
  }
  dispose() { this.over = true; for (const r of this.rollers || []) r.dispose(); this.roller = null; this.arrowH?.removeFromParent(); this.pm?.dispose(); super.dispose(); }
}

// ----------------------------------------------------------------- target
const RINGS = [[1.1, 500, '#ffd23c'], [2.4, 200, '#ff3b5c'], [4, 100, '#ffffff'], [5.8, 50, '#2f7bff']];
export class Target extends Party {
  async load() {
    const T = new Track('normal', { seed: 'target' }); T.start(5, 6); T.p[1] = 0; T.seg({ len: 26, dy: -10, w: 4.5, linear: false, rail: 'LR' }); T.seg({ len: 5, w: 4.5, rail: 'LR' }); T.seg({ len: 5, dy: 2, w: 4.5, rail: 'LR' }); const lip = [...T.p]; T.minY = -34; const lv = level(T, this.o.world || 'sky', 'target'); this.lip = lip; this.ty = lip[1] - 16; lv.killY = this.ty - 6; for (let i = 0; i < 8; i++) for (const x of [-14, 0, 14]) lv.route.push({ p: [x, lip[1] - i * 2, lip[2] - 10 - i * 11] }); // keeps the clouds out of the way
    this.open(lv, 'target'); const g = (this.tg = new THREE.Group()), ms = new MeshSet(); disc(ms, RINGS[3][0], 0.7, 'edge', 60); for (const k in ms.parts) { const m = new THREE.Mesh(toGeometry(ms.parts[k]), new THREE.MeshStandardMaterial({ color: '#8a6240', roughness: 0.8 })); m.receiveShadow = m.castShadow = true; g.add(m); }
    RINGS.slice().reverse().forEach(([r, , c], i) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 64), new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, emissive: c, emissiveIntensity: 0.12 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.03 + i * 0.02; m.receiveShadow = true; g.add(m); });
    const fl = new THREE.Mesh(prop([[new THREE.CylinderGeometry(0.04, 0.04, 4, 8), '#ffffff', M(0, 2, 0)], [new THREE.PlaneGeometry(1.2, 0.7), '#ff3b5c', M(0.6, 3.6, 0)]]), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide })); fl.position.set(RINGS[3][0], 0, 0); g.add(fl); this.stage.group.add(g);
    const cs = others(this.o.char, 4); this.ps = this.names(this.o.players).map((n, i) => ({ n, c: i ? cs[i - 1] : this.o.char, s: [] })); this.rollers = await Promise.all(this.ps.map((p, i) => Roller.make(this.e, { char: p.c, ...(i ? {} : mine()) }))); if (this.over) return this.dispose(); this.rollers.forEach((r) => this.e.scene.add(r.group));
    this.wing = [-1, 1].map((s) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.52, 36, 18, 0, Math.PI), new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.55, roughness: 0.05, clearcoat: 1, side: THREE.DoubleSide })); m.scale.set(1.35, 1, 0.42); m.rotation.x = -Math.PI / 2; const h = new THREE.Group(); m.position.x = s * 0.72; h.add(m); return h; });
    this.r = rng((Math.random() * 1e9) | 0); this.turn = 0; this.rn = 0; this.next(); this.hud.party(this);
  }
  get p() { return this.ps[this.turn]; }
  next() { const lv = this.lv; this.b = newBall(lv.start.p); this.rollers.forEach((r, i) => { r.group.visible = i === this.turn; }); this.roller = this.rollers[this.turn]; this.roller.yaw = 0; for (const h of this.wing) this.roller.group.add(h); this.openB = false; this.k = 0; this.hdg = 0; const d = 52 + this.r() * 24, x = (this.r() - 0.5) * 26; if (this.turn === 0) { this.T = [this.lip[0] + x, this.ty, this.lip[2] - d]; this.wind = [(this.r() - 0.5) * 3.4, (this.r() - 0.5) * 1.6]; } this.tg.position.set(...this.T); this.cam.snap(0); this.set('roll'); if (this.ps.length > 1) this.hud.banner(t('turnof', this.p.n), 'ready'); this.hud.hint(t('glidehint', keyName())); this.time = 0; this.landed = false; }
  press() { if (this.phase === 'roll' && !this.b.ground && !this.landed) { this.openB = !this.openB; this.a.sfx('glide'); this.fx.puff(this.b.p, '#ffffff', 8); if (this.openB) this.hdg = Math.atan2(this.b.v[0], -this.b.v[2]); } }
  update(dt) {
    if (this.phase === 'load' || this.over) return; this.pt += dt; this.time += dt; const w = this.w, b = this.b; let [mx, my] = this.app.input.move(0); const T = this.T;
    if (this.o.auto) { my = -1; mx = 0; if (!b.ground && b.p[2] < this.lip[2] - 1) { if (!this.openB && !this.drop && b.v[1] < 0) this.press(); mx = clamp((Math.atan2(T[0] - b.p[0], -(T[2] - b.p[2])) - this.hdg) * 3, -1, 1); const dd = Math.hypot(T[0] - b.p[0], T[2] - b.p[2]), hh = b.p[1] - T[1]; if (this.openB) { const q = dd / Math.max(0.1, hh); my = q < 2.7 ? 1 : q < 4.6 ? -1 : 0; const v = Math.hypot(b.v[0], b.v[2]); if (dd < v * Math.sqrt(hh / 8) + v / 2.4 && hh < 7 && dd < 9) { this.drop = true; this.press(); } } } else this.drop = false; }
    this.acc = Math.min(0.1, this.acc + dt); this.k += ((this.openB ? 1 : 0) - this.k) * Math.min(1, dt * 9);
    while (this.acc >= DT) {
      this.acc -= DT; w.t += DT; if (this.phase !== 'roll') { if (this.landed) this.slide(); continue; }
      if (this.openB) { this.hdg += mx * 1.15 * DT; const s0 = Math.hypot(b.v[0], b.v[2]), dive = -my, want = clamp(11 + dive * 5.5, 5, 18), s = s0 + (want - s0) * 0.9 * DT, sink = -(1.7 + Math.max(0, dive) * 3.2 + (dive < 0 ? Math.max(0, 7 - s0) * 0.9 - 0.5 : 0)); b.v = [Math.sin(this.hdg) * s, b.v[1] + (sink - b.v[1]) * 3.2 * DT, -Math.cos(this.hdg) * s]; for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * DT; b.p[0] += this.wind[0] * DT; b.p[2] += this.wind[1] * DT; b.ground = false; b.air += DT; }
      else if (this.landed) this.slide(); else { const [ix, iz] = this.cam.world(mx, my); w.stepBall(b, ix, iz); }
      if (!this.landed && b.p[1] < T[1] + R + 0.12 && b.p[1] > T[1] - 1 && Math.hypot(b.p[0] - T[0], b.p[2] - T[2]) < RINGS[3][0]) { this.landed = true; if (this.openB) { b.v[0] *= 0.35; b.v[2] *= 0.35; } this.openB = false; b.p[1] = T[1] + R + 0.12; b.v[1] = 0; b.ground = true; this.a.sfx('hit', 8); this.fx.puff([b.p[0], T[1] + 0.2, b.p[2]], '#fff', 18, 3); }
      if (b.p[1] < T[1] - 4 || this.time > 45) { this.a.sfx('splash'); this.fx.burst(b.p, 60, 5, { size: 0.6, color: '#ffffff', life: 1.2, g: 9 }, 7); this.score(0); }
      else if (this.landed && Math.hypot(b.v[0], b.v[2]) < 0.12) { const d = Math.hypot(b.p[0] - T[0], b.p[2] - T[2]); this.score((RINGS.find(([r]) => d < r) || [0, 0])[1]); }
    }
    this.events(w, b); this.roller.sync(b, dt, { anim: this.phase === 'score' ? (this.pts > 60 ? 'cheer' : 'sad') : this.openB ? 'fly' : undefined, face: this.phase === 'score' ? this.cam.yaw + Math.PI : this.openB ? this.hdg : undefined }); this.roller.ball.group.visible = this.k < 0.5;
    this.wing.forEach((h, i) => { h.visible = this.k > 0.05; h.scale.setScalar(this.k || 0.001); h.rotation.set(0, -this.roller.yaw, 0); h.children[0].rotation.y = (i ? 1 : -1) * (0.15 + Math.sin(this.time * 6) * 0.06); h.children[0].material.color.copy(i ? this.roller.ball.u.uA.value : this.roller.ball.u.uB.value); }); if (this.openB) this.roller.group.rotation.z = 0;
    this.cam.update(b, dt, { zoom: this.openB ? 1.35 : 1 }); if (this.phase === 'roll') this.tilt(b.p, b.ground && !this.landed ? b.tilt[0] : 0, b.ground && !this.landed ? b.tilt[1] : 0); this.a.roll(b.ground ? Math.hypot(b.v[0], b.v[2]) : 0, b.ground); this.stage.update(w, w.t, dt); this.fx.update(dt, this.e.h); this.e.focus.set(...b.p); this.hud.target(this);
    if (this.phase === 'score' && this.pt > 2.6) { this.turn = (this.turn + 1) % this.ps.length; if (!this.turn) this.rn++; if (this.rn >= 5) { if (this.done) return; this.done = true; this.set('end'); const s = this.ps.map((p) => ({ n: p.n, s: p.s.reduce((a, c) => a + c, 0) })).sort((a, c) => c.s - a.s); this.o.onEnd({ title: () => this.ps.length > 1 ? t('wins', s[0].n) : t('points', s[0].s), win: s[0].s >= 500, lines: () => s.map((x) => [x.n, x.s, false]), score: s[0].s }); } else this.next(); }
  }
  slide() { const b = this.b, f = Math.exp(-2.4 * DT), T = this.T; b.v[0] *= f; b.v[2] *= f; b.p[0] += b.v[0] * DT; b.p[2] += b.v[2] * DT; const off = Math.hypot(b.p[0] - T[0], b.p[2] - T[2]) > RINGS[3][0]; if (off) { this.landed = false; b.ground = false; b.p[1] -= 0.2; } else { b.p[1] = T[1] + R + 0.1; b.ground = true; b.w = [b.v[2] / R, 0, -b.v[0] / R]; } }
  score(n) { if (this.phase === 'score') return; this.pts = n; this.p.s.push(n); this.set('score'); this.hud.banner(n ? t('points', n) : t('splash'), n > 60 ? 'goal' : 'fall'); this.a.sfx(n > 60 ? 'goal' : n ? 'ok' : 'over'); if (n >= 200) { this.fx.confetti(this.b.p, 160); this.a.sfx('cheer'); } this.hud.hint(''); }
  dispose() { this.over = true; for (const r of this.rollers || []) r.dispose(); this.roller = null; super.dispose(); }
}

// ------------------------------------------------------------------ fight
export class Fight extends Party {
  async load() {
    const T = new Track('normal', { seed: 'fight' }); T.start(3, 3); T.stat = new MeshSet(); const d = new MeshSet(); disc(d, 8.5, 0.8, 'top', 64); T.addStatic(d, [0, 0, 0]); T.minY = 0; for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283 + 0.785; const ms = new MeshSet(); disc(ms, 0.7, 0.9, 'bumper', 24); T.mover('bumper', ms, () => ({ p: [Math.cos(a) * 4.4, 0.75, Math.sin(a) * 4.4], q: [0, 0, 0, 1] }), { bounce: 6 }); }
    this.open(level(T, this.o.world || 'abstract', 'fight'), 'fight'); const n2 = this.o.players, who = [this.o.char, ...others(this.o.char, 3)];
    this.fs = await Promise.all(who.map(async (c, i) => { const s = STATS[c], v = await Roller.make(this.e, { char: c, lo: this.e.q.lo || i > 0, shells: Math.min(8, this.e.q.shells), ...(i ? {} : mine()) }); const g = this.glove(v.stats.a); v.group.add(g); return { c, i, v, g, s, wins: 0, human: i < n2, name: i < n2 ? this.names(n2)[i] : t('c_' + c), seed: Math.random() * 9 }; })); if (this.over) return this.dispose(); for (const f of this.fs) this.e.scene.add(f.v.group);
    this.rn = 0; this.lvl = { supereasy: 0.35, easy: 0.55, normal: 0.75, hard: 1, superhard: 1.2, insane: 1.45 }[this.o.diff]; this.round(); this.hud.party(this);
  }
  glove(c) { const g = new THREE.Group(), m = new THREE.Mesh(prop([[new THREE.SphereGeometry(0.3, 24, 18), '#ff2f45', M(0, 0, -0.1, 0, 0, 0, 1, 0.95, 1.15)], [new THREE.SphereGeometry(0.14, 16, 12), '#e0203a', M(0.2, 0.08, 0.02, 0, 0, 0, 0.9, 0.9, 1.4)], [new THREE.CylinderGeometry(0.19, 0.17, 0.18, 20), '#ffffff', M(0, 0, 0.24, Math.PI / 2)]]), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.8 })); m.castShadow = true; const pts = Array.from({ length: 90 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.6) * 0.1, Math.sin(i * 0.6) * 0.1, -i / 90)), sp = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 260, 0.02, 6), new THREE.MeshStandardMaterial({ color: '#d5dbe6', metalness: 0.9, roughness: 0.25 })); g.add(m, sp); g.userData = { m, sp }; void c; return g; }
  round() { this.rn++; this.fs.forEach((f, i) => { const a = (i / 4) * 6.283; f.b = newBall([Math.cos(a) * 6, 0, Math.sin(a) * 6], { mass: f.s.mass, speed: f.s.speed * 0.9, grip: f.s.grip * 1.6 }); f.yaw = Math.atan2(-Math.cos(a), Math.sin(a)); f.v.yaw = f.yaw; f.out = false; f.p = 0; f.cd = 0; f.ai = 0; f.v.group.visible = true; }); this.time = 45; this.set('count'); this.hud.banner(t('round', this.rn), 'ready'); this.hud.hint(t('fighthint', keyName())); this.b = this.fs[0].b; }
  press(pad) { const f = this.fs?.[pad && this.o.players > 1 ? 1 : 0]; if (f) this.punch(f); }
  act(a, src, pad) { if (a === 'jump') this.press(pad); else if (a === 'camera' && this.o.players > 1) this.punch(this.fs[1]); }
  punch(f) { if (f.out || f.cd > 0 || this.phase !== 'fight') return; f.p = 1e-4; f.cd = 0.75; f.hit = new Set(); this.a.sfx('whoosh'); }
  think(f) {
    const b = f.b, r = Math.hypot(b.p[0], b.p[2]); let T = null, bd = 1e9; for (const g of this.fs) if (g !== f && !g.out) { const d = Math.hypot(g.b.p[0] - b.p[0], g.b.p[2] - b.p[2]) + (g.human ? 0 : 1); if (d < bd) { bd = d; T = g; } } if (!T) return [0, 0];
    const dx = T.b.p[0] + T.b.v[0] * 0.25 - b.p[0], dz = T.b.p[2] + T.b.v[2] * 0.25 - b.p[2], d = Math.hypot(dx, dz) || 1; let x = dx / d, z = dz / d; const w = Math.sin(this.w.t * 1.3 + f.seed) * 0.5; [x, z] = [x - z * w, z + x * w]; const out = r + (b.p[0] * b.v[0] + b.p[2] * b.v[2]) / (r || 1) * 0.55; if (out > 6.6) { x = -b.p[0] / r * 1.6; z = -b.p[2] / r * 1.6; }
    if (d < 2.2) { let a = Math.atan2(dx, -dz) - f.yaw; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); f.ai += DT * this.lvl; if (a < 0.45 && f.ai > 0.28) { f.ai = 0; this.punch(f); } } const k = 0.55 + this.lvl * 0.35; return [x * k, z * k];
  }
  update(dt) {
    if (this.phase === 'load' || this.over) return; this.pt += dt; const w = this.w; if (this.phase === 'count' && this.pt > 1.3) { this.set('fight'); this.hud.banner(t('go'), 'go'); this.a.sfx('go'); } const two = this.o.players > 1, inp = this.fs.map((f) => (f.human && !this.o.auto ? this.app.input.move(f.i, two) : null));
    this.acc = Math.min(0.1, this.acc + dt);
    while (this.acc >= DT) {
      this.acc -= DT; w.t += DT; if (this.phase === 'fight') this.time -= DT;
      for (const f of this.fs) {
        if (f.out) continue; const b = f.b, u = this.phase !== 'fight' ? [0, 0] : inp[f.i] || this.think(f); w.stepBall(b, u[0], u[1]); const s = Math.hypot(b.v[0], b.v[2]); if (Math.hypot(...u) > 0.2 && !f.p) { let a = Math.atan2(u[0], -u[1]) - f.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); f.yaw += a * Math.min(1, DT * 9); } void s; f.cd -= DT;
        if (f.p) { f.p += DT / 0.32; const k = Math.sin(Math.min(1, f.p) * Math.PI) * 1.55, gx = b.p[0] + Math.sin(f.yaw) * (0.5 + k), gz = b.p[2] - Math.cos(f.yaw) * (0.5 + k); if (f.p < 0.7) for (const g of this.fs) { if (g === f || g.out || f.hit.has(g)) continue; const dx = g.b.p[0] - gx, dz = g.b.p[2] - gz, d = Math.hypot(dx, dz); if (d < 0.86 && Math.abs(g.b.p[1] - b.p[1]) < 1) { f.hit.add(g); const v = 10.5 / g.b.mass ** 0.5; g.b.v[0] += Math.sin(f.yaw) * v; g.b.v[2] -= Math.cos(f.yaw) * v; g.b.v[1] += 2.6; g.v.hit = 0.9; b.v[0] -= Math.sin(f.yaw) * 1.6; b.v[2] += Math.cos(f.yaw) * 1.6; this.a.sfx('punch'); this.fx.stars([gx, b.p[1] + 0.2, gz], 16); this.fx.hit([gx, b.p[1], gz], 10); this.cam.shake = 0.3; this.a.babble(g.c, 'aouuu', 1.4); if (f.human || g.human) this.app.input.rumble(0.9, 150); } } if (f.p >= 1) f.p = 0; }
        if (b.p[1] < -7) { f.out = true; f.v.group.visible = false; this.a.sfx('fall'); this.fx.puff(b.p, '#ffffff', 20, 3); if (this.phase === 'fight') this.check(); }
      }
      w.pairs(this.fs.filter((f) => !f.out).map((f) => f.b), 1);
    }
    if (this.phase === 'fight' && this.time <= 0) this.check(true); this.events(w);
    for (const f of this.fs) { if (f.out) continue; f.v.sync(f.b, dt, { anim: this.phase === 'won' ? 'floss' : f.p ? 'punch' : undefined, face: this.phase === 'won' ? Math.PI : f.yaw }); const k = f.p ? Math.sin(Math.min(1, f.p) * Math.PI) * 1.55 : 0, { m, sp } = f.g.userData; f.g.rotation.y = -f.v.yaw; m.position.set(0, -0.02, -0.72 - k); sp.position.z = -0.42; sp.scale.z = 0.08 + k; }
    const c = this.e.cam, al = this.fs.filter((f) => !f.out), mx = al.reduce((a, f) => a + f.b.p[0], 0) / (al.length || 1), mz = al.reduce((a, f) => a + f.b.p[2], 0) / (al.length || 1), sp = Math.max(4, ...al.map((f) => Math.hypot(f.b.p[0] - mx, f.b.p[2] - mz))), z = Math.max(1, 1.3 / c.aspect); c.up.set(0, 1, 0); c.position.lerp(new THREE.Vector3(mx * 0.5, (2.4 + sp * 0.66) * z, mz * 0.5 + (3.6 + sp * 0.92) * z), Math.min(1, dt * 3)); this.look ||= new THREE.Vector3(); this.look.lerp(new THREE.Vector3(mx * 0.7, 0, mz * 0.7), Math.min(1, dt * 3)); c.lookAt(this.look); this.cam.yaw = 0;
    this.stage.update(w, w.t, dt); this.fx.update(dt, this.e.h); this.e.focus.set(0, 0, 0); this.a.roll(3, true); this.hud.fight(this);
    if (this.phase === 'won' && this.pt > 3) { const top = this.fs.find((f) => f.wins >= 2); if (top || this.rn >= 5) { if (this.done) return; this.done = true; const s = this.fs.slice().sort((a, b) => b.wins - a.wins); this.o.onEnd({ title: () => t('wins', s[0].name), win: s[0].human, lines: () => s.map((f) => [f.name, '★'.repeat(f.wins) || '–', f.human]), score: Math.round((this.fs[0].wins * 1000 + (s[0].i === 0 ? 1000 : 0)) * DIFFS[this.o.diff].score) }); } else this.round(); }
  }
  check(time) { const al = this.fs.filter((f) => !f.out); if (al.length > 1 && !time) return; const win = al.length === 1 ? al[0] : al.sort((a, b) => Math.hypot(a.b.p[0], a.b.p[2]) - Math.hypot(b.b.p[0], b.b.p[2]))[0]; this.set('won'); if (win) { win.wins++; this.hud.banner(t('wins', win.name), win.human ? 'goal' : 'ready'); this.a.sfx(win.human ? 'goal' : 'ok'); this.fx.confetti([win.b.p[0], 1.5, win.b.p[2]], 140); } }
  dispose() { this.over = true; for (const f of this.fs || []) f.v.dispose(); this.roller = null; super.dispose(); }
}
export const PARTY = { race: Race, bowling: Bowling, target: Target, fight: Fight };
