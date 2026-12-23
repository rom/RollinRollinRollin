// The 3D scene behind the menus: the gang on a floating stage.
import * as THREE from '../../vendor/three.bundle.min.js';
import { Track } from '../sim/track.js';
import { MeshSet, disc } from '../sim/geom.js';
import { Stage } from '../render/stage.js';
import { SETS } from './film.js';
import { propMaterial } from '../render/worlds.js';
import { Roller } from './roller.js';
import { Arena } from './play.js';
import { CAST } from '../render/character.js';
import { settings } from './settings.js';
export class Lounge extends Arena {
  constructor(app, world) { super(app); this.world = world; this.menu = true; }
  async load() {
    const T = new Track('normal', { seed: 'lounge' }); T.start(2, 2); T.stat = new MeshSet(); disc(T.stat, 4.6, 0.7, 'top', 64); T.finish(); const lv = { id: 'lounge', world: this.world, stat: T.stat, movers: [], triggers: [], buns: [], goals: [], route: Array.from({ length: 12 }, (_, i) => ({ p: [Math.cos(i) * 5, 0, Math.sin(i) * 5] })) };
    this.e.setWorld(this.world, lv, 'lounge'); this.e.envKey = null; this.stage = new Stage(lv); this.tiltG.add(this.stage.group); this.pm = propMaterial(0.1, { roughness: 0.5 }); this.pile = new THREE.Mesh(SETS.bigpile(), this.pm); this.pile.castShadow = this.pile.receiveShadow = true; this.pile.position.set(0.2, 0, -2.4); this.pile.scale.setScalar(0.8); this.e.scene.add(this.pile); this.w = { bunPos: () => [0, 0, 0] }; this.time = 0; this.rs = [];
    this.a.play('menu', 11); await this.hero(settings.char); if (this.over) return this.dispose(); this.set('on');
    // the friends drop in one after another, so that the menu is quick to appear
    const f = CAST.filter((c) => c !== settings.char).slice(0, this.e.q.i ? 5 : 3); for (let i = 0; i < f.length; i++) { const r = await Roller.make(this.e, { char: f[i], shells: Math.min(7, this.e.q.shells), lo: true }); if (this.over) { r.dispose(); return; } r.ball.group.visible = false; const a = -0.95 + i * (1.9 / Math.max(1, f.length - 1)); r.spot = [Math.sin(a) * 3.0 + 0.2, 0.465, -Math.cos(a) * 1.7 + 0.5]; r.drop = 6; r.an = ['dance', 'idle', 'wave', 'floss', 'eat', 'cheer'][i % 6]; this.e.scene.add(r.group); this.rs.push(r); }
  }
  async hero(c) { const key = [c, settings.pattern, settings.ballA, settings.ballB].join(); if (this.hk === key) return; this.hk = key; const r = await Roller.make(this.e, { char: c, a: settings.ballA, b: settings.ballB, pattern: settings.pattern }); if (this.over || this.hk !== key) return r.dispose(); this.roller?.dispose(); this.roller = r; r.t = 0; this.e.scene.add(r.group); if (this.time) this.fx.stars([0, 1, 0.9], 18); }
  mode(m, c) { this.m = m; if (c) this.hero(c); }
  act() {}
  update(dt) {
    if (this.phase === 'load' || this.over) return; this.time += dt; const T = this.time, sel = this.m === 'select', c = this.e.cam, wide = c.aspect > 1; const h = this.roller; h.t += dt;
    h.group.position.set(0.2, 0.62, 1.0); h.group.scale.setScalar(1.22); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(T * 0.7) * 0.25, T * 0.5, Math.cos(T * 0.6) * 0.2)); h.ball.group.quaternion.copy(q); const cyc = Math.floor(h.t / 3.4) % 5; h.ch.play(sel ? ['wave', 'cheer', 'dance', 'run', 'floss'][cyc] : ['wave', 'idle', 'dance', 'balance', 'cheer'][cyc]); h.ch.group.rotation.y = sel ? Math.sin(T * 0.6) * 0.7 - 0.1 : -0.25 + Math.sin(T * 0.4) * 0.25; h.ch.update(dt, { speed: 5 });
    for (const r of this.rs) { r.drop += ((0 - r.drop) * Math.min(1, dt * 5)); r.group.position.set(r.spot[0], r.spot[1] + r.drop, r.spot[2]); r.ch.play(r.drop > 0.5 ? 'fall' : r.an); r.ch.group.rotation.y = -r.spot[0] * 0.12; r.ch.update(dt); } if (Math.random() < dt * 5) this.fx.add(0.2 + (Math.random() - 0.5) * 5, 3.5, -1 + (Math.random() - 0.5) * 3, 0, -0.4, 0, { size: 0.12, shape: 4, color: '#ffe9a0', life: 3, g: 0.2 });
    const k = Math.min(1, dt * 3), a = Math.sin(T * 0.13) * 0.16, D = sel ? 3.7 : 5.9, x = wide ? (sel ? -1.15 : -2.0) : 0, y = wide ? 0.85 : sel ? 0.1 : 0.75, dd = wide ? D : D * 1.35; const p = new THREE.Vector3(Math.sin(a) * dd + x * 0.45, sel ? 1.3 : 1.75, Math.cos(a) * dd + 0.6), at = new THREE.Vector3(x, y, 0.4); if (!this.p) { this.p = p.clone(); this.at = at.clone(); } this.p.lerp(p, k); this.at.lerp(at, k); c.position.copy(this.p); c.up.set(0, 1, 0); c.lookAt(this.at); if (c.fov !== 46) { c.fov = 46; c.updateProjectionMatrix(); }
    this.stage.update({ bunPos: () => [0, 0, 0], crumbled: new Map() }, T, dt); this.fx.update(dt, this.e.h); this.e.focus.set(0, 0.5, 0);
  }
  dispose() { this.over = true; for (const r of this.rs || []) r.dispose(); this.pile?.removeFromParent(); this.pile?.geometry.dispose(); this.pm?.dispose(); super.dispose(); }
}
