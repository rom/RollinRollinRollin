// Renderer set-up: quality levels, lights, post-processing and the 3D
// (stereo) modes.
import * as THREE from '../../vendor/three.bundle.min.js';
import { LOOKS } from './themes.js';
import { Surroundings, night } from './worlds.js';
import { clock, beat } from './stage.js';

export const QUALITY = {
  low: { i: 0, px: 1, shadow: 0, msaa: 0, bloom: false, shells: 0, lo: true },
  medium: { i: 1, px: 1.25, shadow: 1024, msaa: 2, bloom: true, shells: 7, lo: true },
  high: { i: 2, px: 2, shadow: 2048, msaa: 4, bloom: true, shells: 14, lo: false },
  ultra: { i: 3, px: 3, shadow: 4096, msaa: 8, bloom: true, shells: 24, lo: false },
};
// Pick a starting level; the frame-rate watch lowers it if needed.
export function autoQuality() {
  const touch = matchMedia('(pointer: coarse)').matches, cores = navigator.hardwareConcurrency || 4;
  try {
    const g = document.createElement('canvas').getContext('webgl2'), e = g && g.getExtension('WEBGL_debug_renderer_info'), n = e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : '';
    g && g.getExtension('WEBGL_lose_context')?.loseContext();
    if (/swiftshader|llvmpipe|software|basic render/i.test(n)) return 'low';
  } catch { /* keep guessing */ }
  return touch ? (cores >= 8 ? 'medium' : 'low') : cores >= 6 ? 'high' : 'medium';
}
export class Engine {
  constructor(canvas, opts) {
    this.o = { quality: 'high', scale: 1, stereo: 'off', bloom: true, eye: 0.07, ...opts };
    this.q = QUALITY[this.o.quality];
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = this.q.shadow > 0; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = true;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(55, 1, 0.08, 900); this.scene.add(this.cam);
    this.sun = new THREE.DirectionalLight('#fff', 3); this.sun.castShadow = this.q.shadow > 0; const s = this.sun.shadow; s.mapSize.setScalar(this.q.shadow || 512); const c = s.camera; c.left = c.bottom = -17; c.right = c.top = 17; c.near = 1; c.far = 90; s.bias = -0.0004; s.normalBias = 0.035; s.radius = 3;
    this.fill = new THREE.HemisphereLight('#fff', '#888', 0.5); this.scene.add(this.sun, this.sun.target, this.fill);
    this.focus = new THREE.Vector3(); this.pm = new THREE.PMREMGenerator(r);
    this.stereo = new THREE.StereoCamera();
    this.build(); this.resize();
  }
  build() {
    if (this.composer) { this.composer.dispose(); this.bloom?.dispose(); }
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q.msaa });
    this.composer = new THREE.EffectComposer(this.r, rt); this.pass = new THREE.RenderPass(this.scene, this.cam); this.composer.addPass(this.pass);
    this.bloom = null; if (this.q.bloom && this.o.bloom) { this.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.5, 1.35); this.composer.addPass(this.bloom); }
    this.out = new THREE.OutputPass(); this.composer.addPass(this.out);
    this.grade = new THREE.ShaderPass({ uniforms: { tDiffuse: { value: null }, uV: { value: 0.16 }, uSat: { value: 1.12 }, uFade: { value: 0 }, uIris: { value: 2 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 v; uniform sampler2D tDiffuse; uniform float uV,uSat,uFade; void main(){ vec3 c=texture2D(tDiffuse,v).rgb; float l=dot(c,vec3(.299,.587,.114)); c=mix(vec3(l),c,uSat); vec2 p=v-.5; c*=1.-uV*smoothstep(.25,.85,length(p)*1.15); gl_FragColor=vec4(c*(1.-uFade),1.); }' }); this.composer.addPass(this.grade);
    // anaglyph: red from the left eye, cyan from the right eye
    if (!this.ana) { this.eyes = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })); this.anaMat = new THREE.ShaderMaterial({ uniforms: { L: { value: this.eyes[0].texture }, R: { value: this.eyes[1].texture } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `varying vec2 v; uniform sampler2D L,R; void main(){ vec3 l=texture2D(L,v).rgb,r=texture2D(R,v).rgb; gl_FragColor=vec4(dot(l,vec3(.456,.5,.176))*1.05,dot(r,vec3(.0,.78,.12))+.1*r.r,dot(r,vec3(.0,.1,.95)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }); this.ana = new THREE.Scene(); const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.anaMat); m.frustumCulled = false; this.ana.add(m); this.anaCam = new THREE.Camera(); }
  }
  set(o) {
    const q = this.o.quality, b = this.o.bloom; Object.assign(this.o, o);
    if (this.o.quality !== q || this.o.bloom !== b) { this.q = QUALITY[this.o.quality]; this.r.shadowMap.enabled = this.q.shadow > 0; this.sun.castShadow = this.q.shadow > 0; this.sun.shadow.mapSize.setScalar(this.q.shadow || 512); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; this.build(); this.scene.traverse((m) => { if (m.material) for (const x of [].concat(m.material)) x.needsUpdate = true; }); }
    this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight, px = Math.min(devicePixelRatio || 1, this.q.px) * this.o.scale;
    // keep the pixel count sane on 4K screens unless the player asks for ultra
    const cap = [1.0e6, 2.2e6, 5.2e6, 9.0e6][this.q.i] * this.o.scale ** 2, p = Math.min(px, Math.sqrt(cap / (w * h)));
    this.r.setPixelRatio(p); this.r.setSize(w, h, false); this.composer.setPixelRatio(p); this.composer.setSize(w, h); for (const e of this.eyes) e.setSize(Math.round(w * p), Math.round(h * p));
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.h = h * p;
  }
  setWorld(world, level, seed) {
    if (this.env) this.env.dispose();
    const L = (this.look = LOOKS[world]), s = this.scene; this.world = world;
    this.env = new Surroundings(world, { level, quality: this.q.i, seed }); s.add(this.env.group);
    const tmp = new THREE.Scene(), d = this.env.dome.clone(); d.position.set(0, 0, 0); tmp.add(d); const old = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping;
    if (this.envMap) this.envMap.dispose(); this.envMap = this.pm.fromScene(tmp, 0.02, 1, 900); this.r.toneMapping = old;
    s.environment = this.envMap.texture; s.environmentIntensity = L.amb; s.fog = new THREE.FogExp2(L.fog, L.fogD);
    this.sun.color.set(L.sun); this.sun.intensity = L.sunI; this.fill.color.set(L.sky[1]); this.fill.groundColor.set(L.under); this.fill.intensity = L.dark ? 1.0 : 0.3; this.r.toneMappingExposure = L.exposure;
    this.sunDir = new THREE.Vector3(...L.sunDir).normalize();
  }
  // "lights out": only a lamp around the ball remains
  dark(on) { const L = this.look; if (!L) return; night.value = on ? 0.09 : 1; this.scene.fog?.color.set(L.fog).multiplyScalar(on ? 0.02 : 1); const k = on ? 0.05 : 1; this.sun.intensity = L.sunI * k; this.fill.intensity = (L.dark ? 1 : 0.3) * (on ? 0.12 : 1); this.scene.environmentIntensity = L.amb * (on ? 0.06 : 1); }
  time(t, b) { clock.value = t; beat.value = b; }
  render(dt) {
    if (this.env) this.env.update(clock.value, this.cam);
    if (this.sunDir) { // snap to shadow texels so edges do not shimmer
      const g = 34 / (this.q.shadow || 512), f = this.focus; this.sun.target.position.set(Math.round(f.x / g) * g, Math.round(f.y / g) * g, Math.round(f.z / g) * g); this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 45);
    }
    const m = this.o.stereo;
    if (m === 'off') { this.composer.render(dt); return; }
    const s = this.stereo, r = this.r; s.eyeSep = this.o.eye; this.cam.updateMatrixWorld(); s.aspect = m === 'sbs' ? 0.5 : 1; this.cam.focus = 5; s.update(this.cam);
    if (m === 'sbs') { const w = innerWidth, h = innerHeight; r.setRenderTarget(null); r.setScissorTest(true); for (const [c, x] of [[s.cameraL, 0], [s.cameraR, w / 2]]) { r.setScissor(x, 0, w / 2, h); r.setViewport(x, 0, w / 2, h); r.render(this.scene, c); } r.setScissorTest(false); r.setViewport(0, 0, w, h); return; }
    r.setRenderTarget(this.eyes[0]); r.render(this.scene, s.cameraL); r.setRenderTarget(this.eyes[1]); r.render(this.scene, s.cameraR); r.setRenderTarget(null); r.render(this.ana, this.anaCam);
  }
}
export { THREE };
