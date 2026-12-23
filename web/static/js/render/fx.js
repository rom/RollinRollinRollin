// Particle effects: one pooled point cloud with a handful of sprite shapes.
import * as THREE from '../../vendor/three.bundle.min.js';
const N = 1800;
export class Fx {
  constructor() {
    this.p = new Float32Array(N * 3); this.c = new Float32Array(N * 4); this.k = new Float32Array(N * 3); // size, shape, spin
    this.v = new Float32Array(N * 3); this.life = new Float32Array(N); this.max = new Float32Array(N); this.g = new Float32Array(N); this.d = new Float32Array(N); this.s0 = new Float32Array(N); this.i = 0;
    const g = (this.geo = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aC', new THREE.BufferAttribute(this.c, 4)); g.setAttribute('aK', new THREE.BufferAttribute(this.k, 3));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uH: { value: 800 } },
      vertexShader: 'attribute vec4 aC; attribute vec3 aK; varying vec4 vC; varying vec2 vK; uniform float uH; void main(){ vC=aC; vK=aK.yz; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=aK.x*uH*projectionMatrix[1][1]*.5/max(.1,-m.z); if(aC.a<=0.) gl_Position=vec4(9.,9.,9.,1.); }',
      fragmentShader: `varying vec4 vC; varying vec2 vK; void main(){ vec2 p=gl_PointCoord*2.-1.; float c=cos(vK.y),s=sin(vK.y); p=mat2(c,-s,s,c)*p; float a; vec3 k=vC.rgb;
        if(vK.x<.5) a=pow(max(0.,1.-length(p)),1.6); // soft
        else if(vK.x<1.5){ float r=length(p),t=atan(p.y,p.x); a=smoothstep(.04,-.04,r-.42-.3*cos(t*5.)); k+=.25; } // star
        else if(vK.x<2.5){ vec2 q=abs(p); q.y/=max(.15,abs(cos(vK.y*2.3))); a=step(max(q.x*1.7,q.y),.8); k*=.8+.3*cos(vK.y*3.); } // confetti
        else if(vK.x<3.5){ float r=length(p); a=(smoothstep(1.,.92,r)-smoothstep(.86,.7,r)*.85); } // bubble/ring
        else { vec2 q=abs(p); a=max(0.,1.-(q.x*q.y*26.+length(p))); k+=a*.6; } // sparkle
        if(a*vC.a<.01) discard; gl_FragColor=vec4(k,a*vC.a); #include <colorspace_fragment>
      }`.replace(' #include', '\n#include'),
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 80;
    this.tc = new THREE.Color();
  }
  add(x, y, z, vx, vy, vz, { size = 0.2, shape = 0, color = '#fff', life = 0.8, g = 0, drag = 0, alpha = 1 } = {}) {
    const i = (this.i = (this.i + 1) % N); this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.tc.set(color); this.c.set([this.tc.r, this.tc.g, this.tc.b, alpha], i * 4);
    this.k.set([size, shape, Math.random() * 6], i * 3); this.s0[i] = size; this.life[i] = this.max[i] = life * (0.7 + Math.random() * 0.6); this.g[i] = g; this.d[i] = drag;
  }
  burst(p, n, sp, o, up = 0) { const cs = Array.isArray(o.color) ? o.color : [o.color]; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, z = Math.random() * 2 - 1, r = Math.sqrt(1 - z * z), s = sp * (0.4 + Math.random() * 0.8); this.add(p[0], p[1], p[2], Math.cos(a) * r * s, z * s + up, Math.sin(a) * r * s, { ...o, color: cs[i % cs.length] }); } }
  bun(p) { this.burst(p, 12, 2.6, { size: 0.26, shape: 4, color: ['#ffe9a0', '#ffc04a', '#ffffff'], life: 0.5, drag: 3 }); this.burst(p, 8, 2, { size: 0.09, shape: 0, color: ['#c98238', '#7a4418'], life: 0.7, g: 9 }, 1.5); }
  hit(p, power) { this.burst(p, Math.min(26, 5 + power * 2 | 0), 1.2 + power * 0.35, { size: 0.16 + power * 0.01, shape: 4, color: ['#fff6c0', '#ffd23c', '#ff8a3c'], life: 0.32, drag: 3 }); }
  confetti(p, n = 170, sp = 8) { this.burst(p, n, sp, { size: 0.24, shape: 2, color: ['#ff3b5c', '#ffd23c', '#2fd07a', '#3aa0ff', '#b86bff', '#ffffff'], life: 2.8, g: 5, drag: 1.5 }, 6); }
  puff(p, color = '#fff', n = 14, sp = 1.6, size = 0.55) { this.burst(p, n, sp, { size, shape: 0, color, life: 0.8, drag: 2, alpha: 0.55 }, 0.6); }
  stars(p, n = 14) { this.burst(p, n, 4, { size: 0.32, shape: 1, color: ['#ffe14a', '#ff9ad0', '#8fe6ff'], life: 0.9, drag: 2 }, 1.5); }
  update(dt, h) {
    this.mat.uniforms.uH.value = h;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) continue; this.life[i] -= dt; const j = i * 3; if (this.life[i] <= 0) { this.c[i * 4 + 3] = 0; continue; }
      const f = Math.exp(-this.d[i] * dt); this.v[j] *= f; this.v[j + 1] = this.v[j + 1] * f - this.g[i] * dt; this.v[j + 2] *= f;
      this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt;
      const q = this.life[i] / this.max[i]; this.c[i * 4 + 3] = Math.min(1, q * 2.2) * (this.k[j + 1] < 0.5 ? 0.6 : 1); this.k[j + 2] += dt * (2 + (i % 5)); this.k[j] = this.s0[i] * (this.k[j + 1] < 0.5 ? 1 + (1 - q) * 1.4 : 1);
    }
    for (const a of ['position', 'aC', 'aK']) this.geo.attributes[a].needsUpdate = true;
  }
  clear() { this.life.fill(0); for (let i = 0; i < N; i++) this.c[i * 4 + 3] = 0; }
}
