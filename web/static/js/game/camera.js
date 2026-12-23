// The chase camera and its variants.
import * as THREE from '../../vendor/three.bundle.min.js';
import { settings } from './settings.js';
export const CAMS = ['chase', 'close', 'far', 'top', 'first'];
const V = { chase: [4.6, 2.35, 2.2], close: [3.1, 1.45, 1.6], far: [7.2, 4.1, 2.6], top: [4.2, 9.5, 1.6], first: [0.05, 0.22, 6] };
export class ChaseCam {
  constructor(cam) { this.cam = cam; this.yaw = 0; this.pos = new THREE.Vector3(); this.at = new THREE.Vector3(); this.shake = 0; this.pitch = 0; this.roll = 0; this.y = null; }
  snap(yaw) { this.yaw = yaw; this.y = null; }
  update(b, dt, { tilt = [0, 0], zoom = 1 } = {}) {
    const s = Math.hypot(b.v[0], b.v[2]), m = V[settings.camera] || V.chase, first = settings.camera === 'first';
    if (s > 0.6) { let d = Math.atan2(b.v[0], -b.v[2]) - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const back = Math.abs(d) > 2.4 ? 0.25 : 1; this.yaw += d * Math.min(1, dt * settings.cameraFollow * back * Math.min(1, s / 3.5) * 2.1); }
    const f = [Math.sin(this.yaw), -Math.cos(this.yaw)], portrait = Math.max(1, 1.25 / Math.max(0.5, this.cam.aspect)), z = zoom * (first ? 1 : Math.min(1.75, portrait));
    if (this.y === null || !b.ground) this.y = this.y === null ? b.p[1] : this.y + (b.p[1] - this.y) * Math.min(1, dt * 9); else this.y += (b.p[1] - this.y) * Math.min(1, dt * 14);
    const fwdTilt = tilt[0] * f[0] + tilt[1] * f[1], side = tilt[0] * -f[1] + tilt[1] * f[0], k = settings.motion ? 1 : 0; this.pitch += (fwdTilt * 0.55 * k - this.pitch) * Math.min(1, dt * 6); this.roll += (side * 0.05 * k - this.roll) * Math.min(1, dt * 6);
    const spd = Math.min(1, s / 16), D = m[0] * z * (1 + spd * 0.12 * k), H = m[1] * z + this.pitch * 0.5;
    this.cam.position.set(b.p[0] - f[0] * D, this.y + H, b.p[2] - f[1] * D); this.at.set(b.p[0] + f[0] * m[2], this.y + (first ? 0.12 : 0.55), b.p[2] + f[1] * m[2]);
    if (this.shake > 0.002 && k) { this.shake *= Math.exp(-dt * 7); for (const a of ['x', 'y']) this.cam.position[a] += (Math.random() - 0.5) * this.shake; }
    this.cam.up.set(Math.sin(this.roll) * -f[1], Math.cos(this.roll), Math.sin(this.roll) * f[0]); this.cam.lookAt(this.at);
    const fov = (first ? 82 : settings.fov) + spd * 13 * k; if (Math.abs(this.cam.fov - fov) > 0.05) { this.cam.fov += (fov - this.cam.fov) * Math.min(1, dt * 4); this.cam.updateProjectionMatrix(); }
  }
  // turn the player's stick (x right, y back) into world space
  world(mx, my) { const f = [Math.sin(this.yaw), -Math.cos(this.yaw)]; return [mx * -f[1] - my * f[0], mx * f[0] - my * f[1]]; }
}
