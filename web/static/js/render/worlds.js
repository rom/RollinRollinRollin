// The six surroundings. Everything is procedural: a sky shader per world,
// water or clouds below, and instanced props around (never on) the course.
import * as THREE from '../../vendor/three.bundle.min.js';
import { NOISE } from './glsl.js';
import { LOOKS } from './themes.js';
import { clock, beat, prop, M, bunGeometry } from './stage.js';
import { rng, hash } from '../sim/math.js';

const V3 = THREE.Vector3, C = (h) => new THREE.Color(h), TAU = Math.PI * 2;
const cyl = (a, b, h, n = 10, hs = 1) => new THREE.CylinderGeometry(a, b, h, n, hs), sph = (r, a = 16, b = 12) => new THREE.SphereGeometry(r, a, b), box = (x, y, z) => new THREE.BoxGeometry(x, y, z), cone = (r, h, n = 10) => new THREE.ConeGeometry(r, h, n), ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
const jitter = (g, a, seed = 1) => { // organic displacement that keeps shared corners together
  const p = g.attributes.position, r = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed) * 43758.5453; return s - Math.floor(s) - 0.5; };
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = (v) => Math.round(v * 200) / 200, n = r(q(x), q(y), q(z)); p.setXYZ(i, x + n * a, y + r(q(y), q(z), q(x)) * a, z + r(q(z), q(x), q(y)) * a); }
  return smooth(g);
};
// Average the normals of vertices that share a position: no facets.
const smooth = (g) => {
  g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, m = new Map(), key = (i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 500)).join();
  for (let i = 0; i < p.count; i++) { const k = key(i), a = m.get(k) || [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); m.set(k, a); }
  for (let i = 0; i < p.count; i++) { const a = m.get(key(i)), l = Math.hypot(...a) || 1; n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
  return g;
};
// Vertex colours plus world-space detail: grain, bumps and soft darkening
// towards the ground, so that bark, grass, leaves and stone look alive.
export function propMaterial(bump = 1, o = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, ...o });
  m.customProgramCacheKey = () => 'prop' + bump;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOp;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 opw=vec4(position,1.);\n#ifdef USE_INSTANCING\n opw=instanceMatrix*opw;\n#endif\n vOp=(modelMatrix*opw).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vOp; float phgt;\n${NOISE}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n float pd=length(vViewPosition),pf=1.-smoothstep(18.,70.,pd); float pn=fbm3(vOp*2.6); float pg=n3(vOp*14.)*.6+n3(vOp*31.)*.4; diffuseColor.rgb*=.66+.5*pn+(pg-.5)*.42*pf; phgt=(pn*.12+pg*.035)*pf;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition); float hx=dFdx(phgt),hy=dFdy(phgt); vec3 r1=cross(dy,normal),r2=cross(normal,dx); float dt=dot(dx,r1); normal=normalize(abs(dt)*normal+sign(dt)*(hx*r1+hy*r2)*${(1.6 * bump).toFixed(2)}); }`);
  };
  return m;
}

// ------------------------------------------------------------------- sky
const SKY = {
  day: `vec3 c=mix(uC1,uC0,pow(clamp(d.y,0.,1.),.55)); c=mix(uC2,c,smoothstep(-.02,.28,d.y));
    float s=max(dot(d,uSun),0.); c+=uSc*(pow(s,900.)*9.+pow(s,60.)*.35+pow(s,8.)*.13);
    if(d.y>.0&&uCl>0.){ vec2 p=d.xz/(d.y+.12)*1.5+uT*.012; float n=fbm(p+fbm(p*1.7)*.5); float a=smoothstep(1.02-uCl,1.36-uCl,n+.12); float l=fbm(p+uSun.xz*.22+fbm(p*1.7)*.5); vec3 k=mix(vec3(.93,.95,1.),vec3(.52,.62,.8),clamp((l-n)*2.6+.42,0.,1.)); k+=uSc*pow(s,12.)*.35; c=mix(c,k,a*smoothstep(0.,.16,d.y)); }`,
  space: `vec3 c=vec3(.004,.004,.016); float n=fbm3(d*2.2+3.),m=fbm3(d*4.5+n*2.); float band=exp(-pow(dot(d,normalize(vec3(.3,.8,.5)))*2.4,2.));
    c+=vec3(.42,.12,.75)*pow(n,3.)*2.1*band+vec3(.05,.42,.8)*pow(m,4.)*2.6*(1.-band*.4)+vec3(1.,.35,.45)*pow(max(0.,n*m*2.4-.35),2.)*1.7*band;
    for(int i=0;i<3;i++){ float sc=90.+float(i)*95.; vec3 q=d*sc,id=floor(q),f=fract(q)-.5; float h=h31(id+float(i)*17.); if(h>.965){ float tw=.7+.3*sin(uT*2.5+h*900.); c+=mix(vec3(.65,.8,1.),vec3(1.,.8,.55),h31(id+3.))*smoothstep(.34,.0,length(f))*tw*(h-.965)*46.; } }
    float s=max(dot(d,uSun),0.); c+=vec3(1.,.93,.8)*(pow(s,2200.)*12.+pow(s,120.)*.32+pow(s,14.)*.06);`,
  abstract: `float a=atan(d.x,d.z),y=d.y; float w=fbm3(d*2.+uT*.05); float r=sin(y*9.+w*6.+uT*.25); vec3 c=mix(uC0,uC1,smoothstep(-.6,.7,r)); c=mix(c,uC2,smoothstep(.55,1.,sin(a*3.+w*8.-uT*.2))*.75);
    float ln=abs(fract(y*7.+w*2.4)-.5); c+=vec3(1.,.9,1.)*smoothstep(.03,.0,ln)*.35*(1.+uBt); float dots=smoothstep(.2,.14,length(fract(vec2(a*7.,y*11.))-.5)); c=mix(c,vec3(.09,.03,.22),dots*.34*smoothstep(.2,-.3,y)); c*=.82;`,
};
function skyMaterial(world, look) {
  const kind = world === 'space' ? 'space' : world === 'abstract' ? 'abstract' : 'day';
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uT: clock, uBt: beat, uC0: { value: C(look.sky[0]) }, uC1: { value: C(look.sky[1]) }, uC2: { value: C(look.sky[2]) }, uSc: { value: C(look.sun) }, uSun: { value: new V3(...look.sunDir).normalize() }, uCl: { value: look.clouds } },
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `${NOISE} varying vec3 vD; uniform float uT,uBt,uCl; uniform vec3 uC0,uC1,uC2,uSc,uSun; void main(){ vec3 d=normalize(vD); ${SKY[kind]} gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}
// ------------------------------------------------------------ water and clouds
function waterMaterial(look, o = {}) {
  return new THREE.ShaderMaterial({
    transparent: !!o.clear, uniforms: { uT: clock, uDeep: { value: C(o.deep || '#0b6fa8') }, uSh: { value: C(o.shallow || '#3fd6cf') }, uSky: { value: C(look.sky[1]) }, uSun: { value: new V3(...look.sunDir).normalize() }, uFog: { value: C(look.fog) }, uFd: { value: look.fogD }, uW: { value: o.wave ?? 1 }, uIs: { value: o.islands || Array.from({ length: 12 }, () => new V3(0, 0, 0)) } },
    vertexShader: `${NOISE} varying vec3 vP; uniform float uT,uW; void main(){ vec4 w=modelMatrix*vec4(position,1.); w.y+=uW*(sin(w.x*.12+uT*.9)*.25+sin(w.z*.17-uT*1.1)*.2); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${NOISE} varying vec3 vP; uniform float uT,uFd,uW; uniform vec3 uDeep,uSh,uSky,uSun,uFog; uniform vec3 uIs[12];
      void main(){ vec3 V=cameraPosition-vP; float D=length(V); V/=D; vec2 p=vP.xz; float fade=exp(-D*.012);
        vec2 e=vec2(.25,0.); float t=uT; 
        #define H(q) (fbm((q)*.32+t*.22)*.7+fbm((q)*.9-t*.3)*.3)
        float h=H(p),hx=H(p+e.xy),hy=H(p+e.yx); vec3 N=normalize(vec3((h-hx)*2.3*uW*fade,1.,(h-hy)*2.3*uW*fade));
        float shore=0.; for(int i=0;i<12;i++) if(uIs[i].z>0.) shore=max(shore,1.-smoothstep(uIs[i].z,uIs[i].z*1.9,length(p-uIs[i].xy)+fbm(p*.25)*3.));
        float fr=.03+.97*pow(1.-max(dot(N,V),0.),5.); vec3 c=mix(uDeep,uSh,clamp(h*.55+shore*.9-.08,0.,1.));
        c=mix(c,uSky*1.02,clamp(fr,0.,.85)); vec3 R=reflect(-V,N); c+=vec3(1.,.95,.82)*(pow(max(dot(R,uSun),0.),220.)*3.2+pow(max(dot(R,uSun),0.),24.)*.12);
        float foam=smoothstep(.62,.72,h+shore*.24*(.6+.4*sin(t*1.3+shore*14.)))*(.25+shore); c=mix(c,vec3(1.),clamp(foam,0.,.85));
        float f=1.-exp(-uFd*uFd*D*D*1.4); gl_FragColor=vec4(mix(c,uFog,f),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
function cloudSea(look) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT: clock, uFog: { value: C(look.fog) }, uSun: { value: new V3(...look.sunDir).normalize() } },
    vertexShader: `${NOISE} varying vec3 vP; varying float vH; uniform float uT; void main(){ vec4 w=modelMatrix*vec4(position,1.); vH=fbm(w.xz*.045+uT*.012); w.y+=vH*15.; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${NOISE} varying vec3 vP; varying float vH; uniform float uT; uniform vec3 uFog,uSun; void main(){ float D=length(cameraPosition-vP); float n=fbm(vP.xz*.13+uT*.02),m=fbm((vP.xz+uSun.xz*2.5)*.13+uT*.02); float l=clamp((n-m)*3.+vH*1.15,0.,1.); vec3 c=mix(vec3(.34,.42,.78),vec3(.88,.86,.92),l); c=mix(c,vec3(.95,.62,.72),smoothstep(.5,.2,vH)*.4); gl_FragColor=vec4(mix(c,uFog,1.-exp(-D*D*.00004)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
// ---------------------------------------------------------------------- props
export const PROPS = {
  palm(r) {
    const L = [], H = 6 + r() * 2.5, bend = 1.4 + r() * 1.4, at = (t) => [bend * t * t, H * t];
    for (let i = 0; i < 12; i++) { const t = i / 12, [x, y] = at(t), [x2] = at(t + 1 / 12); L.push([cyl(0.2 - t * 0.09, 0.27 - t * 0.09, H / 12 + 0.05, 9), i % 2 ? '#9b7448' : '#846038', M(x, y + H / 24, 0, 0, 0, -Math.atan2(x2 - x, H / 12))]); }
    const [tx, ty] = at(1);
    for (let k = 0; k < 11; k++) { const a = (k / 11) * TAU + r() * 0.3, len = 3 + r() * 0.7, droop = 0.5 + r() * 0.35, g = new THREE.PlaneGeometry(0.95, len, 6, 9), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), t = (p.getY(i) + len / 2) / len, w = Math.sin(Math.min(1, t * 1.12 + 0.08) * Math.PI) ** 0.6, saw = 0.72 + 0.28 * (i % 2); const dd = t * len; p.setXYZ(i, x * w * saw, 0.65 * Math.sin(t * 2) - droop * t * t * 2.3 - Math.abs(x) * 0.5, dd); }
      g.computeVertexNormals(); L.push([g, k % 2 ? '#3f9f3c' : '#57b944', M(tx, ty + 0.1, 0, 0, a, 0)]); }
    for (let k = 0; k < 4; k++) L.push([sph(0.19, 10, 8), '#6a4423', M(tx + Math.cos(k * 1.7) * 0.25, ty - 0.12, Math.sin(k * 1.7) * 0.25)]);
    return prop(L);
  },
  spruce(r) { const L = [[cyl(0.13, 0.28, 2, 8), '#5b3f28', M(0, 0.6, 0)]], n = 9, H = 7 + r() * 3; for (let i = 0; i < n; i++) { const t = i / n, R = (1 - t) * 2.1 + 0.25, g = jitter(cone(R, H / n * 2.1, 13), 0.22, i); const p = g.attributes.position; for (let k = 0; k < p.count; k++) if (p.getY(k) < 0) p.setY(k, p.getY(k) - 0.28 * (k % 2)); smooth(g); L.push([g, ['#1f5a35', '#2a6b3b', '#367a40'][i % 3], M(0, 1.2 + t * H, 0, 0, i * 1.3, 0)]); } return prop(L); },
  birch(r) { const H = 5.5 + r() * 2, L = [[cyl(0.09, 0.2, H, 9, 6), '#f2efe6', M(0, H / 2, 0)]]; for (let i = 0; i < 9; i++) L.push([box(0.2, 0.05 + r() * 0.05, 0.1), '#2b2926', M(Math.cos(i * 2.4) * (0.16 - i * 0.008), 0.6 + i * 0.5, Math.sin(i * 2.4) * (0.16 - i * 0.008), 0, -i * 2.4 + 1.57, 0)]); for (let i = 0; i < 9; i++) { const a = r() * TAU, q = r() * 1.2; L.push([jitter(ico(0.85 + r() * 0.55, 2), 0.3, i), ['#8cc63f', '#a6d64f', '#74b13a'][i % 3], M(Math.cos(a) * q, H - 1.2 + r() * 2.3, Math.sin(a) * q)]); } return prop(L); },
  cottage() { const R = '#a8281c', W = '#fff8ea', L = [[box(4, 2.4, 3), R, M(0, 1.5, 0)], [box(4.2, 0.4, 3.2), '#8b8f94', M(0, 0.2, 0)]]; for (let i = 0; i < 17; i++) L.push([box(0.05, 2.4, 0.06), '#8d1f15', M(-1.9 + i * 0.2375, 1.5, 1.51)]); for (const s of [-1, 1]) { L.push([box(4.6, 0.16, 2.25), '#3b3437', M(0, 3.35, s * 0.86, s * 0.72, 0, 0)]); L.push([box(0.16, 2.4, 0.16), W, M(s * 1.98, 1.5, 1.48)]); L.push([box(0.16, 2.4, 0.16), W, M(s * 1.98, 1.5, -1.48)]); const t = new THREE.CylinderGeometry(0.01, 1.62, 1.35, 4, 1); L.push([t, R, M(s * 1.96, 3.3, 0, 0, Math.PI / 4, 0, 0.05, 1, 1.32)]); } for (const x of [-1.15, 1.15]) { L.push([box(0.95, 1.05, 0.1), W, M(x, 1.75, 1.54)], [box(0.36, 0.42, 0.12), '#ffe9a0', M(x - 0.2, 1.98, 1.55)], [box(0.36, 0.42, 0.12), '#ffe9a0', M(x + 0.2, 1.98, 1.55)], [box(0.36, 0.42, 0.12), '#ffe9a0', M(x - 0.2, 1.5, 1.55)], [box(0.36, 0.42, 0.12), '#ffe9a0', M(x + 0.2, 1.5, 1.55)], [box(1.05, 0.18, 0.25), '#8b5a30', M(x, 1.14, 1.62)]); for (let k = 0; k < 5; k++) L.push([sph(0.09, 7, 5), ['#ff5f7a', '#ffffff'][k % 2], M(x - 0.4 + k * 0.2, 1.3, 1.65)]); } L.push([box(0.95, 1.75, 0.1), W, M(0, 1.3, 1.53)], [box(0.72, 1.6, 0.12), '#2f6d4f', M(0, 1.25, 1.55)], [box(0.5, 1.4, 0.5), '#a55038', M(1.1, 4.1, -0.4)]); return prop(L); },
  dala() { const R = '#d4311f', L = [[sph(1, 26, 18), R, M(0, 2.1, 0, 0, 0, 0, 1.45, 0.95, 0.75)], [cyl(0.42, 0.72, 1.7, 18), R, M(1.05, 3.1, 0, 0, 0, -0.45)], [sph(0.55, 20, 14), R, M(1.55, 3.95, 0, 0, 0, -0.55, 1.35, 0.85, 0.72)]]; for (const [x, z] of [[0.85, 0.35], [0.85, -0.35], [-0.85, 0.35], [-0.85, -0.35]]) L.push([cyl(0.27, 0.32, 1.7, 12), R, M(x, 0.85, z)], [cyl(0.33, 0.34, 0.25, 12), '#1f3f7a', M(x, 0.13, z)]); L.push([new THREE.TorusGeometry(0.86, 0.09, 8, 30), '#f7c531', M(0.1, 2.15, 0, 0, Math.PI / 2, 0, 0.8, 1, 1)], [new THREE.TorusGeometry(0.9, 0.07, 8, 30), '#2a7f4a', M(-0.12, 2.15, 0, 0, Math.PI / 2, 0, 0.8, 1, 1)], [new THREE.TorusGeometry(0.52, 0.07, 8, 26), '#f7c531', M(1.18, 3.25, 0, 1.1, Math.PI / 2, 0)]); for (let i = 0; i < 7; i++) L.push([sph(0.17, 10, 8), i % 2 ? '#ffffff' : '#2a7f4a', M(0.52 + i * 0.13, 2.95 + i * 0.22, 0, 0, 0, 0, 1, 1, 1.6)]); for (const s of [-1, 1]) { L.push([sph(0.07, 10, 8), '#1a1a1a', M(1.75, 4.1, s * 0.33)], [cone(0.13, 0.32, 8), R, M(1.2, 4.45, s * 0.2)]); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; L.push([sph(0.12, 8, 6), k % 2 ? '#ffffff' : '#f7c531', M(-0.35 + Math.cos(a) * 0.3, 2.2 + Math.sin(a) * 0.3, s * 0.72, 0, 0, 0, 1, 1, 0.4)]); } } return prop(L); },
  mushroom(r) { const s = 0.5 + r() * 0.6, L = [[cyl(0.2, 0.3, 1, 12), '#fff3dc', M(0, 0.5 * s, 0, 0, 0, 0, s)], [new THREE.SphereGeometry(0.75, 22, 10, 0, TAU, 0, Math.PI / 2), '#d8261d', M(0, 0.95 * s, 0, 0, 0, 0, s, s * 0.8, s)], [cyl(0.74, 0.3, 0.1, 22), '#ffe9c8', M(0, 0.92 * s, 0, 0, 0, 0, s)]]; for (let i = 0; i < 9; i++) { const a = i * 2.4, q = 0.2 + (i % 3) * 0.2; L.push([sph(0.08, 8, 6), '#ffffff', M(Math.cos(a) * q * s, (0.95 + Math.sqrt(Math.max(0, 1 - (q / 0.75) ** 2)) * 0.6) * s, Math.sin(a) * q * s, 0, 0, 0, s, s * 0.6, s)]); } return prop(L); },
  hill(r, c = ['#5c8f3a', '#6da144', '#4c7d33']) { const g = jitter(ico(1, 4), 0.045, r() * 99), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.max(-0.2, p.getY(i)) * 0.5); smooth(g); return prop([[g, c[(r() * c.length) | 0]]]); },
  parasol(r) { const c = [['#ff4f5e', '#ffffff'], ['#2fa8e0', '#fff4c0'], ['#ffb020', '#ffffff']][(r() * 3) | 0], L = [[cyl(0.05, 0.05, 3, 8), '#ffffff', M(0, 1.5, 0, 0.12, 0, 0)]]; for (let i = 0; i < 12; i++) L.push([new THREE.SphereGeometry(1.7, 5, 6, (i / 12) * TAU, TAU / 12, 0, 1.1), c[i % 2], M(0, 1.45, 0.18, 0.12, 0, 0)]); L.push([box(0.9, 0.07, 2.1), c[0], M(1.7, 0.12, 0, 0, 0.2, 0)], [sph(0.38, 18, 12), '#ffdf3f', M(-1.3, 0.38, 0.6)]); return prop(L); },
  boat() { const W = '#ffffff', L = [], hull = new THREE.SphereGeometry(1, 20, 10, 0, TAU, Math.PI / 2, Math.PI / 2); L.push([hull, '#e8453c', M(0, 0.6, 0, 0, 0, 0, 1, 0.8, 2.4)], [cyl(1, 1, 0.1, 20), '#c98f55', M(0, 0.58, 0, 0, 0, 0, 1, 1, 2.4)], [new THREE.TorusGeometry(1, 0.07, 8, 30), W, M(0, 0.62, 0, Math.PI / 2, 0, 0, 1, 2.4, 1)], [cyl(0.06, 0.08, 6, 8), '#8b5a30', M(0, 3.5, 0.3)]); const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(1.5, 1.5, 0, 5); s.lineTo(0, 0); L.push([new THREE.ShapeGeometry(s, 12), '#fff6dd', M(0.02, 1.3, 0.2, 0, Math.PI / 2, 0, 1.7, 1, 1)]); const t = new THREE.Shape(); t.moveTo(0, 0); t.lineTo(1.6, 0.2); t.lineTo(0, 4); L.push([new THREE.ShapeGeometry(t), '#ffb347', M(-0.02, 1.3, 0.45, 0, -Math.PI / 2, 0)]); return prop(L); },
  duck() { const Y = '#ffd62e'; return prop([[sph(1, 30, 20), Y, M(0, 0.6, 0, 0, 0, 0, 1.15, 0.8, 1.45)], [sph(0.72, 28, 18), Y, M(0, 1.75, 0.75)], [cone(0.45, 1, 16), Y, M(0, 1.05, -1.35, -0.9, 0, 0)], [sph(0.4, 18, 12), '#ff7a1a', M(0, 1.62, 1.48, 0, 0, 0, 0.9, 0.35, 0.85)], ...[-1, 1].flatMap((s) => [[sph(0.6, 18, 12), '#ffc814', M(s * 1.02, 0.75, -0.15, 0, 0, s * -0.3, 0.35, 0.6, 1.2)], [sph(0.13, 14, 10), '#111111', M(s * 0.33, 1.98, 1.32)], [sph(0.045, 8, 6), '#ffffff', M(s * 0.35, 2.04, 1.43)]])]); },
  lighthouse() { const L = [[jitter(ico(3, 2), 0.7, 3), '#8a8274', M(0, -0.8, 0, 0, 0, 0, 1.3, 0.7, 1.3)]]; for (let i = 0; i < 6; i++) L.push([cyl(1.15 - i * 0.09, 1.25 - i * 0.09, 1.6, 26), i % 2 ? '#ffffff' : '#e23b34', M(0, 1.8 + i * 1.6, 0)]); L.push([cyl(1.05, 1.05, 0.2, 26), '#3a3f4c', M(0, 10.7, 0)], [cyl(0.55, 0.55, 1.1, 18), '#fff3a8', M(0, 11.3, 0)], [cone(0.95, 0.9, 26), '#e23b34', M(0, 12.3, 0)]); return prop(L); },
  gull() { return prop([[sph(0.3, 14, 10), '#ffffff', M(0, 0, 0, 0, 0, 0, 0.75, 0.7, 1.7)], [sph(0.19, 12, 8), '#ffffff', M(0, 0.12, 0.52)], [cone(0.06, 0.24, 8), '#ffa51f', M(0, 0.09, 0.78, Math.PI / 2, 0, 0)]]); },
  broad(r) { const H = 7 + r() * 4, L = [[cyl(0.4, 0.85, H, 10, 5), '#6b5136', M(0, H / 2, 0)]]; for (let k = 0; k < 5; k++) L.push([cone(0.5, 2.6, 6), '#5d4630', M(Math.cos(k * 1.256) * 0.8, 0.7, Math.sin(k * 1.256) * 0.8, Math.sin(k * 1.256) * 0.5, 0, -Math.cos(k * 1.256) * 0.5)]); for (let i = 0; i < 15; i++) { const a = r() * TAU, q = Math.sqrt(r()) * 3.4; L.push([jitter(ico(1.1 + r() * 0.95, 2), 0.42, i), ['#2f8a3a', '#46a43c', '#23703a', '#6cbf3f'][i % 4], M(Math.cos(a) * q, H - 0.4 + r() * 2.3 - q * 0.25, Math.sin(a) * q, 0, 0, 0, 1, 0.68, 1)]); } for (let i = 0; i < 6; i++) { const a = r() * TAU, q = 1.5 + r() * 2, l = 2 + r() * 4; L.push([cyl(0.035, 0.035, l, 5), '#4f8a34', M(Math.cos(a) * q, H - l / 2, Math.sin(a) * q)]); } return prop(L); },
  fern(r) { const L = []; for (let k = 0; k < 10; k++) { const len = 1.3 + r() * 0.9, g = new THREE.PlaneGeometry(0.55, len, 2, 7), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + len / 2) / len; p.setXYZ(i, p.getX(i) * Math.sin(Math.min(1, t + 0.12) * Math.PI) * (0.75 + 0.25 * (Math.floor(i / 3) % 2)), Math.sin(t * 2.2) * 0.8 * len * 0.6, t * len); } g.computeVertexNormals(); L.push([g, ['#3aa845', '#5cc04a', '#2d8f3f'][k % 3], M(0, 0, 0, 0, (k / 10) * TAU, 0)]); } if (r() > 0.4) for (let i = 0; i < 5; i++) L.push([sph(0.22, 10, 8), ['#ff4f86', '#ffb020', '#ff5f3a'][(r() * 3) | 0], M(Math.cos(i * 1.256) * 0.2, 1.05, Math.sin(i * 1.256) * 0.2, 0, 0, 0, 1, 0.5, 1)]); return prop(L); },
  temple() { const S = ['#a8a27e', '#97926f', '#b5ae88'], L = []; for (let i = 0; i < 6; i++) { const w = 12 - i * 1.85; L.push([box(w, 1.25, w), S[i % 3], M(0, 0.6 + i * 1.25, 0)], [box(w + 0.25, 0.2, w + 0.25), '#7f7c5c', M(0, 1.2 + i * 1.25, 0)]); for (let k = 0; k < 4; k++) L.push([box(0.9, 0.12, 0.5), '#5b8f3f', M((k - 1.5) * w * 0.24, 1.33 + i * 1.25, w / 2 - 0.2)]); } for (let i = 0; i < 18; i++) L.push([box(2.2, 0.42, 0.5), '#c2bb95', M(0, 0.2 + i * 0.42, 6.6 - i * 0.31)]); L.push([box(2.8, 2.2, 2.8), '#aaa47f', M(0, 8.5, 0)], [box(1.1, 1.6, 0.2), '#2a2418', M(0, 8.2, 1.42)], [box(3.4, 0.35, 3.4), '#d9a441', M(0, 9.75, 0)], [cone(1.4, 1.2, 4), '#d9a441', M(0, 10.5, 0, 0, Math.PI / 4, 0)]); return prop(L); },
  tiki() { const W = '#8a5a32', L = [[cyl(0.85, 0.95, 4.2, 14), W, M(0, 2.1, 0)], [cyl(1.02, 1.02, 0.35, 14), '#d9a441', M(0, 2.55, 0)], [box(1.5, 0.75, 0.4), '#2c1a10', M(0, 1.45, 0.75)]]; for (let i = 0; i < 6; i++) L.push([box(0.19, 0.27, 0.12), '#fff3d0', M(-0.55 + i * 0.22, 1.66, 0.95)], [box(0.19, 0.27, 0.12), '#fff3d0', M(-0.55 + i * 0.22, 1.25, 0.95)]); for (const s of [-1, 1]) L.push([cyl(0.35, 0.35, 0.2, 18), '#fff3d0', M(s * 0.42, 3.15, 0.8, Math.PI / 2, 0, 0)], [cyl(0.16, 0.16, 0.25, 14), '#c4321f', M(s * 0.42, 3.15, 0.84, Math.PI / 2, 0, 0)], [box(0.7, 0.18, 0.3), '#3f2715', M(s * 0.42, 3.6, 0.85, 0, 0, s * -0.25)], [box(0.25, 1.1, 0.7), '#d9a441', M(s * 1, 2.9, 0)]); L.push([box(0.35, 0.8, 0.4), '#6f4526', M(0, 2.8, 0.98)]); for (let i = 0; i < 7; i++) L.push([sph(0.5, 8, 6), ['#ff4f5e', '#ffb020', '#2fb86a'][i % 3], M(Math.cos((i / 7) * Math.PI) * 0.75, 4.6, 0, 0, 0, (i / 7) * Math.PI - 1.57, 0.3, 1.5, 0.12)]); return prop(L); },
  island(r) { const g = jitter(new THREE.SphereGeometry(1, 26, 16), 0.09, r() * 50), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0.05) p.setY(i, y * 0.2); else { const q = 1 - Math.min(1, -y) * 0.72; p.setX(i, p.getX(i) * q); p.setZ(i, p.getZ(i) * q); p.setY(i, y * 1.35); } } smooth(g); const L = [[g, '#a08a74']], top = new THREE.SphereGeometry(1.02, 26, 8, 0, TAU, 0, Math.PI / 2); L.push([top, '#7ccf52', M(0, 0.0, 0, 0, 0, 0, 1, 0.23, 1)]); for (let i = 0; i < 5; i++) { const a = r() * TAU, q = 0.2 + r() * 0.5, x = Math.cos(a) * q, z = Math.sin(a) * q; L.push([cyl(0.02, 0.035, 0.3, 6), '#8a6240', M(x, 0.32, z)], [jitter(ico(0.17, 2), 0.05, i), ['#ff9ec6', '#ffc3dd', '#8fdc62'][i % 3], M(x, 0.54, z)]); } return prop(L); },
  balloon(r) { const cs = [['#ff4f5e', '#ffe14a'], ['#3aa0ff', '#ffffff'], ['#b86bff', '#ffd23c'], ['#2fd07a', '#fff4c0']][(r() * 4) | 0], L = []; for (let i = 0; i < 12; i++) L.push([new THREE.SphereGeometry(2, 4, 20, (i / 12) * TAU, TAU / 12), cs[i % 2], M(0, 4, 0, 0, 0, 0, 1, 1.15, 1)]); L.push([cyl(0.75, 0.42, 0.9, 20), cs[0], M(0, 1.72, 0)], [cyl(0.5, 0.4, 0.62, 14), '#a8703a', M(0, 0.2, 0)], [new THREE.TorusGeometry(0.5, 0.06, 8, 20), '#7a4d24', M(0, 0.52, 0, Math.PI / 2, 0, 0)]); for (let i = 0; i < 4; i++) L.push([cyl(0.02, 0.02, 1, 5), '#5a4630', M(Math.cos(i * 1.57) * 0.44, 0.95, Math.sin(i * 1.57) * 0.44)]); return prop(L); },
  puff(r) { const L = []; for (let i = 0; i < 9; i++) { const a = r() * TAU, q = r() * 1.7; L.push([ico(0.65 + r() * 0.65, 3), '#ffffff', M(Math.cos(a) * q * 1.3, r() * 0.5, Math.sin(a) * q * 0.7, 0, 0, 0, 1, 0.8, 1)]); } return prop(L); },
  sausage() { const L = [[new THREE.CapsuleGeometry(1.5, 7, 14, 30), '#c8472e', M(0, 0, 0, Math.PI / 2, 0, 0)], [box(1, 0.8, 2.6), '#8b5a30', M(0, -1.9, 0)]]; const z = []; for (let i = 0; i < 40; i++) z.push(new V3(Math.sin(i * 0.8) * 0.45, 1.5, -4 + i * 0.205)); L.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(z), 160, 0.14, 8), '#ffd62e']); for (let i = 0; i < 4; i++) L.push([box(0.12, 1.5, 1.4), '#ffd62e', M(Math.cos(i * 1.57) * 1.3, Math.sin(i * 1.57) * 1.3, -4.8, 0, 0, i * 1.57 + 1.57)]); return prop(L); },
  rock(r) { const sd = r() * 9, g = jitter(ico(1, 3), 0.1, r() * 77), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = 0.8 + 0.2 * Math.sin(x * 4 + sd) * Math.cos(y * 5) + 0.1 * Math.sin(z * 9); p.setXYZ(i, x * d * 1.25, y * d, z * d); } smooth(g); return prop([[g, ['#7d7488', '#6d6a80', '#8f7f78'][(r() * 3) | 0]]]); },
  satellite() { const L = [[cyl(0.7, 0.7, 2, 18), '#dfe5ee', M(0, 0, 0, 0, 0, Math.PI / 2)], [new THREE.SphereGeometry(0.9, 22, 10, 0, TAU, 0, 1.1), '#ffffff', M(0, 0.35, 0, Math.PI, 0, 0)], [cyl(0.04, 0.04, 1.2, 6), '#ff9a3c', M(0, 1.1, 0)], [sph(0.13, 10, 8), '#ff3b4e', M(0, 1.75, 0)]]; for (const s of [-1, 1]) { L.push([box(3.4, 0.06, 1.5), '#2247a8', M(s * 3, 0, 0)]); for (let i = 0; i < 6; i++) L.push([box(0.05, 0.09, 1.52), '#9fb6e8', M(s * (1.5 + i * 0.6), 0, 0)]); } return prop(L); },
  cow() { const W = '#ffffff', B = '#1c1c22', L = [[sph(1, 24, 16), W, M(0, 0, 0, 0, 0, 0, 0.9, 0.85, 1.4)], [sph(0.52, 20, 14), W, M(0, 0.55, 1.5)], [sph(0.36, 18, 12), '#ffb3bd', M(0, 0.4, 1.9, 0, 0, 0, 1.05, 0.8, 0.8)], [sph(0.3, 14, 10), '#ff9fb0', M(0, -0.8, -0.5)], [sph(0.5, 14, 10), B, M(0.62, 0.35, 0.2, 0, 0, 0, 0.6, 1, 1.1)], [sph(0.45, 14, 10), B, M(-0.6, 0.25, -0.6, 0, 0, 0, 0.6, 1, 1)], [new THREE.TorusGeometry(0.55, 0.13, 10, 26), '#cfd8e6', M(0, 0.4, 1.15)]]; for (const [x, z] of [[0.45, 0.8], [-0.45, 0.8], [0.45, -0.8], [-0.45, -0.8]]) L.push([cyl(0.2, 0.18, 1.1, 10), W, M(x * 1.2, -1.05, z * 1.15, z * 0.5, 0, x)], [cyl(0.21, 0.23, 0.3, 10), '#4a4a55', M(x * 1.55, -1.65, z * 1.5, z * 0.5, 0, x)]); for (const s of [-1, 1]) L.push([sph(0.075, 8, 6), B, M(s * 0.2, 0.75, 1.93)], [sph(0.2, 10, 8), W, M(s * 0.6, 0.72, 1.35, 0, 0, 0, 1.3, 0.6, 0.4)], [cone(0.08, 0.3, 8), '#e8d9b0', M(s * 0.25, 1.1, 1.4)]); return prop(L); },
  knot(r) { const t = (r() * 5) | 0, c = ['#ff2f8f', '#20e0d0', '#ffe600', '#7a4dff', '#ff7a2f'][(r() * 5) | 0]; return prop([[[new THREE.TorusKnotGeometry(0.8, 0.26, 130, 16, 2, 3), new THREE.TorusGeometry(0.9, 0.34, 22, 48), new THREE.OctahedronGeometry(1.15, 0), new THREE.BoxGeometry(1.4, 1.4, 1.4, 1, 1, 1), new THREE.SphereGeometry(1, 34, 24)][t], c]]); },
};

export const night = { value: 1 };
export class Surroundings {
  constructor(world, { level, quality = 2, seed = 1 } = {}) {
    this.group = new THREE.Group(); this.world = world; this.look = LOOKS[world]; this.anim = []; this.dis = [];
    const L = this.look, K = (x) => { this.dis.push(x); return x; }, r = rng(hash(world + seed)); this.K = K; this.r = r; this.q = quality;
    this.dome = new THREE.Mesh(K(new THREE.SphereGeometry(400, 48, 32)), K(skyMaterial(world, L))); this.dome.frustumCulled = false; this.dome.renderOrder = -10; this.group.add(this.dome);
    this.vm = K(propMaterial(1)); this.pm = K(propMaterial(0.12, { roughness: 0.45 }));
    const pts = level ? level.route.filter((q) => q.mover === undefined).map((q) => q.p) : [[0, 0, 0]];
    this.pts = pts; const b = pts.reduce((a, p) => [Math.min(a[0], p[0]), Math.max(a[1], p[0]), Math.min(a[2], p[2]), Math.max(a[3], p[2]), Math.min(a[4], p[1])], [0, 0, 0, 0, 0]);
    this.c = [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2]; this.rad = Math.max(b[1] - b[0], b[3] - b[2]) / 2; this.low = Math.min(0, b[4]);
    this[world]();
    // the sky, the sea and other glowing things do not care about lamps, so
    // "lights out" has to turn them down one by one
    this.group.traverse((o) => { const m = o.material; if (!m?.isShaderMaterial || m.uniforms.uNight) return; m.uniforms.uNight = night; const f = m.fragmentShader, i = f.lastIndexOf('}'); m.fragmentShader = 'uniform float uNight;\n' + f.slice(0, i) + '\n gl_FragColor.rgb*=uNight; }'; });
  }
  far(p, d) { for (const q of this.pts) if (Math.hypot(q[0] - p[0], q[2] - p[1]) < d) return false; return true; }
  // a random place around the course, at least d away from it
  spot(d, spread = 60) { for (let i = 0; i < 60; i++) { const a = this.r() * TAU, q = this.r() * (this.rad + spread) + 4, p = [this.c[0] + Math.cos(a) * q, this.c[1] + Math.sin(a) * q]; if (this.far(p, d)) return p; } const a = this.r() * TAU; return [this.c[0] + Math.cos(a) * (this.rad + spread), this.c[1] + Math.sin(a) * (this.rad + spread)]; }
  // scatter n instances over a few geometry variants
  scatter(name, n, variants, place, mat = this.vm, shadow = false) {
    n = Math.max(1, Math.round(n * [0.35, 0.65, 1, 1.25][this.q]));
    for (let v = 0; v < variants; v++) {
      const g = this.K(PROPS[name](this.r)), k = Math.ceil(n / variants), m = new THREE.InstancedMesh(g, mat, k); let c = 0;
      for (let i = 0; i < k; i++) { const t = place(i * variants + v); if (t) m.setMatrixAt(c++, t); }
      m.count = c; m.castShadow = shadow; m.receiveShadow = false; m.computeBoundingSphere(); this.dis.push(m); this.group.add(m);
    }
  }
  one(name, x, y, z, s = 1, ry = 0, fn) { const m = new THREE.Mesh(this.K(PROPS[name](this.r)), ['duck', 'balloon', 'boat', 'satellite', 'cow', 'dala', 'cottage', 'lighthouse', 'sausage'].includes(name) ? this.pm : this.vm); m.position.set(x, y, z); m.scale.setScalar(s); m.rotation.y = ry; this.group.add(m); if (fn) this.anim.push((t) => fn(m, t)); return m; }
  floor(mat, y, size = 700, seg = 120) { const m = new THREE.Mesh(this.K(new THREE.PlaneGeometry(size, size, seg, seg)), this.K(mat)); m.rotation.x = -Math.PI / 2; m.position.set(this.c[0], y, this.c[1]); this.group.add(m); return m; }
  birds(n, y, color) {
    const body = this.K(PROPS.gull()), wing = this.K(new THREE.PlaneGeometry(1.1, 0.38, 4, 1).translate(0.55, 0, 0).rotateX(-Math.PI / 2)), wm = this.K(new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.8 }));
    for (let i = 0; i < n; i++) { const g = new THREE.Group(), a = new THREE.Mesh(wing, wm), b = new THREE.Mesh(wing, wm); b.rotation.y = Math.PI; const bh = new THREE.Group(), ah = new THREE.Group(); ah.add(a); bh.add(b); g.add(new THREE.Mesh(body, this.vm), ah, bh); this.group.add(g); const R = 18 + this.r() * 40, h = y + this.r() * 10, o = this.r() * TAU, s = (0.1 + this.r() * 0.12) * (i % 2 ? 1 : -1);
      this.anim.push((t) => { const q = o + t * s; g.position.set(this.c[0] + Math.cos(q) * R, h + Math.sin(t * 0.7 + o) * 1.5, this.c[1] + Math.sin(q) * R); g.rotation.y = -q + (s > 0 ? 0 : Math.PI); const f = Math.sin(t * 7 + o) * 0.55 * (0.4 + 0.6 * Math.max(0, Math.sin(t * 0.8 + o))); ah.rotation.z = f; bh.rotation.z = -f; }); }
  }
  beach() {
    const y = this.low - 11, isl = []; for (let i = 0; i < 11; i++) { const [x, z] = this.spot(15, 50 + i * 7), s = 7 + this.r() * 9; isl.push(new V3(x, z, s)); }
    while (isl.length < 12) isl.push(new V3(0, 0, 0));
    this.floor(waterMaterial(this.look, { islands: isl.map((v) => new V3(v.x, v.y, v.z * 0.9)) }), y);
    const sand = ['#f2d79c', '#eccb87', '#f7e1ae'], r = this.r;
    isl.forEach((v, i) => { if (!v.z) return; const m = new THREE.Mesh(this.K(PROPS.hill(r, sand)), this.vm); m.position.set(v.x, y - 0.6, v.y); m.scale.set(v.z, v.z * 0.36, v.z); this.group.add(m); });
    const on = (d = 0.55) => { const v = isl[(r() * 11) | 0], a = r() * TAU, q = Math.sqrt(r()) * d; return [v.x + Math.cos(a) * q * v.z, y - 0.7 + v.z * 0.36 * 0.5 * Math.sqrt(1 - q * q), v.y + Math.sin(a) * q * v.z]; };
    this.scatter('palm', 46, 4, () => { const p = on(0.6), s = 0.8 + r() * 0.5; return M(p[0], p[1] - 0.2, p[2], 0, r() * TAU, 0, s); });
    this.scatter('parasol', 20, 3, () => { const p = on(0.8); return M(p[0], p[1] - 0.1, p[2], 0, r() * TAU, 0, 1); });
    for (let i = 0; i < 5; i++) { const [x, z] = this.spot(14, 60), a = r() * TAU, o = r() * 9; this.one('boat', x, y, z, 1.2, a, (m, t) => { m.position.y = y + Math.sin(t * 0.9 + o) * 0.35; m.rotation.set(Math.sin(t * 0.8 + o) * 0.05, a + Math.sin(t * 0.1 + o) * 0.3, Math.sin(t * 1.1 + o) * 0.07); }); }
    for (let i = 0; i < 2; i++) { const [x, z] = this.spot(13, 18), o = i * 3; this.one('duck', x, y, z, 3.2, r() * TAU, (m, t) => { m.position.y = y + 0.3 + Math.sin(t * 0.8 + o) * 0.45; m.rotation.z = Math.sin(t * 0.9 + o) * 0.08; m.rotation.y = o + t * 0.07; }); }
    const [lx, lz] = this.spot(26, 34); this.one('lighthouse', lx, y + 0.4, lz, 1.7); this.birds(7, 4, '#f4f6fa');
  }
  woods() {
    const y = this.low - 10, r = this.r, H = [];
    this.floor(waterMaterial(this.look, { deep: '#1d4f63', shallow: '#4d8f86', wave: 0.45 }), y - 0.3);
    for (let i = 0; i < 26; i++) { const [x, z] = this.spot(13, 26 + i * 3.4), s = 10 + r() * 12; H.push([x, z, s]); const m = new THREE.Mesh(this.K(PROPS.hill(r)), this.vm); m.position.set(x, y - 0.8, z); m.scale.set(s, s * 0.42, s); this.group.add(m); }
    const on = (d) => { const v = H[(r() * H.length) | 0], a = r() * TAU, q = Math.sqrt(r()) * d; const p = [v[0] + Math.cos(a) * q * v[2], y - 0.9 + v[2] * 0.42 * 0.5 * Math.sqrt(1 - q * q), v[1] + Math.sin(a) * q * v[2]]; return this.far([p[0], p[2]], 6.5) ? p : null; };
    this.scatter('spruce', 260, 4, () => { const p = on(0.86); if (!p) return null; const s = 0.7 + r() * 0.6; return M(p[0], p[1] - 0.4, p[2], 0, r() * TAU, 0, s); });
    this.scatter('birch', 80, 3, () => { const p = on(0.8); return p && M(p[0], p[1] - 0.3, p[2], 0, r() * TAU, 0, 0.8 + r() * 0.4); });
    this.scatter('mushroom', 90, 3, () => { const p = on(0.85); return p && M(p[0], p[1] - 0.05, p[2], 0, r() * TAU, 0, 0.8 + r()); });
    for (let i = 0; i < 5; i++) { const h = H[2 + i * 3]; this.one('cottage', h[0], y - 0.9 + h[2] * 0.2, h[1], 1.35, r() * TAU); }
    const h = H[1]; this.one('dala', h[0], y - 0.9 + h[2] * 0.2, h[1], 2.2, r() * TAU);
    this.mountains(y, ['#7f9bb5', '#93adc4', '#6f8ca8'], 14); this.birds(4, 6, '#3a3f4c'); this.motes('#ffe9a0', 160, 0.16);
  }
  jungle() {
    const y = this.low - 11, r = this.r, H = [];
    this.floor(waterMaterial(this.look, { deep: '#1c6a5c', shallow: '#5cc29a', wave: 0.6 }), y - 0.4);
    for (let i = 0; i < 26; i++) { const [x, z] = this.spot(12, 24 + i * 3), s = 9 + r() * 12; H.push([x, z, s]); const m = new THREE.Mesh(this.K(PROPS.hill(r, ['#3f7d35', '#4f8f3b', '#36702f'])), this.vm); m.position.set(x, y - 0.8, z); m.scale.set(s, s * 0.45, s); this.group.add(m); }
    const on = (d, c = 6) => { const v = H[(r() * H.length) | 0], a = r() * TAU, q = Math.sqrt(r()) * d; const p = [v[0] + Math.cos(a) * q * v[2], y - 0.9 + v[2] * 0.45 * 0.5 * Math.sqrt(1 - q * q), v[1] + Math.sin(a) * q * v[2]]; return this.far([p[0], p[2]], c) ? p : null; };
    this.scatter('broad', 90, 4, () => { const p = on(0.85, 8.5); return p && M(p[0], p[1] - 0.4, p[2], 0, r() * TAU, 0, 0.85 + r() * 0.5); });
    this.scatter('palm', 60, 3, () => { const p = on(0.9, 7); return p && M(p[0], p[1] - 0.3, p[2], 0, r() * TAU, 0, 0.9 + r() * 0.5); });
    this.scatter('fern', 170, 4, () => { const p = on(0.9, 5); return p && M(p[0], p[1] - 0.1, p[2], 0, r() * TAU, 0, 1 + r()); });
    this.one('temple', H[3][0], y + H[3][2] * 0.12, H[3][1], 1.5, r() * TAU); for (let i = 0; i < 6; i++) { const p = on(0.7, 7); if (p) this.one('tiki', p[0], p[1] - 0.2, p[2], 1.3, Math.atan2(this.c[0] - p[0], this.c[1] - p[2])); }
    this.mountains(y, ['#6f9f86', '#83b096', '#5e9078'], 11, true); this.birds(6, 3, '#ff4f3a'); this.motes('#e8ffb0', 180, 0.14);
  }
  mountains(y, cols, n, falls) {
    const r = this.r, D = this.rad + 135;
    for (let i = 0; i < n; i++) {
      const g = new THREE.ConeGeometry(1, 1, 28, 9, true), p = g.attributes.position, c = new Float32Array(p.count * 3), base = C(cols[i % cols.length]), snow = C(falls ? '#8fbf8a' : '#f4f8ff'), s = r() * 90;
      for (let k = 0; k < p.count; k++) { const x = p.getX(k), z = p.getZ(k), h = p.getY(k) + 0.5, a = Math.atan2(z, x), q = 1 + 0.22 * Math.sin(a * 3 + s) + 0.12 * Math.sin(a * 7 + s * 2 + h * 6); p.setXYZ(k, x * q, h * (1 + 0.1 * Math.sin(a * 5 + s)), z * q); const t = Math.min(1, Math.max(0, (h - 0.58 + 0.1 * Math.sin(a * 9 + s)) * 9)), w = base.clone().lerp(snow, t); c.set([w.r, w.g, w.b], k * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); const a = (i / n) * TAU + r() * 0.2, m = new THREE.Mesh(this.K(g), this.vm), S = 38 + r() * 30; m.position.set(this.c[0] + Math.cos(a) * D, y - 3, this.c[1] + Math.sin(a) * D); m.scale.set(S, 26 + r() * 34, S); this.group.add(m);
      if (falls && i % 4 === 0) { const f = new THREE.Mesh(this.K(new THREE.PlaneGeometry(7, 30, 1, 1)), this.K(new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: { uT: clock }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `${NOISE} varying vec2 v; uniform float uT; void main(){ float n=fbm(vec2(v.x*9.,v.y*5.+uT*1.6)); float e=smoothstep(0.,.2,v.x)*smoothstep(1.,.8,v.x); gl_FragColor=vec4(mix(vec3(.65,.85,.9),vec3(1.),n),e*(.55+n*.6)); }` }))); f.position.set(this.c[0] + Math.cos(a) * (D - S * 0.95), y + 13, this.c[1] + Math.sin(a) * (D - S * 0.95)); f.lookAt(this.c[0], y + 13, this.c[1]); this.group.add(f); }
    }
  }
  motes(color, n, size) {
    const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3); for (let i = 0; i < n; i++) p.set([this.c[0] + (this.r() - 0.5) * (this.rad * 2 + 40), this.low - 6 + this.r() * 16, this.c[1] + (this.r() - 0.5) * (this.rad * 2 + 40)], i * 3); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(this.K(g), this.K(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: clock, uC: { value: C(color) }, uS: { value: size } }, vertexShader: 'uniform float uT,uS; varying float a; void main(){ vec3 p=position; p.x+=sin(uT*.4+position.z)*1.5; p.y+=sin(uT*.6+position.x)*.9; a=.5+.5*sin(uT*2.+position.x*5.); vec4 m=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*m; gl_PointSize=uS*900./-m.z; }', fragmentShader: 'uniform vec3 uC; varying float a; void main(){ float d=length(gl_PointCoord*2.-1.); gl_FragColor=vec4(uC,pow(max(0.,1.-d),2.)*a); }' }))); m.frustumCulled = false; this.group.add(m);
  }

  sky() {
    const r = this.r, y = this.low - 24; this.floor(cloudSea(this.look), y, 900, 150);
    const pm = this.K(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#c9d4ff', emissiveIntensity: 0.28 }));
    for (let i = 0; i < 12; i++) { const [x, z] = this.spot(13, 45), s = 3 + r() * 6, h = this.low - 8 + r() * 12, o = r() * 9; this.one('island', x, h, z, s, r() * TAU, (m, t) => { m.position.y = h + Math.sin(t * 0.4 + o) * 0.7; }); }
    for (let i = 0; i < 11; i++) { const [x, z] = this.spot(12, 55), h = this.low - 5 + r() * 18, o = r() * 9; this.one('balloon', x, h, z, 1 + r() * 0.7, 0, (m, t) => { m.position.y = h + Math.sin(t * 0.3 + o) * 1.6; m.position.x = x + Math.sin(t * 0.1 + o) * 3; m.rotation.y = t * 0.1 + o; }); }
    this.scatter('puff', 46, 4, () => { const [x, z] = this.spot(9, 70), s = 1.4 + r() * 2.6; return M(x, this.low - 10 + r() * 16, z, 0, r() * TAU, 0, s, s * 0.7, s); }, pm);
    this.one('sausage', 0, 12, 0, 1.6, 0, (m, t) => { const a = t * 0.05; m.position.set(this.c[0] + Math.cos(a) * (this.rad + 34), 11 + Math.sin(t * 0.3), this.c[1] + Math.sin(a) * (this.rad + 34)); m.rotation.y = -a; });
    const rb = new THREE.Mesh(this.K(new THREE.TorusGeometry(80, 5, 6, 90, Math.PI)), this.K(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying float v; void main(){ v=length(position.xy); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `${NOISE} varying float v; void main(){ float t=(v-75.)/10.; gl_FragColor=vec4(hsv(.8-t*.8,.65,1.),.2*smoothstep(0.,.2,t)*smoothstep(1.,.8,t)); }` }))); rb.position.set(this.c[0] + 20, y, this.c[1] - this.rad - 95); this.group.add(rb); this.birds(5, 5, '#ffffff');
  }
  space() {
    const r = this.r, planet = (x, y, z, s, a, b, bands, atm, bun) => {
      const m = new THREE.Mesh(this.K(new THREE.SphereGeometry(1, 64, 48)), this.K(new THREE.ShaderMaterial({ uniforms: { uT: clock, uA: { value: C(a) }, uB: { value: C(b) }, uE: { value: C(atm) }, uL: { value: new V3(...this.look.sunDir).normalize() } }, vertexShader: 'varying vec3 vN,vO,vW; void main(){ vO=position; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
        fragmentShader: `${NOISE} varying vec3 vN,vO,vW; uniform vec3 uA,uB,uE,uL; uniform float uT; void main(){ vec3 N=normalize(vN),V=normalize(cameraPosition-vW); float n=fbm3(vO*3.); ${bun ? 'float a=atan(vO.z,vO.x),q=acos(vO.y); float s=abs(fract(q*1.9-a/6.2832+n*.12)-.5)*2.; vec3 c=mix(uB,uA,smoothstep(.12,.4,s))*(.75+.5*n); float sg=step(.93,h31(floor(vO*26.))); c=mix(c,vec3(1.),sg*.9);' : bands ? 'float s=fbm(vec2(vO.y*9.+n*1.6,n*2.+uT*.02)); vec3 c=mix(uA,uB,smoothstep(.3,.7,s)); c=mix(c,vec3(1.),smoothstep(.72,.8,s)*.4);' : 'float h=fbm3(vO*2.4+5.); vec3 c=mix(uA,uB,smoothstep(.48,.54,h)); c*=.8+.5*n; c=mix(c,vec3(1.),smoothstep(.75,.9,abs(vO.y)+n*.2)); float cl=smoothstep(.55,.7,fbm3(vO*3.+vec3(uT*.02,0.,9.))); c=mix(c,vec3(1.),cl*.7);'}
          float l=max(0.,dot(N,uL)); float f=pow(1.-max(0.,dot(N,V)),3.); gl_FragColor=vec4(c*(l*1.25+.04)+uE*f*(.2+l)*1.3,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }))); m.position.set(x, y, z); m.scale.setScalar(s); this.group.add(m); this.anim.push((t) => { m.rotation.y = t * 0.02; }); return m; };
    const D = this.rad, [cx, cz] = this.c;
    planet(cx - D - 55, 14, cz - D - 80, 34, '#2566c8', '#4fae58', false, '#6fc0ff'); planet(cx + D + 75, -12, cz - 50, 26, '#e8b06a', '#a0522d', true, '#ffc98a'); planet(cx + 30, 38, cz - D - 120, 17, '#d98b3a', '#4a200c', false, '#ffb35a', true); planet(cx - D - 40, -30, cz + 60, 13, '#b7b3c6', '#7d7a90', false, '#8888aa');
    const ring = new THREE.Mesh(this.K(new THREE.RingGeometry(33, 52, 120, 1)), this.K(new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, vertexShader: 'varying float v; void main(){ v=length(position.xy); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `${NOISE} varying float v; void main(){ float n=n2(vec2(v*2.4,1.))*.6+n2(vec2(v*9.,3.))*.4; gl_FragColor=vec4(mix(vec3(.75,.5,.32),vec3(1.,.88,.68),n),smoothstep(.25,.6,n)*.72); }` }))); ring.position.set(cx + D + 75, -12, cz - 50); ring.rotation.set(-1.25, 0.35, 0); this.group.add(ring);
    this.scatter('rock', 190, 5, () => { const [x, z] = this.spot(10, 75), s = 0.3 + r() ** 3 * 5; return M(x, this.low - 18 + r() * 36, z, r() * 6, r() * 6, r() * 6, s); });
    for (let i = 0; i < 4; i++) { const [x, z] = this.spot(13, 28), h = -4 + r() * 12, o = r() * 6; this.one('satellite', x, h, z, 1.1, o, (m, t) => { m.rotation.set(t * 0.1 + o, t * 0.15, 0.3); }); }
    for (let i = 0; i < 3; i++) { const [x, z] = this.spot(10, 16), h = 1 + r() * 7, o = r() * 6; this.one('cow', x, h, z, 1.15, o, (m, t) => { m.rotation.set(t * 0.22 + o, t * 0.13 + o, t * 0.09); m.position.y = h + Math.sin(t * 0.35 + o) * 1.2; }); }
    this.motes('#a8d8ff', 120, 0.1);
  }
  abstract() {
    const r = this.r, gm = this.K(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.25, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6 }));
    for (let i = 0; i < 46 * [0.4, 0.7, 1, 1.2][this.q]; i++) { const [x, z] = this.spot(9, 60), h = this.low - 16 + r() * 34, o = r() * 9, s = 0.8 + r() ** 2 * 5, m = new THREE.Mesh(this.K(PROPS.knot(r)), gm); m.position.set(x, h, z); m.scale.setScalar(s); this.group.add(m); this.anim.push((t) => { m.rotation.set(t * 0.2 + o, t * 0.27 + o, 0); m.position.y = h + Math.sin(t * 0.5 + o) * 1.8; m.scale.setScalar(s * (1 + beat.value * 0.09)); }); }
    const f = this.floor(new THREE.ShaderMaterial({ uniforms: { uT: clock, uBt: beat, uF: { value: C(this.look.fog) } }, vertexShader: 'varying vec3 vP; uniform float uT; void main(){ vec4 w=modelMatrix*vec4(position,1.); w.y+=sin(w.x*.09+uT*.8)*2.2+cos(w.z*.11-uT*.6)*2.2; vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: `${NOISE} varying vec3 vP; uniform float uT,uBt; uniform vec3 uF; void main(){ vec2 g=vP.xz/6.; vec2 f=abs(fract(g)-.5); float l=smoothstep(.45,.5,max(f.x,f.y)); float k=mod(floor(g.x)+floor(g.y),2.); vec3 n=hsv(fract(length(vP.xz)*.006-uT*.05),.8,1.); vec3 c=mix(vec3(.05,.015,.12),n*.42,k*.5)+n*l*(.7+uBt); float D=length(cameraPosition-vP); gl_FragColor=vec4(mix(c,uF*.7,1.-exp(-D*.0085)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }), this.low - 19, 700, 130);
    for (let i = 0; i < 5; i++) { const [x, z] = this.spot(11, 20), m = new THREE.Mesh(bunGeometry(), this.vm); m.position.set(x, 2 + r() * 6, z); m.scale.setScalar(9); this.group.add(m); const o = r() * 6; this.anim.push((t) => m.rotation.set(1 + t * 0.12, t * 0.3 + o, 0)); }
  }
  update(t, cam) { this.dome.position.copy(cam.position); for (const f of this.anim) f(t); }
  dispose() { this.group.removeFromParent(); for (const d of this.dis) d.dispose(); }
}
