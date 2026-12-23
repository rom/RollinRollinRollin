// The glass ball: two-coloured shell with a band, drawn back faces first.
import * as THREE from '../../vendor/three.bundle.min.js';
import { NOISE } from './glsl.js';

export const PATTERNS = ['classic', 'swirl', 'stars', 'waffle', 'stripes', 'bubbles'];
const geo = new THREE.SphereGeometry(0.5, 64, 40);
function shellMaterial(o, side) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, side, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.15 });
  m.customProgramCacheKey = () => 'ball' + side;
  m.onBeforeCompile = (s) => {
    s.uniforms.uA = o.uA; s.uniforms.uB = o.uB; s.uniforms.uP = o.uP; s.uniforms.uO = o.uO;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vOp; uniform vec3 uA,uB; uniform float uP,uO;\n${NOISE}`)
      .replace('#include <color_fragment>', `vec3 p=normalize(vOp); float lat=asin(clamp(p.y,-1.,1.)),lon=atan(p.z,p.x); float a; vec3 c;
        float low=smoothstep(.01,-.01,p.y); c=mix(uB,uA,low); a=mix(.03,.26,low);
        float k=0.;
        if(uP<.5) k=0.;
        else if(uP<1.5) k=smoothstep(.46,.5,abs(fract(lon/6.2832*3.+lat*.8)-.5)*1.)+smoothstep(.2,.24,abs(fract(lon/6.2832*3.+lat*.8)-.5))*.5;
        else if(uP<2.5){ vec2 q=vec2(lon/6.2832*8.,lat*2.6); q.x+=.5*mod(floor(q.y),2.); vec2 f=fract(q)-.5; f.x*=cos(lat); float an=atan(f.y,f.x); k=smoothstep(.02,-.02,length(f)-.2-.1*cos(an*5.)); }
        else if(uP<3.5){ vec2 f=abs(fract(vec2(lon/6.2832*14.,lat*4.4))-.5); k=smoothstep(.4,.46,max(f.x,f.y)); }
        else if(uP<4.5) k=smoothstep(.22,.27,abs(fract(lon/6.2832*8.)-.5));
        else { vec3 g=p*3.2; vec3 f=fract(g)-.5; k=smoothstep(.34,.3,length(f))-smoothstep(.27,.23,length(f))*.7; }
        c=mix(c,mix(uB,uA,1.-low)*1.05,k*.8); a=max(a,k*.42);
        float band=smoothstep(.062,.05,abs(p.y)); float line=smoothstep(.075,.066,abs(p.y))-band; c=mix(c,uB,band*.8); a=mix(a,.62,band); c=mix(c,vec3(1.),line); a=max(a,line*.85);
        float cap=smoothstep(.965,.975,abs(p.y)); c=mix(c,vec3(1.),cap); a=max(a,cap*.8);
        vec3 V=normalize(vViewPosition); float fr=pow(1.-abs(dot(normalize(vNormal),V)),2.6); a=clamp((a+fr*.6)*uO,0.,1.);
        diffuseColor=vec4(c,a);`)
      .replace('#include <opaque_fragment>', 'float spec=max(max(reflectedLight.directSpecular.r,reflectedLight.indirectSpecular.r),0.); diffuseColor.a=clamp(diffuseColor.a+min(spec,1.)*.7,0.,1.);\n#include <opaque_fragment>');
  };
  return m;
}
export class GlassBall {
  constructor({ a = '#ff3b5c', b = '#ffd23c', pattern = 0, r = 0.5 } = {}) {
    this.u = { uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uP: { value: pattern }, uO: { value: 1 } };
    this.group = new THREE.Group();
    this.back = new THREE.Mesh(geo, shellMaterial(this.u, THREE.BackSide)); this.front = new THREE.Mesh(geo, shellMaterial(this.u, THREE.FrontSide));
    this.back.renderOrder = 40; this.front.renderOrder = 60; this.front.castShadow = true; this.group.add(this.back, this.front); this.group.scale.setScalar(r / 0.5);
  }
  style(a, b, pattern) { this.u.uA.value.set(a); this.u.uB.value.set(b); this.u.uP.value = pattern; }
  opacity(v) { this.u.uO.value = v; this.front.castShadow = v > 0.3; }
  dispose() { this.group.removeFromParent(); this.back.material.dispose(); this.front.material.dispose(); }
}
