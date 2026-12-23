// Characters: loads the baked meshes, builds the skeleton, draws fur in
// shells and plays the procedural animations.
import * as THREE from '../../vendor/three.bundle.min.js';

const cache = new Map();
const base = new URL('../../assets/chars/', import.meta.url);
async function loadData(id, lo) {
  const key = id + (lo ? '_lo' : '');
  if (!cache.has(key)) cache.set(key, fetch(new URL(key + '.bin', base)).then((r) => { if (!r.ok) throw new Error('character ' + id); return r.arrayBuffer(); }).then(parse).catch((e) => { cache.delete(key); throw e; }));
  return cache.get(key);
}
function parse(buf) {
  const hl = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), o = 4 + hl;
  for (const l of H.layers) {
    const n = l.n, q = new Uint16Array(buf, o + l.pos, n * 4), pos = new Float32Array(n * 3), ao = new Float32Array(n);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = l.lo[k] + (q[i * 4 + k] / 65535) * (l.hi[k] - l.lo[k]); ao[i] = q[i * 4 + 3] / 65535; }
    const col = new Uint8Array(buf, o + l.col, n * 4), rgb = new Float32Array(n * 3), fur = new Float32Array(n), c = new THREE.Color();
    for (let i = 0; i < n; i++) { c.setRGB(col[i * 4] / 255, col[i * 4 + 1] / 255, col[i * 4 + 2] / 255, THREE.SRGBColorSpace); rgb[i * 3] = c.r; rgb[i * 3 + 1] = c.g; rgb[i * 3 + 2] = c.b; fur[i] = col[i * 4 + 3] / 255; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, o + l.nor, n * 4), 4, true));
    const nn = new Float32Array(n * 3), s = new Int8Array(buf, o + l.nor, n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) nn[i * 3 + k] = s[i * 4 + k] / 127;
    g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    g.setAttribute('fur', new THREE.BufferAttribute(fur, 1)); g.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf, o + l.si, n * 4), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buf, o + l.sw, n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(l.big ? new Uint32Array(buf, o + l.idx, l.ni) : new Uint16Array(buf, o + l.idx, l.ni), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.55, 0), 1.4);
    l.geo = g;
  }
  return H;
}

const NOISE = `
float hash13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

// One material per layer kind; shell > 0 draws one fur shell.
function layerMaterial(mat, shell = 0, len = 0) {
  const skin = mat.skin, M = skin || mat.peel ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const m = new M({ vertexColors: true, roughness: mat.rough ?? 0.7, metalness: mat.metal ?? 0 });
  if (skin) { m.clearcoat = 0.55; m.clearcoatRoughness = 0.28; }
  if (mat.peel) { m.clearcoat = 0.3; m.clearcoatRoughness = 0.4; }
  if (mat.glow) m.userData.glow = mat.glow;
  if (mat.fur) m.envMapIntensity = 0.75;
  const kind = mat.fur ? 1 : mat.cloth ? 1 + mat.cloth : mat.skin ? 4 : mat.peel ? 5 : 0;
  m.customProgramCacheKey = () => ['char', kind, shell > 0, !!mat.glow].join();
  m.onBeforeCompile = (s) => {
    s.uniforms.uShell = { value: shell }; s.uniforms.uLen = { value: len }; s.uniforms.uGlow = { value: mat.glow || 0 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao; attribute float fur; uniform float uShell; uniform float uLen; varying vec3 vRest; varying float vFur; varying float vAo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position; vFur=fur; vAo=ao; { float L=fur*uLen*uShell; transformed+=normal*L; transformed.y-=L*uShell*.42; transformed.z-=L*uShell*.12; }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uShell; uniform float uLen; uniform float uGlow; varying vec3 vRest; varying float vFur; varying float vAo;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float tone=vnoise(vRest*26.)*.5+vnoise(vRest*75.)*.5;
        ${kind === 1 ? `
          vec3 q=vRest*310.; vec3 cell=floor(q); vec3 f=fract(q)-.5; float r=hash13(cell); float r2=hash13(cell+7.7);
          ${shell > 0 ? `
            if(vFur<.03) discard;
            float clump=vnoise(vRest*60.);
            float maxh=.35+.65*r*(.55+.7*clump);
            f-=(vec3(r,r2,fract(r*7.))-.5)*.5;
            float w=(1.-uShell/maxh)*.62+.1;
            if(uShell>maxh||dot(f,f)>w*w) discard;` : ''}
          float lit=mix(1.,mix(.5,1.22,uShell),min(1.,vFur*2.));
          diffuseColor.rgb*=lit*(.86+.28*tone)*(.9+.2*r2);` : ''}
        ${kind === 2 ? 'float wv=sin(vRest.x*620.)*sin(vRest.y*620.+vRest.z*620.); diffuseColor.rgb*=.93+.09*wv+.1*(tone-.5);' : ''}
        ${kind === 3 ? 'float an=atan(vRest.x,vRest.z)*17.; float ky=vRest.y*92.+abs(fract(an)-.5)*1.1; float kn=abs(fract(ky)-.5)*2.; float gr=abs(fract(an)-.5)*2.; diffuseColor.rgb*=(.68+.36*smoothstep(.0,.55,kn))*(.8+.22*smoothstep(1.,.75,gr))*(.94+.12*tone);' : ''}
        ${kind === 4 ? 'diffuseColor.rgb*=.86+.26*tone; diffuseColor.rgb*=1.-.12*smoothstep(.62,.8,vnoise(vRest*48.));' : ''}
        ${kind === 5 ? 'float po=vnoise(vRest*230.); diffuseColor.rgb*=.86+.2*po;' : ''}
        diffuseColor.rgb*=mix(vec3(vAo),vec3(1.),.22+diffuseColor.rgb*.25);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 V=normalize(vViewPosition); float fr=pow(1.-clamp(dot(normal,V),0.,1.),3.);
          totalEmissiveRadiance+=diffuseColor.rgb*fr*${kind === 1 ? '.34' : kind === 4 ? '.3' : '.08'}*vAo; totalEmissiveRadiance+=diffuseColor.rgb*uGlow; }`);
    if (kind === 4 || kind === 5) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float S=${kind === 5 ? '170.' : '120.'}; float e=.3; vec3 g=vec3(vnoise(vRest*S+vec3(e,0,0)),vnoise(vRest*S+vec3(0,e,0)),vnoise(vRest*S+vec3(0,0,e)))-vnoise(vRest*S); normal=normalize(normal-g*${kind === 5 ? '.7' : '.22'}); }`);
  };
  return m;
}

const eyeTex = new Map();
function eyeTexture(iris, pupil) {
  const key = iris + pupil; if (eyeTex.has(key)) return eyeTex.get(key);
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  const cx = 256, cy = 256, R = 134, col = new THREE.Color(iris);
  const css = (k, a = 1) => { const q = col.clone(); if (k > 1) q.lerp(new THREE.Color('#fff'), k - 1); else q.multiplyScalar(k); return `rgba(${(q.r ** (1 / 2.2)) * 255 | 0},${(q.g ** (1 / 2.2)) * 255 | 0},${(q.b ** (1 / 2.2)) * 255 | 0},${a})`; };
  g.fillStyle = '#fbf9f6'; g.fillRect(0, 0, 1024, 512);
  let gr = g.createRadialGradient(cx, cy, R, cx, cy, 256); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(214,170,160,.6)'); g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = 'rgba(210,90,80,.16)'; for (let i = 0; i < 26; i++) { const a = rnd() * 6.28; let r = 250; g.lineWidth = 1 + rnd() * 1.6; g.beginPath(); g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); for (let k = 1; k < 5; k++) { r -= 20 + rnd() * 6; g.lineTo(cx + Math.cos(a + (rnd() - 0.5) * 0.16) * r, cy + Math.sin(a + (rnd() - 0.5) * 0.16) * r); } g.stroke(); }
  gr = g.createRadialGradient(cx, cy + 24, 10, cx, cy, R); gr.addColorStop(0, css(1.45)); gr.addColorStop(0.55, css(1.1)); gr.addColorStop(0.86, css(0.62)); gr.addColorStop(1, css(0.16));
  g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
  for (let i = 0; i < 230; i++) { const a = rnd() * 6.283, r0 = R * (0.4 + rnd() * 0.14), r1 = R * (0.68 + rnd() * 0.28); g.strokeStyle = rnd() > 0.45 ? css(1.65, 0.34) : css(0.4, 0.32); g.lineWidth = 1 + rnd() * 2.4; g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a + 0.05) * r1, cy + Math.sin(a + 0.05) * r1); g.stroke(); }
  g.lineWidth = 9; g.strokeStyle = css(0.1, 0.75); g.beginPath(); g.arc(cx, cy, R - 3, 0, 7); g.stroke();
  g.fillStyle = '#07060a'; g.beginPath(); if (pupil === 'bar') g.ellipse(cx, cy, R * 0.62, R * 0.3, 0, 0, 7); else g.arc(cx, cy, R * 0.56, 0, 7); g.fill();
  gr = g.createRadialGradient(cx, cy + 70, 0, cx, cy + 70, 56); gr.addColorStop(0, css(1.8, 0.45)); gr.addColorStop(1, css(1.8, 0)); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R - 6, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; eyeTex.set(key, t); return t;
}

const lerp = (a, b, t) => a + (b - a) * t, S = Math.sin, C = Math.cos;

// Animations return bone rotations [x, y, z] for the wanted pose; the
// character blends towards them, so switching animation is always smooth.
// a: {t: seconds, ph: step phase, sp: 0..1 speed}
const down = -0.62; // arms hang down from the modelled A pose
export const ANIMS = {
  idle: (a) => ({ y: S(a.t * 2.1) * 0.004, chest: [S(a.t * 2.1) * 0.03, 0, 0], head: [S(a.t * 2.1 + 1) * 0.02, S(a.t * 0.6) * 0.22, S(a.t * 0.9) * 0.05], armL: [0, 0, down + S(a.t * 2.1) * 0.05], armR: [0, 0, -down - S(a.t * 2.1) * 0.05], foreL: [-0.25, 0, 0], foreR: [-0.25, 0, 0], tail1: [0, S(a.t * 1.6) * 0.3, 0], tail2: [0, S(a.t * 1.6 - 0.8) * 0.35, 0] }),
  run: (a) => {
    const p = a.ph, k = a.sp, s = S(p), A = lerp(0.35, 1.15, k), b = Math.abs(C(p));
    return { y: lerp(0.006, 0.05, k) * b, hips: [0.1 * k, s * 0.14 * k, 0], spine: [lerp(0.05, 0.26, k), 0, s * 0.05], chest: [0.04, -s * 0.22 * k, 0], head: [lerp(0, -0.24, k), s * 0.06, 0],
      legL: [-s * A - 0.12 * k, 0, 0], legR: [s * A - 0.12 * k, 0, 0], shinL: [Math.max(0, C(p + 0.5)) * lerp(0.5, 1.7, k) + 0.1, 0, 0], shinR: [Math.max(0, -C(p + 0.5)) * lerp(0.5, 1.7, k) + 0.1, 0, 0], footL: [-s * 0.3, 0, 0], footR: [s * 0.3, 0, 0],
      armL: [s * A * 0.95, 0, down * 0.75], armR: [-s * A * 0.95, 0, -down * 0.75], foreL: [-lerp(0.4, 1.25, k), 0.2, 0], foreR: [-lerp(0.4, 1.25, k), -0.2, 0],
      tail1: [-0.3 * k, s * 0.35, 0], tail2: [-0.2 * k, S(p - 0.9) * 0.4, 0], tail3: [0, S(p - 1.7) * 0.4, 0], earL: [0, 0, -b * 0.25 * k], earR: [0, 0, b * 0.25 * k], jaw: [0.12 * k, 0, 0] };
  },
  balance: (a) => { const w = S(a.t * 8.5), v = S(a.t * 6.1 + 1); return { y: -0.012, hips: [v * 0.1, 0, w * 0.13], spine: [v * 0.16, 0, -w * 0.2], head: [-0.08 + v * 0.1, w * 0.18, w * 0.12], armL: [w * 0.75, 0, 0.55 + v * 0.35], armR: [-w * 0.75, 0, -0.55 + v * 0.35], foreL: [0, 0, w * 0.3], foreR: [0, 0, w * 0.3], legL: [-0.32 + w * 0.3, 0, 0.12], legR: [-0.32 - w * 0.3, 0, -0.12], shinL: [0.55, 0, 0], shinR: [0.55, 0, 0], jaw: [0.36, 0, 0], brow: 0.8, wide: 1, tail1: [0, w * 0.5, 0] }; },
  fall: (a) => { const w = S(a.t * 17), v = C(a.t * 17); return { hips: [0.35 + v * 0.08, 0, w * 0.12], spine: [-0.2, 0, 0], head: [-0.35, w * 0.15, 0], armL: [w * 0.9, 0, 1.0 + v * 0.45], armR: [-w * 0.9, 0, -1.0 + v * 0.45], foreL: [-0.3, 0, 0.3], foreR: [-0.3, 0, -0.3], legL: [w * 0.85, 0, 0.32], legR: [-w * 0.85, 0, -0.32], shinL: [0.5 + v * 0.4, 0, 0], shinR: [0.5 - v * 0.4, 0, 0], jaw: [0.62, 0, 0], earL: [0, 0, 0.6], earR: [0, 0, -0.6], tail1: [0.9, 0, 0], tail2: [0.4, w * 0.3, 0], wide: 1, brow: 1 }; },
  tumble: (a) => ({ hips: [0, 0, 0], spine: [0.7, 0, 0], head: [0.55, 0, 0], armL: [-1.1, 0, -0.5], armR: [-1.1, 0, 0.5], foreL: [-1.2, 0.6, 0], foreR: [-1.2, -0.6, 0], legL: [-1.7, 0, 0.1], legR: [-1.7, 0, -0.1], shinL: [1.9, 0, 0], shinR: [1.9, 0, 0], jaw: [0.2, 0, 0], squint: 1, y: S(a.t * 9) * 0.01 }),
  cheer: (a) => { const b = Math.abs(S(a.t * 5.2)), w = S(a.t * 10.4); return { y: b * 0.13, spine: [-0.12, 0, 0], head: [-0.22, w * 0.1, w * 0.07], armL: [w * 0.15, 0, 1.35 + w * 0.2], armR: [w * 0.15, 0, -1.35 + w * 0.2], foreL: [0, 0, 0.35], foreR: [0, 0, -0.35], legL: [-0.35 * b, 0, 0.12 * b], legR: [-0.35 * b, 0, -0.12 * b], shinL: [0.8 * b, 0, 0], shinR: [0.8 * b, 0, 0], jaw: [0.42, 0, 0], happy: 1, tail1: [0, w * 0.6, 0], earL: [0, 0, b * 0.4], earR: [0, 0, -b * 0.4] }; },
  dance: (a) => { const b = a.t * 4.4, w = S(b), d = S(b * 2), side = Math.floor(b / Math.PI / 4) % 2; return { y: Math.abs(d) * 0.03, x: w * 0.045, hips: [0, w * 0.35, w * 0.17], spine: [0.06, -w * 0.2, -w * 0.2], head: [d * 0.1, w * 0.25, w * 0.16], armL: side ? [-0.4, 0, 1.4 + d * 0.4] : [-0.9 + d * 0.4, 0, down], armR: side ? [-0.9 - d * 0.4, 0, -down] : [-0.4, 0, -1.4 + d * 0.4], foreL: [-0.9, 0, 0.4], foreR: [-0.9, 0, -0.4], legL: [-Math.max(0, w) * 0.5, 0, 0.1], legR: [-Math.max(0, -w) * 0.5, 0, -0.1], shinL: [Math.max(0, w) * 0.9, 0, 0], shinR: [Math.max(0, -w) * 0.9, 0, 0], tail1: [0, -w * 0.8, 0], tail2: [0, -w * 0.6, 0], jaw: [0.2 + d * 0.1, 0, 0], happy: 1 }; },
  floss: (a) => { const w = Math.sign(S(a.t * 7)) * Math.min(1, Math.abs(S(a.t * 7)) * 2.2); return { hips: [0, 0, w * 0.24], spine: [0, 0, -w * 0.3], head: [0, 0, w * 0.1], armL: [w > 0 ? 0.6 : -0.6, 0, -0.45 + w * 0.65], armR: [w > 0 ? -0.6 : 0.6, 0, 0.45 + w * 0.65], legL: [-0.15, 0, 0.08], legR: [-0.15, 0, -0.08], shinL: [0.3, 0, 0], shinR: [0.3, 0, 0], jaw: [0.3, 0, 0], happy: 1, tail1: [0, -w, 0] }; },
  sad: (a) => ({ y: -0.02, spine: [0.42, 0, 0], chest: [0.16, 0, 0], head: [0.5, S(a.t * 1.3) * 0.12, 0], armL: [-0.35, 0, down - 0.1], armR: [-0.35, 0, -down + 0.1], legL: [-0.12, 0, 0], legR: [-0.12, 0, 0], shinL: [0.25, 0, 0], shinR: [0.25, 0, 0], earL: [0, 0, -0.7], earR: [0, 0, 0.7], jaw: [0, 0, 0], sad: 1, brow: 1, tail1: [0.5, 0, 0] }),
  wave: (a) => ({ ...ANIMS.idle(a), armR: [0, 0, -1.85], foreR: [0, 0, S(a.t * 9) * 0.55 - 0.2], head: [-0.05, 0.1, 0.12], jaw: [0.25, 0, 0], happy: 0.4 }),
  sit: (a) => ({ y: -0.2, spine: [-0.08 + S(a.t * 2) * 0.02, 0, 0], head: [0.04, S(a.t * 0.7) * 0.2, 0], legL: [-1.5, 0, 0.22], legR: [-1.5, 0, -0.22], shinL: [0.35 + S(a.t * 3) * 0.25, 0, 0], shinR: [0.35 - S(a.t * 3) * 0.25, 0, 0], armL: [-0.55, 0, down], armR: [-0.55, 0, -down], foreL: [-0.8, 0, 0], foreR: [-0.8, 0, 0], tail1: [0.4, 0, 0] }),
  eat: (a) => { const m = Math.max(0, S(a.t * 9)); return { ...ANIMS.idle(a), armL: [-1.25, 0, down * 0.4], armR: [-1.25, 0, -down * 0.4], foreL: [-1.25, 0.7, 0], foreR: [-1.25, -0.7, 0], head: [0.12 + m * 0.07, 0, 0], jaw: [m * 0.42, 0, 0], happy: 0.7 }; },
  fly: (a) => ({ hips: [1.25, 0, 0], spine: [-0.1, 0, 0], head: [-0.95, S(a.t * 1.1) * 0.1, 0], armL: [0, 0, 0.62 + S(a.t * 3) * 0.05], armR: [0, 0, -0.62 - S(a.t * 3) * 0.05], legL: [0.12 + S(a.t * 5) * 0.1, 0, 0.08], legR: [0.12 - S(a.t * 5) * 0.1, 0, -0.08], jaw: [0.35, 0, 0], tail1: [-0.6, S(a.t * 4) * 0.3, 0], happy: 0.5 }),
  punch: (a) => { const k = Math.max(0, S(Math.min(1, a.t * 3) * Math.PI)); return { spine: [0.15, -k * 0.6, 0], armR: [-1.5 * k, 0, 0.5], foreR: [-1.4 * (1 - k), 0, 0], armL: [-0.7, 0, down * 0.4], foreL: [-1.6, 0, 0], legL: [-0.4, 0, 0], legR: [0.4, 0, 0], shinL: [0.4, 0, 0], shinR: [0.3, 0, 0], jaw: [0.3, 0, 0], brow: -0.8 }; },
  evil: (a) => { const h = S(a.t * 11); return { y: Math.abs(h) * 0.012, spine: [-0.22 + h * 0.03, 0, 0], head: [-0.28 + h * 0.05, S(a.t * 0.8) * 0.15, 0], armL: [-0.7, 0, 0.15 + h * 0.04], armR: [-0.7, 0, -0.15 + h * 0.04], foreL: [-1.35, 0.5, 0], foreR: [-1.35, -0.5, 0], jaw: [0.3 + h * 0.16, 0, 0], brow: -1, tail1: [0, S(a.t * 3) * 0.4, 0] }; },
  sneeze: (a) => { const t = a.t % 3.2, up = t < 1.4 ? t / 1.4 : 0, go = t >= 1.4 && t < 1.7 ? 1 : 0; return { ...ANIMS.idle(a), head: [-0.45 * up + 0.65 * go, 0, 0], spine: [-0.15 * up + 0.5 * go, 0, 0], jaw: [0.35 * up + 0.5 * go, 0, 0], squint: up > 0.6 || go ? 1 : 0, earL: [0, 0, go * 0.8], earR: [0, 0, -go * 0.8] }; },
};

export class Character {
  static async load(id, o = {}) { return new Character(await loadData(id, o.lo), o); }
  constructor(data, { shells = 14, shadow = true } = {}) {
    this.id = data.id; this.data = data; this.group = new THREE.Group(); this.mats = []; this.t = Math.random() * 9; this.ph = 0;
    const bones = data.bones.map((b) => { const x = new THREE.Bone(); x.name = b.name; const p = b.parent >= 0 ? data.bones[b.parent].p : [0, 0, 0]; x.position.set(b.p[0] - p[0], b.p[1] - p[1], b.p[2] - p[2]); return x; });
    data.bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].add(bones[i]); });
    this.root = new THREE.Group(); this.root.add(bones[0]); this.group.add(this.root); this.root.updateMatrixWorld(true);
    this.b = Object.fromEntries(bones.map((b) => [b.name, b])); this.hip0 = bones[0].position.clone();
    this.skeleton = new THREE.Skeleton(bones);
    this.b.head.scale.setScalar(1.12); this.b.head.position.y -= 0.022; this.b.neck.position.y -= 0.018; // a bigger head is a cuter head
    const add = (geo, mat, cast) => { const m = new THREE.SkinnedMesh(geo, mat); m.bind(this.skeleton, new THREE.Matrix4()); m.castShadow = cast && shadow; m.receiveShadow = cast; m.frustumCulled = false; this.root.add(m); this.mats.push(mat); return m; };
    this.shells = [];
    for (const l of data.layers) {
      add(l.geo, layerMaterial(l.mat), true);
      if (l.mat.fur) for (let i = 1; i <= shells; i++) { const m = add(l.geo, layerMaterial(l.mat, i / shells, l.mat.fur), false); m.renderOrder = i; this.shells.push(m); }
    }
    // eyes, lids and brows
    this.eyes = []; const hp = data.bones[4].p, headBone = this.b.head;
    for (const e0 of data.eyes) {
      const e = { ...e0, r: e0.r * 1.2 };
      const g = new THREE.Group(); g.position.set(e.p[0] - hp[0], e.p[1] - hp[1], e.p[2] - hp[2]); g.rotation.set(((e.pitch || 0) * Math.PI) / 180, ((e.yaw || 0) * Math.PI) / 180, 0);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(e.r, 36, 24), this.keep(new THREE.MeshPhysicalMaterial({ map: eyeTexture(e.iris, e.pupil), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.9 })));
      const lidM = this.keep(new THREE.MeshStandardMaterial({ color: e.lid, roughness: 0.75, side: THREE.DoubleSide }));
      const cap = new THREE.SphereGeometry(e.r * 1.07, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2);
      const up = new THREE.Mesh(cap, lidM), lo = new THREE.Mesh(cap, lidM); up.castShadow = false;
      if (e.lash) { const lash = new THREE.Mesh(new THREE.TorusGeometry(e.r * 1.08, e.r * 0.07, 8, 40, Math.PI), this.keep(new THREE.MeshStandardMaterial({ color: '#1a0f12', roughness: 0.5 }))); lash.rotation.x = Math.PI / 2; up.add(lash); for (const k of [-1, 0, 1]) { const q = new THREE.Mesh(new THREE.ConeGeometry(e.r * 0.05, e.r * 0.42, 6), lash.material), a = Math.PI / 2 - (e.p[0] > 0 ? 1 : -1) * (0.62 + k * 0.2); q.position.set(C(a) * e.r * 1.2, 0.0, S(a) * e.r * 1.2); q.rotation.set(1.2, 0, (e.p[0] > 0 ? -1 : 1) * 0.8); up.add(q); } }
      const glint = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }); this.keep(glint);
      const g1 = new THREE.Mesh(new THREE.SphereGeometry(e.r * 0.155, 12, 8), glint), g2 = new THREE.Mesh(new THREE.SphereGeometry(e.r * 0.075, 10, 6), glint);
      g1.position.set(-e.r * 0.3, e.r * 0.36, e.r * 0.84); g1.scale.z = 0.4; g2.position.set(e.r * 0.27, -e.r * 0.26, e.r * 0.9); g2.scale.z = 0.4;
      const bc = e.brow || '#' + new THREE.Color(e.lid).multiplyScalar(0.35).getHexString();
      const brow = new THREE.Mesh(new THREE.TorusGeometry(e.r * 1.02, e.r * 0.12, 8, 20, 1.15), this.keep(new THREE.MeshStandardMaterial({ color: bc, roughness: 0.9 })));
      brow.rotation.set(-0.25, 0, Math.PI / 2 - 0.575); brow.position.y = -e.r * 1.02; const bg = new THREE.Group(); bg.add(brow); bg.position.set(0, e.r * 1.3, e.r * 0.56);
      g.add(ball, up, lo, g1, g2, bg); headBone.add(g);
      this.eyes.push({ g, ball, up, lo, bg, e, s: e.p[0] > 0.001 ? 1 : e.p[0] < -0.001 ? -1 : 0 });
    }
    this.anim = 'idle'; this.at = 0; this.cur = {}; this.look = [0, 0]; this.blink = 2; this.f = { wide: 0, happy: 0, sad: 0, brow: 0, squint: 0 }; this.sw = { x: 0, z: 0, vx: 0, vz: 0 };
    this.update(0);
  }
  keep(m) { this.mats.push(m); return m; }
  play(name) { if (this.anim !== name) { this.anim = name; this.at = 0; } return this; }
  // o: {speed: metres per second for run, sway: [x, z] acceleration, look: [yaw, pitch]}
  update(dt, o = {}) {
    this.t += dt; this.at += dt;
    const sp = Math.min(1, (o.speed || 0) / 10); this.ph += dt * (4 + (o.speed || 0) * 1.55);
    const A = ANIMS[this.anim] || ANIMS.idle, P = A({ t: ['punch', 'sneeze'].includes(this.anim) ? this.at : this.t, ph: this.ph, sp });
    const k = dt ? 1 - Math.exp(-dt * (this.anim === 'run' ? 22 : 13)) : 1;
    // springs for ears and tail
    const w = this.sw, [ax, az] = o.sway || [0, 0]; w.vx += (-w.x * 90 - w.vx * 7 + ax * 9) * dt; w.vz += (-w.z * 90 - w.vz * 7 + az * 9) * dt; w.x = Math.max(-0.7, Math.min(0.7, w.x + w.vx * dt)); w.z = Math.max(-0.7, Math.min(0.7, w.z + w.vz * dt));
    for (const n in this.b) {
      const c = this.cur[n] || (this.cur[n] = [0, 0, 0]), q = P[n] || [0, 0, 0];
      for (let i = 0; i < 3; i++) c[i] += (q[i] - c[i]) * k;
      const b = this.b[n]; b.rotation.set(c[0], c[1], c[2]);
      if (n.startsWith('tail')) { b.rotation.y += w.x * 0.8; b.rotation.x += w.z * 0.5; }
      if (n.startsWith('ear')) { b.rotation.z += w.x * 0.5; b.rotation.x += w.z * 0.6; }
    }
    const L = o.look || [0, 0]; this.look[0] += (L[0] - this.look[0]) * k; this.look[1] += (L[1] - this.look[1]) * k;
    this.b.head.rotation.y += this.look[0] * 0.65; this.b.head.rotation.x += this.look[1] * 0.6;
    const h = this.cur.pos || (this.cur.pos = [0, 0]); h[0] += ((P.x || 0) - h[0]) * k; h[1] += ((P.y || 0) - h[1]) * k;
    this.b.hips.position.set(this.hip0.x + h[0], this.hip0.y + h[1], this.hip0.z);
    // face
    const f = this.f; for (const n in f) f[n] += ((P[n] || 0) - f[n]) * k;
    this.blink -= dt; if (this.blink < -0.16) this.blink = 1.2 + Math.random() * 3.6;
    const shut = this.blink < 0 ? S((Math.min(0.16, -this.blink) / 0.16) * Math.PI) : 0;
    for (const { ball, up, lo, bg, e, s } of this.eyes) {
      const rest = e.sleepy || 0, close = Math.max(shut, f.squint * 0.92, rest * (1 - f.wide) + f.sad * 0.3, 0.02);
      up.rotation.x = lerp(-0.98 - f.wide * 0.25, 0.1, Math.min(1, close)); lo.rotation.x = Math.PI - lerp(-1.05, -0.1, Math.min(1, close * 0.75 + f.happy * 0.5));
      ball.rotation.set(this.look[1] * 0.35 + S(this.t * 0.7) * 0.03, this.look[0] * 0.4 + S(this.t * 0.43) * 0.06 - s * 0.05, 0);
      const angry = e.angry ? -0.55 : 0, br = f.brow || 0;
      bg.rotation.z = s * (br > 0 ? 0.35 * br : 0.6 * br) * -1 + s * angry * -0.8 + s * -0.12; bg.position.y = e.r * (1.3 + (f.wide * 0.3 + f.happy * 0.12) - (br < 0 ? 0.2 : 0) - (e.angry ? 0.2 : 0) - rest * 0.2);
    }
  }
  setShellCount(n) { const N = this.shells.length; this.shells.forEach((m, i) => { m.visible = n > 0 && (i % Math.max(1, Math.round(N / n)) === 0); }); }
  dispose() { for (const m of this.mats) m.dispose(); this.skeleton.dispose(); this.group.removeFromParent(); }
}
export const CAST = ['bosse', 'gunnar', 'signe', 'lars', 'kvack', 'greta', 'zorp', 'baron'];
