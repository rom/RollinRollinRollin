// One attempt at one level: intro flight, rolling, goal, fall or time up.
import * as THREE from '../../vendor/three.bundle.min.js';
import { World, newBall, DT, MAXTILT } from '../sim/physics.js';
import { buildLevel } from '../sim/levels.js';
import { DIFFS } from '../sim/track.js';
import { Bot } from '../sim/bot.js';
import { Stage } from '../render/stage.js';
import { Fx } from '../render/fx.js';
import { Roller, STATS } from './roller.js';
import { ChaseCam, CAMS } from './camera.js';
import { settings, save, progress } from './settings.js';
import { t, L } from '../i18n.js';

export const RULES = { classic: { score: 1 }, deluxe: { jump: true, score: 0.9 }, zen: { zen: true, score: 0.25 }, sudden: { lives: 1, score: 2 }, arcade: { time: 60, noLife: true, score: 1.25 } };
export const MODS = { mirror: 1.1, moon: 0.8, ice: 1.4, bouncy: 1.15, fast: 1.3, bighead: 1, dark: 1.4 };
export const multiplier = (rules, mods, diff) => RULES[rules].score * DIFFS[diff].score * Object.keys(MODS).reduce((a, k) => a * (mods[k] ? MODS[k] : 1), 1);
export function physicsRules(lv, rules, mods) { return { gravity: lv.gravity * (mods.moon ? 0.55 : 1), friction: mods.ice ? 0.28 : 1, bounce: mods.bouncy ? 0.82 : 0.35, jump: !!RULES[rules]?.jump }; }
const WATER = { beach: 11, woods: 10, jungle: 11 };

// Shared by levels and party games: things every 3D scene with balls needs.
export class Arena {
  constructor(app) { this.app = app; this.e = app.engine; this.hud = app.hud; this.a = app.audio; this.acc = 0; this.phase = 'load'; this.pt = 0; this.over = false; this.tiltG = new THREE.Group(); this.e.scene.add(this.tiltG); this.fx = new Fx(); this.e.scene.add(this.fx.points); this.cam = new ChaseCam(this.e.cam); this.tq = new THREE.Quaternion(); }
  set(p) { this.phase = p; this.pt = 0; }
  // Show the tilt by turning the stage around the ball.
  tilt(p, tx, tz) { const k = settings.tilt * 0.62 * MAXTILT, G = this.tiltG; this.tq.setFromEuler(new THREE.Euler(tz * k, 0, -tx * k)); G.position.set(p[0], p[1], p[2]); G.quaternion.copy(this.tq); if (this.stage) this.stage.group.position.set(-p[0], -p[1], -p[2]); }
  events(w, mine) {
    for (const e of w.events) {
      const near = !mine || e.ball === mine || e.a === mine || e.b === mine, a = this.a, p = e.p || e.ball?.p, k = near ? 1 : 0.3;
      if (e.type === 'hit') { const s = e.power * k; if (s > 2) a.sfx('hit', s); if (near && e.power > 3.5) { this.fx.hit(e.p, e.power); this.cam.shake = Math.min(0.5, e.power * 0.03); this.app.input.rumble(Math.min(1, e.power / 14), 90); } if (near && e.power > 8 && this.roller) this.roller.hit = 0.7; }
      else if (e.type === 'bumper') { if (near) a.sfx('bumper'); this.stage.bump(e.mover); this.fx.stars(p, 9); if (near) { this.cam.shake = 0.35; this.app.input.rumble(0.8, 120); } }
      else if (e.type === 'clack') { a.sfx('clack', e.power * k); this.fx.hit(e.p, e.power); }
      else if (e.type === 'crumble') { if (near || !e.ball) a.sfx('crumble'); this.fx.puff([e.p[0], e.p[1] + 0.2, e.p[2]], '#d9b48a', 8, 1, 0.4); }
      else if (e.type === 'boost') { if (near) { a.sfx('boost'); this.cam.shake = 0.18; } this.fx.burst(p, 14, 3, { size: 0.3, shape: 4, color: ['#ffd23c', '#ff8a3c'], life: 0.5, drag: 2 }); }
      else if (e.type === 'spring') { if (near) a.sfx('spring'); this.stage.sprung(e.p); this.fx.stars(e.p, 10); }
      else if (e.type === 'portal') { if (near) { a.sfx('portal'); this.cam.snap(e.yaw); this.app.hud.flash('#ffffff'); } this.fx.puff(e.p, '#6fc0ff', 16); this.fx.puff(e.to, '#ffb35a', 16); }
      else if (e.type === 'jump') { if (near) a.sfx('jump'); this.fx.puff([p[0], p[1] - 0.45, p[2]], '#ffffff', 8, 1.4, 0.3); }
    }
    w.events.length = 0;
  }
  dispose() { this.over = true; this.a.roll(0, false); this.stage?.dispose(); this.roller?.dispose(); this.tiltG.removeFromParent(); this.fx.points.removeFromParent(); this.fx.geo.dispose(); this.fx.mat.dispose(); this.lamp?.removeFromParent(); }
}

export class LevelPlay extends Arena {
  // o: {def, diff, rules, mods, mode, char, demo, ghost, first, onEnd}
  constructor(app, o) { super(app); this.o = { mods: {}, rules: 'classic', diff: 'normal', ...o }; }
  async load() {
    const o = this.o, e = this.e, lv = (this.lv = buildLevel(o.def, o.diff, { mirror: !!o.mods.mirror })), R = RULES[o.rules];
    this.w = new World(lv, physicsRules(lv, o.rules, o.mods)); if (e.envKey !== lv.id + o.diff + !!o.mods.mirror) { e.setWorld(lv.world, lv, lv.id); e.envKey = lv.id + o.diff + !!o.mods.mirror; }
    this.stage = new Stage(lv, { goalText: t('goalsign') }); this.tiltG.add(this.stage.group);
    this.roller = await Roller.make(e, { char: o.char, a: settings.ballA, b: settings.ballB, pattern: settings.pattern, bighead: o.mods.bighead }); if (this.over) return this.dispose(); e.scene.add(this.roller.group);
    const s = STATS[o.char]; this.b = newBall(lv.start.p, { speed: s.speed, grip: s.grip, mass: s.mass });
    this.limit = R.time || lv.time; this.untimed = R.zen || o.mode === 'practice' || o.mode === 'time'; this.time = 0; this.got = 0; this.max = lv.buns.reduce((a, b) => a + b.n, 0); this.left = lv.buns.length; this.taken = new Set();
    if (o.demo || o.auto) this.bot = new Bot(this.w); this.rec = [];
    if (o.ghost) { this.gh = o.ghost; this.gr = await Roller.make(e, { char: o.ghost.c, a: '#ffffff', b: '#cfe6ff', lo: true, shells: 0 }); this.gr.ball.opacity(0.45); this.gr.ch.group.visible = false; e.scene.add(this.gr.group); }
    e.dark(!!o.mods.dark); if (o.mods.dark) { this.lamp = new THREE.PointLight('#ffe2b0', 26, 15, 1.5); e.scene.add(this.lamp); }
    this.cam.snap(lv.start.yaw); this.roller.yaw = lv.start.yaw; this.a.play(lv.world, lv.id); this.a.rush = false;
    this.hud.level(this); this.set('intro'); this.intro = o.quick ? 0 : o.first ? 4.2 : 2.6; this.fly = lv.route.filter((r) => r.mover === undefined).map((r) => new THREE.Vector3(r.p[0], r.p[1] + 1, r.p[2])); this.curve = new THREE.CatmullRomCurve3(this.fly.filter((_, i, a) => i % 3 === 0 || i === a.length - 1), false, 'centripetal');
  }
  act(a) { if (a === 'camera') { settings.camera = CAMS[(CAMS.indexOf(settings.camera) + 1) % CAMS.length]; save(); this.hud.toast(t('cam', t('c_' + settings.camera))); } else if (a === 'jump' && this.phase === 'intro') this.pt = 99; else if (a === 'jump' && this.phase === 'play') this.jumpT = 0.12; else if (a === 'jump' && this.phase === 'goal' && this.pt > 1) this.pt = 99; }
  update(dt) {
    const w = this.w, b = this.b, lv = this.lv, ph = this.phase; if (ph === 'load' || this.over) return; this.pt += dt; const sim = this.o.mods.fast ? 1.2 : 1;
    const e = this.e; let ix = 0, iz = 0;
    if (ph === 'play' && !this.bot) { const [mx, my] = this.app.input.move(0); [ix, iz] = this.cam.world(mx, my); }
    this.acc = Math.min(0.1, this.acc + dt * sim); const jump = this.app.input.held('jump') || this.jumpT > 0; this.jumpT = Math.max(0, (this.jumpT || 0) - dt);
    while (this.acc >= DT) {
      this.acc -= DT; w.t += DT; if (ph === 'intro' || ph === 'ready') { w.stepBall(b, 0, 0, false, true); b.v[0] *= 0.9; b.v[2] *= 0.9; if (this.w.level.start) { b.p[0] = lv.start.p[0]; b.p[2] = lv.start.p[2]; } continue; }
      const prev = [...b.p];
      if (this.phase === 'play') {
        if (this.bot) [ix, iz] = this.bot.update(b); w.stepBall(b, ix, iz, jump && !this.bot); this.time += DT; if ((this.tick = (this.tick || 0) + 1) % 4 === 0 && this.rec.length < 16200) this.rec.push(Math.round(b.p[0] * 100), Math.round(b.p[1] * 100), Math.round(b.p[2] * 100));
        this.buns(); const g = w.goalHit(b, prev); if (g) { if (this.o.mode === 'buns' && this.left > 0) { b.v[0] *= -0.8; b.v[2] *= -0.8; b.p = prev; this.a.sfx('bumper'); this.hud.toast(t('locked', this.left)); } else this.goal(g); }
        else if (w.fallen(b)) this.fall(); else if (!this.untimed && this.time >= this.limit) this.timeup();
      } else if (this.phase === 'goal') { if (this.pt < 0.75) { b.v[0] *= 0.985; b.v[2] *= 0.985; w.stepBall(b, 0, 0); } else { b.v[1] += 26 * DT; b.v[0] *= 0.96; b.v[2] *= 0.96; for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * DT; b.ground = false; } } else if (this.phase === 'fall') { b.v[1] -= 16 * DT; for (let i = 0; i < 3; i++) b.p[i] += b.v[i] * DT; const wl = WATER[lv.world]; if (wl && !this.splashed && b.p[1] < this.e.env.low - wl) { this.splashed = true; this.a.sfx('splash'); this.fx.burst(b.p, 70, 6, { size: 0.5, color: ['#ffffff', '#c8f0ff'], life: 1.1, g: 12 }, 8); this.fx.burst(b.p, 6, 0.6, { size: 3, shape: 3, color: '#ffffff', life: 1.2 }); } } else w.stepBall(b, 0, 0);
    }
    this.events(w, b); const T = [b.tilt[0], b.tilt[1]]; if (this.phase === 'play') this.tilt(b.p, ...T); else { const k = Math.exp(-this.pt * 5); this.tilt(this.phase === 'fall' ? this.fp : b.p, T[0] * k, T[1] * k); }
    const s = Math.hypot(b.v[0] - b.carry[0], b.v[2] - b.carry[2]); this.a.roll(this.phase === 'play' || (this.phase === 'goal' && this.pt < 0.75) ? s : 0, b.ground, b.mat);
    if (this.phase === 'play' && b.ground && s > 9 && Math.random() < dt * 40) this.fx.add(b.p[0], b.p[1] - 0.42, b.p[2], 0, 0.6, 0, { size: 0.35, shape: 0, color: b.mat === 'ice' ? '#dff6ff' : '#ffffff', life: 0.5, alpha: 0.4 });
    let anim, face, look; if (this.phase === 'goal') { anim = this.pt < 0.75 ? undefined : ['cheer', 'dance', 'floss'][this.lv.id.toString().length + this.got & 1 ? 0 : 1 + (this.got % 2)]; if (this.pt > 0.75) face = this.cam.yaw + Math.PI; } else if (this.phase === 'timeup') { anim = 'sad'; face = this.cam.yaw + Math.PI; } else if (this.phase === 'fall') anim = 'fall'; else if (this.phase === 'intro' || this.phase === 'ready') { anim = 'wave'; if (this.phase === 'ready') anim = 'idle'; } else if (s < 0.5 && b.ground && this.pt > 6 && (this.idle = (this.idle || 0) + dt) > 5) { anim = lv.id % 2 ? 'dance' : 'sneeze'; face = this.cam.yaw + Math.PI; } if (s > 0.6) this.idle = 0;
    this.roller.sync(b, dt, { anim, face, look }); this.camera(dt);
    if (this.gr && this.phase === 'play') { const f = Math.floor((this.time / DT) / 4) * 3, G = this.gh.p; if (f + 2 < G.length) this.gr.group.position.set(G[f] / 100, G[f + 1] / 100, G[f + 2] / 100); else this.gr.group.visible = false; this.gr.group.position.sub(this.tiltG.position).applyQuaternion(this.tq).add(this.tiltG.position); }
    this.stage.update(w, w.t, dt); if (this.lamp) this.lamp.position.set(b.p[0], b.p[1] + 2.4, b.p[2]); this.fx.update(dt, e.h); e.focus.set(b.p[0], b.p[1], b.p[2]); this.progress(); this.hud.tick(this, dt);
  }
  camera(dt) {
    const c = this.e.cam, b = this.b, ph = this.phase, pt = this.pt;
    if (ph === 'intro') {
      const k = Math.min(1, pt / this.intro), u = 1 - k * k * (3 - 2 * k), P = this.curve.getPointAt(Math.max(0, Math.min(1, u))), Q = this.curve.getPointAt(Math.max(0, Math.min(1, u * 0.86))); const f = [Math.sin(this.cam.yaw), -Math.cos(this.cam.yaw)], q = k ** 5;
      const h = 9 * Math.sin(Math.min(1, u + 0.12) * Math.PI) + 5, pos = new THREE.Vector3(P.x + Math.cos(pt * 0.4) * 8 * u, P.y + h, P.z + 7 * u); const end = new THREE.Vector3(b.p[0] - f[0] * 4.6, b.p[1] + 2.35, b.p[2] - f[1] * 4.6), at = Q.clone().lerp(new THREE.Vector3(b.p[0] + f[0] * 2.2, b.p[1] + 0.55, b.p[2] + f[1] * 2.2), q); pos.lerp(end, q); c.position.copy(pos); c.up.set(0, 1, 0); c.lookAt(at);
      if (pt >= this.intro) { this.set('ready'); this.hud.banner(t('ready'), 'ready'); this.a.sfx('count'); } return;
    }
    if (ph === 'ready') { this.cam.update(b, dt); if (pt > (this.o.demo ? 0.3 : 0.75)) { this.set('play'); this.hud.banner(t('go'), 'go'); this.a.sfx('go'); this.a.babble(this.o.char, 'yahoo', 1.3); } return; }
    if (ph === 'play') { this.cam.update(b, dt, { tilt: b.tilt }); return; }
    if (ph === 'goal') { const a = this.cam.yaw + Math.min(pt, 1.2) * 0.55, D = 4 - Math.min(1, pt) * 0.9; if (pt < 1.5) c.position.lerp(new THREE.Vector3(b.p[0] - Math.sin(a) * D, b.p[1] + 1.2, b.p[2] + Math.cos(a) * D), Math.min(1, dt * 4.5)); c.up.set(0, 1, 0); this.cam.at.lerp(this.roller.group.position, Math.min(1, dt * 10)); c.lookAt(this.cam.at); if (pt > 3.3) this.end({ type: 'goal' }); return; }
    if (ph === 'fall') { this.cam.at.lerp(new THREE.Vector3(...b.p), Math.min(1, dt * 7)); c.position.y += dt * 1.2; c.lookAt(this.cam.at); if (pt > 1.9) this.end({ type: 'fall' }); return; }
    if (ph === 'timeup') { this.cam.update(b, dt, { zoom: Math.max(0.6, 1 - pt * 0.25) }); if (pt > 2.4) this.end({ type: 'time' }); }
  }
  progress() { const r = this.lv.route, p = this.b.p; let i = this.pi || 0; for (let k = i; k < Math.min(r.length, i + 10); k++) if (r[k].mover === undefined && Math.hypot(r[k].p[0] - p[0], r[k].p[2] - p[2]) < 2.5) i = k; this.pi = i; }
  buns() {
    const p = this.b.p, w = this.w, B = this.lv.buns;
    for (let i = 0; i < B.length; i++) { if (this.taken.has(i)) continue; const q = w.bunPos(B[i]), dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2]; if (dx * dx + dy * dy + dz * dz < (B[i].n > 1 ? 0.95 : 0.8)) { this.taken.add(i); this.left--; this.stage.take(i, w.t); this.got += B[i].n; this.fx.bun(q); this.a.sfx(B[i].n > 1 ? 'cake' : 'bun'); if (!this.o.demo) progress.buns += B[i].n; this.o.onBun?.(B[i].n); this.hud.bun(B[i].n); } }
  }
  goal(g) { this.g = g; this.set('goal'); this.stage.tear(g, this.w.t); this.a.sfx('goal'); this.a.setDuck(0.35); this.fx.confetti([g.p[0], g.p[1] + 1.6, g.p[2]], 200); this.hud.banner(this.left === 0 && this.max > 0 ? t('goal') + ' ' + t('perfect') : t('goal'), 'goal'); this.app.input.rumble(0.7, 300); this.a.babble(this.o.char, 'jaaa wiiii', 1.35); }
  fall() { this.fp = [...this.b.p]; this.set('fall'); this.a.sfx('fall'); this.a.setDuck(0.4); this.hud.banner(t('fallout'), 'fall'); this.a.babble(this.o.char, 'åååå nej', 1.2); if (!this.o.demo) progress.falls++; }
  timeup() { this.set('timeup'); this.a.sfx('over'); this.a.setDuck(0.3); this.hud.banner(t('timeup'), 'fall'); }
  end(r) { if (this.done) return; this.done = true; this.a.setDuck(1); this.o.onEnd({ ...r, goal: this.g, time: this.time, limit: this.limit, untimed: this.untimed, buns: this.got, max: this.max, left: this.left, rec: this.rec }); }
  dispose() { super.dispose(); this.gr?.dispose(); this.e.dark(false); this.a.rush = false; this.a.setDuck(1); }
}
export { L };
