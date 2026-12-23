// A character inside a glass ball: the visual side of a simulated ball.
import * as THREE from '../../vendor/three.bundle.min.js';
import { GlassBall } from '../render/ball.js';
import { Character } from '../render/character.js';
import { clamp } from '../sim/math.js';

export const STATS = {
  bosse: { speed: 1, grip: 1, mass: 1, a: '#ff3b5c', b: '#ffd23c' }, gunnar: { speed: 0.96, grip: 1.1, mass: 1.35, a: '#1f6fd0', b: '#ffd23c' }, signe: { speed: 1.05, grip: 1, mass: 0.88, a: '#ff7a1f', b: '#fff0d8' },
  lars: { speed: 0.94, grip: 1.2, mass: 1.15, a: '#2fae6a', b: '#ffe9a0' }, kvack: { speed: 1.03, grip: 0.92, mass: 0.78, a: '#15a8c9', b: '#ffffff' }, greta: { speed: 1, grip: 1.12, mass: 1.08, a: '#7ac52b', b: '#ff5fa2' },
  zorp: { speed: 1.07, grip: 0.86, mass: 0.85, a: '#8a4dff', b: '#5dffb0' }, baron: { speed: 0.98, grip: 1.05, mass: 1.2, a: '#5a2a6a', b: '#d9a441' },
};
export class Roller {
  static async make(engine, o) { const r = new Roller(o), q = engine.q; r.ch = await Character.load(o.char, { lo: o.lo ?? q.lo, shells: o.shells ?? q.shells, shadow: q.shadow > 0 }); r.setup(); return r; }
  constructor(o) { const s = STATS[o.char]; this.o = o; this.stats = s; this.group = new THREE.Group(); this.ball = new GlassBall({ a: o.a || s.a, b: o.b || s.b, pattern: o.pattern || 0 }); this.group.add(this.ball.group); this.yaw = o.yaw || 0; this.vp = [0, 0, 0]; this.hit = 0; }
  setup() { const g = this.ch.group; g.scale.setScalar(0.87); g.position.y = -0.465; if (this.o.bighead) { this.ch.b.head.scale.setScalar(1.55); g.scale.setScalar(0.76); } this.group.add(g); }
  place(p, yaw) { this.group.position.set(p[0], p[1], p[2]); this.yaw = yaw; }
  // b: simulated ball, anim: forced animation
  sync(b, dt, { anim, look, face } = {}) {
    this.group.position.set(b.p[0], b.p[1], b.p[2]); this.ball.group.quaternion.set(...b.q);
    const c = b.carry || [0, 0, 0], vx = b.v[0] - c[0], vz = b.v[2] - c[2], s = Math.hypot(vx, vz), ax = dt ? (b.v[0] - this.vp[0]) / dt : 0, az = dt ? (b.v[2] - this.vp[2]) / dt : 0; this.vp = [...b.v];
    if (face !== undefined) this.turn(face, dt, 9); else if (s > 0.4 && b.ground) this.turn(Math.atan2(vx, -vz), dt, 4 + s);
    let a = anim; this.hit = Math.max(0, this.hit - dt);
    if (!a) { if (!b.ground && b.air > 0.16) a = 'fall'; else if (this.hit > 0) a = 'tumble'; else if (s > 0.7) a = 'run'; else if (b.onMover >= 0) a = 'balance'; else a = 'idle'; }
    this.ch.play(a); const cs = Math.cos(this.yaw), sn = Math.sin(this.yaw);
    this.ch.group.rotation.y = Math.PI - this.yaw; this.ch.update(dt, { speed: s, sway: [clamp((ax * cs + az * sn) * 0.6, -14, 14), clamp((ax * sn - az * cs) * 0.6, -14, 14)], look });
  }
  turn(to, dt, rate) { let d = to - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * (1 - Math.exp(-dt * rate)); }
  dispose() { this.group.removeFromParent(); this.ball.dispose(); this.ch?.dispose(); }
}
