// Turns a compiled level into Three.js objects: procedurally textured track,
// moving pieces, goals, buns, pads and portals.
import * as THREE from '../../vendor/three.bundle.min.js';
import { NOISE } from './glsl.js';
import { LOOKS } from './themes.js';
import { fwd, right } from '../sim/math.js';

const V3 = THREE.Vector3, C = (h) => new THREE.Color(h);
export const clock = { value: 0 };
export const beat = { value: 0 };

const PATTERNS = [
  // 0 beach: painted planks with sand
  `float g=n2(uv*vec2(26.,3.))*.5+n2(uv*vec2(70.,5.))*.5; col*=.88+.2*g; float sand=smoothstep(.56,.7,fbm(uv*1.3+3.)); col=mix(col,vec3(.93,.76,.47)*(.85+.3*h21(floor(uv*90.))),sand*.55); rough=mix(.42,.95,sand); hgt+=g*.012;`,
  // 1 woods: wood grain, moss in the joints
  `vec2 w=uv*vec2(9.,.8); float r=n2(w+n2(w*.5)*3.); float g=n2(uv*vec2(60.,3.)); col*=.74+.34*r+.12*g; float moss=smoothstep(.55,.72,fbm(uv*1.1+9.)+ (1.-smoothstep(0.,.12,joint))*.18); col=mix(col,vec3(.22,.36,.1)*(.7+.6*h21(floor(uv*60.))),moss*.75); rough=mix(.55,.95,moss); hgt+=r*.02+moss*.03;`,
  // 2 jungle: worn stone with cracks, moss
  `float s=fbm(uv*3.); col*=.68+.6*s; vec2 q=uv*1.7; float cr=abs(fbm(q*2.)-.5); col*=.6+.4*smoothstep(0.,.02+fwidth(cr)*1.5,cr); float moss=smoothstep(.5,.66,fbm(uv*.9+4.)); col=mix(col,vec3(.17,.33,.08)*(.7+.7*n2(uv*34.)),moss*.8); rough=.88; hgt+=s*.05;`,
  // 3 sky: polished marble with gold veins
  `float v=abs(sin(uv.x*1.5+uv.y*1.1+fbm(uv*1.6)*7.)); float vein=1.-smoothstep(0.,.05+fwidth(v)*2.,v); col=mix(col*(.92+.12*fbm(uv*4.)),vec3(.86,.64,.24),vein*.55); rough=.16; metal=vein*.5;`,
  // 4 space: hull plates with glowing seams
  `vec2 p=fract(uv*2.); float pl=min(min(p.x,1.-p.x),min(p.y,1.-p.y)); col*=.8+.3*h21(floor(uv*2.)); col*=.75+.25*smoothstep(.0,.04,pl); float bolt=smoothstep(.09,.06,length(fract(uv*2.+.5)-.5)); col+=bolt*.12; rough=.34+.2*n2(uv*20.); metal=.65; glow+=vec3(.1,.75,1.)*(1.-smoothstep(.012,.035,joint))*(.7+.5*sin(uTime*2.+uv.y*.4));`,
  // 5 abstract: shifting op-art
  `float w=sin(length(uv-vec2(0.,uTime*1.1))*3.+uTime); float h=fract(uv.y*.018+uTime*.03); vec3 neon=hsv(h,.75,1.); col=mix(col,col*neon*1.2,.55); glow+=neon*(1.-smoothstep(.015,.05,joint))*(.45+uBeat*.9); rough=.22; metal=.1; hgt+=w*.01;`,
];

function trackMaterial(look, tag) {
  const pair = tag === 'topB' ? [look.b2[0], look.b2[1]] : [look.a, look.b];
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'track' + look.style;
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = clock; s.uniforms.uBeat = beat; s.uniforms.uA = { value: C(pair[0]) }; s.uniforms.uB = { value: C(pair[1]) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTuv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTuv=uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vTuv; uniform float uTime; uniform float uBeat; uniform vec3 uA; uniform vec3 uB;\n${NOISE}\nvec3 glow=vec3(0.); float rough=.5,metal=0.,hgt=0.;`)
      .replace('#include <color_fragment>', `
        vec2 uv=vTuv; vec2 tc=uv/1.25; vec2 id=floor(tc),fr=fract(tc); float joint=min(min(fr.x,1.-fr.x),min(fr.y,1.-fr.y))*1.25;
        float chk=mod(id.x+id.y,2.); vec3 col=mix(uA,uB,chk); col*=.93+.12*h21(id); hgt=smoothstep(0.,.05,joint)*.035;
        ${PATTERNS[look.style]}
        col*=.62+.38*smoothstep(0.,.035,joint); diffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition); float hx=dFdx(hgt),hy=dFdy(hgt); vec3 r1=cross(dy,normal),r2=cross(normal,dx); float dt=dot(dx,r1); vec3 gr=sign(dt)*(hx*r1+hy*r2); float fade=1.-smoothstep(12.,45.,length(vViewPosition)); normal=normalize(abs(dt)*normal+gr*fade*sign(1.)); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glow;');
  };
  return m;
}
// Simple shaded materials with a little noise so nothing looks like plastic.
function noisy(color, o = {}) {
  const { stripes, glow = 0, scale = 3, amp = 0.3, ...rest } = o;
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide, ...rest });
  m.customProgramCacheKey = () => ['noisy', !!stripes, glow > 0].join();
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = clock; s.uniforms.uS = { value: C(stripes || '#fff') }; s.uniforms.uK = { value: new V3(scale, amp, glow) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTuv; varying vec3 vOp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTuv=uv; vOp=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vTuv; varying vec3 vOp; uniform float uTime; uniform vec3 uS; uniform vec3 uK;\n${NOISE}`)
      .replace('#include <color_fragment>', `${stripes ? 'diffuseColor.rgb=mix(diffuseColor.rgb,uS,smoothstep(-.06,.06,sin(vTuv.y*2.8)));' : ''} diffuseColor.rgb*=1.-uK.y*.5+uK.y*fbm3(vOp*uK.x);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*uK.z;');
  };
  return m;
}
function dangerMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.32, clearcoat: 0.6, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'danger';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vOp;\n${NOISE}`)
      .replace('#include <color_fragment>', 'float k=smoothstep(-.05,.05,sin((vOp.x+vOp.y+vOp.z)*4.6)); diffuseColor.rgb=mix(vec3(.95,.13,.1),vec3(1.,.86,.8),k)*(.86+.2*fbm3(vOp*4.));');
  };
  return m;
}
function crispMaterial() { // crispbread: used by the presses
  const m = new THREE.MeshStandardMaterial({ color: '#c98f4a', roughness: 0.92, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'crisp';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTuv; varying vec3 vOp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTuv=uv; vOp=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vTuv; varying vec3 vOp;\n${NOISE}`)
      .replace('#include <color_fragment>', 'vec2 q=fract(vTuv*3.2)-.5; float d=smoothstep(.13,.24,length(q)); diffuseColor.rgb*=mix(.36,1.,d)*(.72+.5*fbm3(vOp*5.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.98,.86,.62),smoothstep(.62,.75,n3(vOp*9.))*.4);');
  };
  return m;
}
function iceMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: '#c3ecff', roughness: 0.06, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'ice';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTuv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTuv=uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vTuv;\n${NOISE}`)
      .replace('#include <color_fragment>', 'float c1=1.-smoothstep(0.,.035,abs(fbm(vTuv*.8)-.5)); float c2=1.-smoothstep(0.,.02,abs(fbm(vTuv*2.1+7.)-.5)); diffuseColor.rgb=mix(diffuseColor.rgb*(.72+.4*fbm(vTuv*2.)),vec3(1.),clamp(c1*.6+c2*.35,0.,1.));');
  };
  return m;
}
function beltMaterial(speed) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'belt';
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = clock; s.uniforms.uSp = { value: speed };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTuv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTuv=uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTuv; uniform float uTime; uniform float uSp; float chev;')
      .replace('#include <color_fragment>', 'float y=vTuv.y-uTime*uSp; float d=y+abs(vTuv.x)*.55*-sign(uSp)*-1.; chev=smoothstep(.42,.5,fract(d*.5))*smoothstep(1.,.92,fract(d*.5)); float rib=smoothstep(.0,.12,fract(y*4.))*smoothstep(1.,.88,fract(y*4.)); diffuseColor.rgb=mix(vec3(.1,.11,.14)*(.6+.5*rib),vec3(1.,.78,.1),chev);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.6,.05)*chev*.35;');
  };
  return m;
}
export function toGeometry(p) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2)); g.setIndex(p.idx);
  return g;
}
// merge helper for small hand-built props with vertex colours
export function prop(list) {
  const geos = list.map(([g, color, m]) => {
    g = g.index ? g.toNonIndexed() : g.clone(); if (m) g.applyMatrix4(m);
    const n = g.attributes.position.count, c = C(color), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    return g;
  });
  return THREE.mergeGeometries(geos);
}
export const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(sx, sy, sz));

let bunGeo, cakeGeo;
export function bunGeometry() {
  if (bunGeo) return bunGeo;
  const pts = []; for (let i = 0; i <= 90; i++) { const a = i * 0.185, r = 0.035 + a * 0.0128; pts.push(new V3(Math.cos(a) * r, 0.055 * (1 - (r / 0.27) ** 2) + Math.sin(a * 3) * 0.003, Math.sin(a) * r)); }
  const roll = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 150, 0.047, 9); const L = [[roll, '#d98b3a', M(0, 0, 0, 0, 0, 0, 1, 1.5, 1)]];
  const fill = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => { const a = Math.atan2(p.z, p.x), r = Math.hypot(p.x, p.z) + 0.041; return new V3(Math.cos(a) * r, p.y + 0.034, Math.sin(a) * r); }).slice(0, 80)), 120, 0.0145, 5); L.push([fill, '#5d2c10', M(0, 0, 0, 0, 0, 0, 1, 1.5, 1)]);
  L.push([new THREE.CylinderGeometry(0.29, 0.24, 0.05, 22), '#f4e9d6', M(0, -0.085, 0)]);
  let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 34; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 0.24, y = 0.075 * 1.5 * (1 - (r / 0.31) ** 2) + 0.048; L.push([new THREE.BoxGeometry(0.026, 0.021, 0.024), '#ffffff', M(Math.cos(a) * r, y, Math.sin(a) * r, rnd() * 3, rnd() * 3, 0)]); }
  return (bunGeo = prop(L));
}
export function cakeGeometry() {
  if (cakeGeo) return cakeGeo;
  const G = '#8fd66a', L = [[new THREE.SphereGeometry(0.4, 40, 18, 0, 6.2832, 0, Math.PI / 2), G, M(0, 0.02, 0, 0, 0, 0, 1, 0.82, 1)], [new THREE.CylinderGeometry(0.4, 0.4, 0.14, 40), G, M(0, -0.05, 0)], [new THREE.CylinderGeometry(0.5, 0.44, 0.03, 40), '#ffffff', M(0, -0.13, 0)], [new THREE.CylinderGeometry(0.1, 0.24, 0.05, 24), '#ffffff', M(0, -0.17, 0)]];
  for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283; L.push([new THREE.SphereGeometry(0.031, 8, 6), '#fff6e8', M(Math.cos(a) * 0.41, -0.1, Math.sin(a) * 0.41)]); }
  for (let k = 0; k < 3; k++) for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + k * 0.6, r = 0.085 - k * 0.027; L.push([new THREE.SphereGeometry(0.052 - k * 0.008, 12, 8), ['#ff7fae', '#ff5f97', '#f0407f'][k], M(Math.cos(a) * r, 0.36 + k * 0.026, Math.sin(a) * r, Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6, 1, 0.55, 1)]); }
  for (const a of [0.6, 2.7]) L.push([new THREE.SphereGeometry(0.07, 10, 6), '#3f9a3a', M(Math.cos(a) * 0.15, 0.345, Math.sin(a) * 0.15, 0, -a, -0.35, 1, 0.16, 0.5)]);
  return (cakeGeo = prop(L));
}
function textTexture(text, bg, fg) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 512, 128); g.fillStyle = 'rgba(255,255,255,.22)'; for (let i = -2; i < 14; i++) { g.beginPath(); g.moveTo(i * 48, 128); g.lineTo(i * 48 + 24, 128); g.lineTo(i * 48 + 74, 0); g.lineTo(i * 48 + 50, 0); g.fill(); }
  g.font = '92px "Lilita One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 16; g.lineJoin = 'round'; g.strokeStyle = 'rgba(20,10,40,.85)'; g.strokeText(text, 256, 68); g.fillStyle = fg; g.fillText(text, 256, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Stage {
  constructor(level, { goalText = 'GOAL', theme } = {}) {
    this.level = level; this.group = new THREE.Group(); this.disposables = [];
    const look = (this.look = LOOKS[theme || level.world]);
    const beltZ = level.triggers.filter((t) => t.type === 'belt');
    const keep = (x) => { this.disposables.push(x); return x; };
    this.keep = keep;
    const mats = {
      top: () => trackMaterial(look, 'top'), topB: () => trackMaterial(look, 'topB'), wall: () => trackMaterial(look, 'topB'),
      edge: () => noisy(look.edge, { roughness: look.style === 3 ? 0.25 : 0.7, metalness: look.style === 3 ? 0.7 : look.style === 4 ? 0.7 : 0 }), under: () => noisy(look.under, { roughness: 0.9, amp: 0.7, scale: 1.4 }),
      rail: () => noisy(look.rail, { stripes: look.rail2, roughness: 0.35, amp: 0.1, glow: look.dark ? 0.55 : 0 }), metal: () => noisy('#c9d2de', { metalness: 0.95, roughness: 0.25, amp: 0.25 }),
      ice: iceMaterial, sticky: () => noisy('#e2b45e', { roughness: 0.28, amp: 0.8, scale: 1.6 }), log: () => trackMaterial(LOOKS.woods, 'top'),
      crumble: () => noisy(look.style === 4 ? '#8a6fd0' : '#d9a878', { roughness: 0.95, amp: 0.9, scale: 2.2 }), danger: dangerMaterial, crisp: crispMaterial,
      bumper: () => noisy('#ff4f86', { stripes: '#fff3f8', roughness: 0.25, amp: 0.1, glow: 0.15 }), belt: () => beltMaterial(beltZ[0] ? beltZ[0].speed : 2),
    };
    const cache = {}; const mat = (k) => cache[k] || (cache[k] = keep(mats[k]()));
    const build = (parts, into, kind) => { for (const k in parts) { const m = new THREE.Mesh(keep(toGeometry(parts[k])), mat(kind === 'press' && k === 'danger' ? 'crisp' : k)); m.castShadow = m.receiveShadow = true; into.add(m); } };
    if (beltZ.length > 1) { // belts may run at different speeds: split by zone
      const p = level.stat.parts.belt, rest = { ...level.stat.parts }; delete rest.belt; build(rest, this.group);
      for (const z of beltZ) {
        const idx = []; for (let i = 0; i < p.idx.length; i += 3) { const a = p.idx[i] * 3, b = p.idx[i + 1] * 3, c = p.idx[i + 2] * 3, cx = (p.pos[a] + p.pos[b] + p.pos[c]) / 3 - z.p[0], cz = (p.pos[a + 2] + p.pos[b + 2] + p.pos[c + 2]) / 3 - z.p[2], f = fwd(z.yaw), r = right(z.yaw); if (Math.abs(cx * f[0] + cz * f[2]) <= z.hl + 0.01 && Math.abs(cx * r[0] + cz * r[2]) <= z.hw + 0.01) idx.push(p.idx[i], p.idx[i + 1], p.idx[i + 2]); }
        const m = new THREE.Mesh(keep(toGeometry({ ...p, idx })), keep(beltMaterial(z.speed))); m.receiveShadow = true; this.group.add(m);
      }
    } else build(level.stat.parts, this.group);
    this.movers = level.movers.map((mv) => {
      const g = new THREE.Group(); build(mv.parts, g, mv.kind); this.group.add(g);
      if (mv.arch) this.arch(mv.arch, mat);
      return { mv, g, hit: 0 };
    });
    // buns
    const plain = level.buns.map((b, i) => ({ b, i })).filter((x) => x.b.n === 1), cakes = level.buns.map((b, i) => ({ b, i })).filter((x) => x.b.n > 1);
    const pm = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: '#3a1c06', emissiveIntensity: 0.6 }));
    this.pm = pm;
    const inst = (geo, list, s) => { const m = new THREE.InstancedMesh(geo, pm, Math.max(1, list.length)); m.count = list.length; m.castShadow = true; m.frustumCulled = false; this.group.add(m); return { m, list, s }; };
    this.buns = [inst(bunGeometry(), plain, 1.15), inst(cakeGeometry(), cakes, 1)];
    this.taken = new Map();
    // goals
    this.goals = level.goals.map((g) => this.goal(g, goalText));
    // pads and portals
    this.pads = []; for (const t of level.triggers) this.trigger(t, mat);
  }
  arch(a, mat) {
    const g = new THREE.Group(); g.position.set(...a.p); g.rotation.y = -a.yaw;
    const post = this.keep(new THREE.CylinderGeometry(0.16, 0.22, a.h + 1.4, 14)), bar = this.keep(new THREE.CapsuleGeometry(0.17, a.w, 6, 14));
    for (const s of [-1, 1]) { const m = new THREE.Mesh(post, mat('rail')); m.position.set(s * a.w / 2, a.h / 2 - 0.5, 0); m.castShadow = true; g.add(m); }
    const m = new THREE.Mesh(bar, mat('metal')); m.rotation.z = Math.PI / 2; m.position.y = a.h + 0.12; m.castShadow = true; g.add(m);
    this.group.add(g);
  }
  goal(g, text) {
    const colors = { blue: '#2f7bff', green: '#22b35a', red: '#ff3b4e' }, col = colors[g.type], G = new THREE.Group(), K = this.keep; G.position.set(...g.p); G.rotation.y = -g.yaw;
    const shape = new THREE.CatmullRomCurve3([new V3(-1.55, 0, 0), new V3(-1.6, 1.1, 0), new V3(-1.35, 2.2, 0), new V3(-0.7, 2.85, 0), new V3(0, 3.02, 0), new V3(0.7, 2.85, 0), new V3(1.35, 2.2, 0), new V3(1.6, 1.1, 0), new V3(1.55, 0, 0)]);
    const arch = new THREE.Mesh(K(new THREE.TubeGeometry(shape, 60, 0.17, 14)), K(noisy(col, { stripes: '#ffffff', roughness: 0.22, amp: 0.05, glow: 0.25 }))); arch.castShadow = true; G.add(arch);
    const uv = arch.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getX(i) * 40);
    const orb = K(new THREE.MeshStandardMaterial({ color: '#ffd84a', emissive: '#ffb020', emissiveIntensity: 1.3, roughness: 0.2, metalness: 0.6 }));
    for (const s of [-1, 1]) { const o = new THREE.Mesh(K(new THREE.SphereGeometry(0.27, 24, 16)), orb); o.position.set(s * 1.55, 0.12, 0); G.add(o); }
    const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.2832 + Math.PI / 2, r = i % 2 ? 0.17 : 0.4; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const st = new THREE.Mesh(K(new THREE.ExtrudeGeometry(star, { depth: 0.12, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3 })), orb); st.position.set(0, 3.45, -0.06); G.add(st);
    const sign = new THREE.Mesh(K(new THREE.PlaneGeometry(2.3, 0.575, 20, 1)), K(new THREE.MeshStandardMaterial({ map: K(textTexture(text, col, '#ffffff')), side: THREE.DoubleSide, roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.18 }))); sign.position.y = 2.28; G.add(sign);
    const back = sign.clone(); back.rotation.y = Math.PI; back.position.z = -0.01; G.add(back);
    // the ribbon, torn when the ball goes through
    const rib = [-1, 1].map((s) => { const p = new THREE.PlaneGeometry(1.45, 0.16, 16, 1); p.translate(s * 0.725, 0, 0); const m = new THREE.Mesh(K(p), K(new THREE.MeshStandardMaterial({ color: '#ff2f55', side: THREE.DoubleSide, roughness: 0.45, emissive: '#ff2f55', emissiveIntensity: 0.2 }))); m.position.set(-s * 1.45, 0.72, 0); m.castShadow = true; G.add(m); return { m, s }; });
    const beam = new THREE.Mesh(K(new THREE.CylinderGeometry(1.5, 1.5, 34, 32, 1, true)), K(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: clock, uC: { value: C(col) } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; uniform float uT; uniform vec3 uC; void main(){ float s=.5+.5*sin(v.x*50.+uT*2.); gl_FragColor=vec4(uC*(.6+s*.5),pow(1.-v.y,3.)*.16); }' }))); beam.position.y = 17; G.add(beam);
    this.group.add(G);
    return { g, G, st, sign, back, rib, torn: 0, wave: 0 };
  }
  trigger(t, mat) {
    const K = this.keep, G = new THREE.Group(); G.position.set(...t.p); G.rotation.y = -t.yaw;
    if (t.type === 'boost') {
      const m = new THREE.Mesh(K(new THREE.PlaneGeometry(t.hw * 2, t.hl * 2)), K(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { uT: clock }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; uniform float uT; void main(){ vec2 p=v*2.-1.; float d=fract(v.y*2.4-abs(p.x)*.7-uT*2.6+1.); float c=smoothstep(.35,.5,d)*smoothstep(1.,.82,d); float e=smoothstep(1.,.88,abs(p.x))*smoothstep(1.,.9,abs(p.y)); vec3 k=mix(vec3(.05,.1,.35),mix(vec3(1.,.45,.05),vec3(1.,.95,.3),d)*2.2,c); gl_FragColor=vec4(k,e*(.72+c*.28)); }' }))); m.rotation.x = -Math.PI / 2; m.position.y = 0.025; G.add(m);
    } else if (t.type === 'spring') {
      const pad = new THREE.Mesh(K(new THREE.CylinderGeometry(t.hw * 0.92, t.hw, 0.12, 40)), K(noisy('#ffcf2e', { roughness: 0.3, amp: 0.05, glow: 0.35 }))); const ring = new THREE.Mesh(K(new THREE.TorusGeometry(t.hw * 0.94, 0.07, 10, 44)), mat('bumper')); ring.rotation.x = Math.PI / 2; ring.position.y = 0.05;
      const arrow = new THREE.Mesh(K(new THREE.ConeGeometry(t.hw * 0.42, 0.06, 3)), K(new THREE.MeshStandardMaterial({ color: '#e0318c', emissive: '#e0318c', emissiveIntensity: 0.5 }))); arrow.rotation.y = Math.PI; arrow.position.y = 0.08; pad.position.y = -0.02; G.add(pad, ring, arrow); this.pads.push({ t, G, k: 0 });
    } else if (t.type === 'portal') {
      for (const [p, yaw, c] of [[t.p, t.yaw, '#3aa0ff'], [t.to, t.yawTo, '#ff8a2a']]) {
        const Q = new THREE.Group(); Q.position.set(p[0], p[1] + 1.15, p[2]); Q.rotation.y = -yaw;
        const ring = new THREE.Mesh(K(new THREE.TorusGeometry(1.15, 0.12, 14, 60)), K(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.6, roughness: 0.3 })));
        const sw = new THREE.Mesh(K(new THREE.CircleGeometry(1.1, 48)), K(new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { uT: clock, uC: { value: C(c) } }, vertexShader: 'varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `${NOISE} varying vec2 v; uniform float uT; uniform vec3 uC; void main(){ float r=length(v),a=atan(v.y,v.x); float s=fbm(vec2(a*1.2+4./(r+.25)+uT*1.5,r*4.-uT*2.)); s+=.5*smoothstep(.45,.5,fract((a/6.2832)*3.+1.4*r-uT*.5)); gl_FragColor=vec4(uC*(.35+s*1.4)+pow(max(0.,1.-r),2.)*.9,.86); }` })));
        Q.add(ring, sw); this.group.add(Q);
      }
      return;
    } else if (t.type === 'wind') {
      const fan = new THREE.Group(); fan.position.set(-t.side * (t.hw + 0.8), 0, 0); fan.rotation.y = -t.side * Math.PI / 2 + Math.PI;
      const cage = new THREE.Mesh(K(new THREE.TorusGeometry(1.3, 0.12, 10, 40)), mat('metal')); const hub = new THREE.Mesh(K(new THREE.SphereGeometry(0.25, 16, 12)), mat('bumper')); const bl = new THREE.Group();
      const bg = K(new THREE.SphereGeometry(0.6, 16, 8)); for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(bg, mat('rail')); b.scale.set(0.36, 1, 0.07); const h = new THREE.Group(); h.rotation.z = (i / 4) * 6.2832; b.position.y = 0.68; b.rotation.y = 0.5; h.add(b); bl.add(h); }
      fan.add(cage, hub, bl); G.add(fan);
      const st = new THREE.Mesh(K(new THREE.PlaneGeometry(t.hw * 2, t.hl * 2)), K(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: clock, uK: { value: 1 }, uS: { value: t.side } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `${NOISE} varying vec2 v; uniform float uT,uK,uS; void main(){ float x=v.x*uS; float l=floor(v.y*26.); float s=fract(x*.9-uT*(1.6+h11(l))+h11(l+3.)); float a=smoothstep(.55,1.,s)*step(.55,h11(l+9.))*smoothstep(.5,.2,abs(fract(v.y*26.)-.5)); gl_FragColor=vec4(vec3(1.),a*.5*uK); }` }))); st.rotation.x = -Math.PI / 2; st.position.y = -0.7; G.add(st);
      const st2 = st.clone(); st2.position.y = 0.1; G.add(st2);
      this.pads.push({ t, G, blades: bl, mat: st.material });
    } else return;
    this.group.add(G);
  }
  take(i, t) { this.taken.set(i, t); }
  tear(goal, t) { const g = this.goals.find((x) => x.g === goal); if (g) g.torn = t; }
  bump(id) { if (this.movers[id]) this.movers[id].hit = 1; }
  update(world, t, dt) {
    const T = new V3(), Q = new THREE.Quaternion(), S = new V3(), m4 = new THREE.Matrix4();
    for (const m of this.movers) {
      let P = m.mv.pose(t); const c = m.mv.crumble && world.crumbled.get(m.mv.id);
      m.g.position.set(...P.p); m.g.quaternion.set(...P.q);
      if (c !== undefined && c !== false) { const k = t - c; if (k < m.mv.crumble) { const a = 0.035 * (k / m.mv.crumble); m.g.position.x += (Math.random() - 0.5) * a; m.g.position.z += (Math.random() - 0.5) * a; m.g.position.y -= 0.03; } else { const f = k - m.mv.crumble; m.g.position.y -= 10 * f * f; m.g.rotation.x = f * 1.5; m.g.visible = f < 2; } } else m.g.visible = true;
      if (m.mv.kind === 'bumper') { m.hit *= Math.exp(-dt * 9); const k = 1 + m.hit * 0.35; m.g.scale.set(k, 1 + Math.sin(m.hit * 9) * 0.12, k); }
    }
    for (const { m, list, s } of this.buns) {
      list.forEach(({ b, i }, k) => {
        const p = world.bunPos(b), tk = this.taken.get(i); let sc = s, y = Math.sin(t * 2.4 + i) * 0.07;
        if (tk !== undefined) { const a = (t - tk) / 0.35; sc = a >= 1 ? 0 : s * (1 + a * 0.6) * (1 - a * a); y += a * 1.6; }
        T.set(p[0], p[1] + y, p[2]); Q.setFromEuler(new THREE.Euler(0.55, t * 2.2 + i * 0.7, 0, 'YXZ')); S.setScalar(sc); m.setMatrixAt(k, m4.compose(T, Q, S));
      }); m.instanceMatrix.needsUpdate = true;
    }
    for (const g of this.goals) {
      g.st.rotation.y = t * 1.8; g.sign.rotation.z = Math.sin(t * 1.4) * 0.03; g.back.rotation.z = -g.sign.rotation.z;
      const open = g.torn ? Math.min(1, (t - g.torn) * 4) : 0;
      for (const { m, s } of g.rib) { const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const x = Math.abs(a.getX(i)); a.setZ(i, Math.sin(x * 4 + t * 5) * 0.05 * (1 + open * 5) * x - open * x * 0.9); } a.needsUpdate = true; m.rotation.z = -s * open * (0.9 + Math.sin(t * 7) * 0.12); }
    }
    for (const p of this.pads) { if (p.blades) { const k = world.windAt(p.t, t); p.blades.rotation.z += dt * (3 + k * 22); p.mat.uniforms.uK.value = k; } else if (p.k !== undefined) { p.k *= Math.exp(-dt * 6); p.G.scale.y = 1 + p.k * 5 + Math.sin(t * 5) * 0.1; } }
  }
  sprung(p) { for (const q of this.pads) if (q.t.p === p) q.k = 1; }
  dispose() { this.group.removeFromParent(); for (const d of this.disposables) d.dispose(); for (const b of this.buns) b.m.dispose(); }
}
