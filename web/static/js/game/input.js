// Keyboard, gamepad, touch stick and device tilt, all merged into one stick
// vector and a set of named button presses.
import { settings } from './settings.js';
export class Input {
  constructor(el) {
    this.el = el; this.down = new Set(); this.pressed = new Set(); this.stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }; this.tilt = null; this.pad = [{ x: 0, y: 0, b: [] }, { x: 0, y: 0, b: [] }];
    this.last = 'keys'; this.any = 0; this.capture = null; this.onAction = null; this.active = false; this.touchJump = false; this.idle = performance.now();
    addEventListener('keydown', (e) => {
      this.idle = performance.now();
      if (this.capture) { e.preventDefault(); e.stopImmediatePropagation(); const f = this.capture; this.capture = null; f(e.code); return; }
      if (e.target.matches?.('input,select,textarea')) return;
      this.last = 'keys'; const a = this.action(e.code);
      if (this.active && (a || ['Space', 'Tab', 'Backspace'].includes(e.code))) e.preventDefault();
      if (!e.repeat) { this.down.add(e.code); this.any++; if (a) { this.pressed.add(a); this.onAction?.(a, 'keys'); } }
    }, true);
    addEventListener('keyup', (e) => this.down.delete(e.code)); addEventListener('blur', () => this.clear());
    addEventListener('pointerdown', () => { this.idle = performance.now(); this.any++; }); addEventListener('pointermove', () => { this.idle = performance.now(); });
    const s = this.stick;
    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return; this.last = e.pointerType === 'mouse' ? 'mouse' : 'touch';
      if (s.id === null) { s.id = e.pointerId; s.ox = e.clientX; s.oy = e.clientY; s.x = s.y = 0; try { el.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } this.onStick?.(s); }
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== s.id) return; const R = Math.min(innerWidth, innerHeight) * 0.13; let x = (e.clientX - s.ox) / R, y = (e.clientY - s.oy) / R; const l = Math.hypot(x, y);
      if (l > 1) { s.ox += (x - x / l) * R * 0.35; s.oy += (y - y / l) * R * 0.35; x /= l; y /= l; } s.x = x; s.y = y; this.onStick?.(s);
    });
    const up = (e) => { if (e.pointerId === s.id) { s.id = null; s.x = s.y = 0; this.onStick?.(s); } }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  async enableTilt() {
    if (this.tiltOn) return true;
    try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission && (await DeviceOrientationEvent.requestPermission()) !== 'granted') return false; } catch { return false; }
    addEventListener('deviceorientation', (e) => {
      if (e.beta === null) return; const a = ((screen.orientation?.angle || 0) * Math.PI) / 180, b = e.beta, g = e.gamma, x = g * Math.cos(a) + b * Math.sin(a), y = b * Math.cos(a) - g * Math.sin(a);
      if (!this.zero) this.zero = [x, y]; this.tilt = [x - this.zero[0], y - this.zero[1]];
    }); this.tiltOn = true; return true;
  }
  recentre() { this.zero = null; }
  action(code) { for (const a in settings.keys) if (settings.keys[a].includes(code)) return a; return null; }
  held(a) { return settings.keys[a].some((c) => this.down.has(c)) || (a === 'jump' && (this.touchJump || this.pad[0].b[0])); }
  clear() { this.down.clear(); this.pressed.clear(); this.touchJump = false; }
  take(a) { const h = this.pressed.has(a); this.pressed.delete(a); return h; }
  poll() {
    const ps = navigator.getGamepads ? navigator.getGamepads() : []; let n = 0;
    for (const p of ps) {
      if (!p || !p.connected || n > 1) continue; const o = this.pad[n], dz = (v) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);
      let x = dz(p.axes[0] || 0), y = dz(p.axes[1] || 0); const b = p.buttons.map((q) => q.pressed); if (b[14]) x = -1; if (b[15]) x = 1; if (b[12]) y = -1; if (b[13]) y = 1;
      if (x || y || b.some(Boolean)) { this.idle = performance.now(); this.last = 'pad'; }
      const map = { 0: 'jump', 1: 'back', 2: 'retry', 3: 'camera', 9: 'pause' }; b.forEach((v, i) => { if (v && !o.b[i]) { this.any++; if (map[i]) { this.pressed.add(map[i]); this.onAction?.(map[i], 'pad', n); } } });
      // menu navigation with repeat
      const dir = Math.abs(x) > 0.6 ? (x > 0 ? 'right' : 'left') : Math.abs(y) > 0.6 ? (y > 0 ? 'down' : 'up') : null, now = performance.now();
      if (dir !== o.dir || (dir && now > o.rep)) { if (dir) this.onAction?.(dir, 'pad', n); o.rep = now + (dir !== o.dir ? 420 : 130); o.dir = dir; }
      o.x = x; o.y = y; o.b = b; n++;
    }
    this.pads = n;
  }
  // stick for player 0 or 1: x right, y towards the camera
  move(player = 0, split = false) {
    const k = settings.keys, d = this.down; let x = 0, y = 0;
    const add = (i) => { const on = (a) => (i === undefined ? k[a].some((c) => d.has(c)) : d.has(k[a][i])); x += (on('right') ? 1 : 0) - (on('left') ? 1 : 0); y += (on('down') ? 1 : 0) - (on('up') ? 1 : 0); };
    add(split ? player : undefined); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    const p = this.pad[split && this.pads > 1 ? player : split ? 1 - player : 0]; if (this.pads && (!split || this.pads > 1 || player === 1)) { const q = this.pad[split && this.pads > 1 ? player : 0]; x += q.x; y += q.y; } void p;
    if (player === 0) { x += this.stick.x; y += this.stick.y; if (settings.touch === 'tilt' && this.tilt) { x += this.tilt[0] / 22; y += this.tilt[1] / 22; } }
    if (settings.invertY) y = -y; const s = settings.sens; x *= s; y *= s; const m = Math.hypot(x, y); return m > 1 ? [x / m, y / m] : [x, y];
  }
  rumble(s, ms) { if (!settings.vibrate) return; if (this.last === 'touch') navigator.vibrate?.(ms * s); for (const p of navigator.getGamepads?.() || []) p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: s, weakMagnitude: s * 0.6 }).catch(() => {}); }
}
