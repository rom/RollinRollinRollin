// Bakes the cast into web/static/assets/chars/*.bin
// Usage: node tools/bake/bake.mjs [id ...] (one process per id is fine)
import { writeFileSync, mkdirSync } from 'node:fs';
import { sculpt, CAST, BONES, PARENT } from './characters.mjs';
import { mesh, orient, pack, field } from './sdf.mjs';
const out = new URL('../../web/static/assets/chars/', import.meta.url); mkdirSync(out, { recursive: true });
const FINE = { body: 1, metal: 0.6, glass: 0.8, flowers: 0.65, mouth: 0.6, gem: 0.7, cloth: 0.8, hair: 0.6, leaf: 0.5, leather: 0.75, hat: 0.9, beak: 0.7, beak2: 0.7, antler: 0.85, fruit: 0.9 };
for (const id of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(CAST)) {
  const s = sculpt(id), t0 = Date.now();
  const F = Object.values(s.layers).map((l) => field(l.prims)), scene = (x, y, z) => { let d = 9; for (const f of F) d = Math.min(d, f(x, y, z)); return d; };
  const rest = (name) => { const fs = Object.entries(s.layers).filter(([k]) => k !== name && k !== 'mouth').map(([, l]) => field(l.prims)); return (x, y, z) => { let d = 9; for (const f of fs) d = Math.min(d, f(x, y, z)); return d; }; };
  const eyes = []; for (const e of s.eyes) { eyes.push({ ...e, side: 'L' }); if (!e.single) eyes.push({ ...e, p: [-e.p[0], e.p[1], e.p[2]], yaw: -(e.yaw || 0), side: 'R' }); }
  const head = { id, bones: BONES.map((b) => ({ name: b, parent: PARENT[b] ? BONES.indexOf(PARENT[b]) : -1, p: s.j[b] })), eyes };
  for (const [suffix, base] of [['', 0.0086], ['_lo', 0.0185]]) {
    const layers = Object.entries(s.layers).map(([name, l]) => ({ name, mat: l.mat, m: orient(mesh(l.prims, base * (FINE[name] || 1), BONES, scene, l.mat.fur && rest(name), l.mat.fur)) }));
    const buf = pack(head, layers); writeFileSync(new URL(id + suffix + '.bin', out), buf);
    console.log(id + suffix, layers.map((l) => l.name + ':' + l.m.n).join(' '), (buf.length / 1024 | 0) + 'KB', Date.now() - t0 + 'ms');
  }
}
