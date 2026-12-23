// All sound is synthesised. Music: a small sequencer with a style per world
// and a seed per level, so that each of the levels gets its own tune.
import { rng, hash } from '../sim/math.js';
import { settings } from '../game/settings.js';

const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const SC = { major: [0, 2, 4, 5, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10], dorian: [0, 2, 3, 5, 7, 9, 10], minor: [0, 2, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], phryg: [0, 1, 4, 5, 7, 8, 10] };
const STYLES = {
  beach: { bpm: [116, 132], scale: 'major', lead: 'steel', comp: 'ukulele', bass: 'round', drums: 'calypso', swing: 0.12, prog: [[0, 3, 4, 0], [0, 5, 3, 4], [0, 4, 5, 3], [3, 4, 0, 0]] },
  woods: { bpm: [104, 126], scale: 'dorian', lead: 'accordion', comp: 'fiddle', bass: 'round', drums: 'polska', beats: 3, swing: 0.08, prog: [[0, 6, 0, 4], [0, 3, 6, 0], [0, 2, 6, 4], [0, 6, 5, 4]] },
  jungle: { bpm: [108, 128], scale: 'mixo', lead: 'marimba', comp: 'kalimba', bass: 'pluckbass', drums: 'tribal', swing: 0, prog: [[0, 6, 3, 0], [0, 0, 6, 3], [0, 3, 0, 6], [3, 0, 6, 0]] },
  sky: { bpm: [96, 118], scale: 'lydian', lead: 'bell', comp: 'harp', bass: 'round', drums: 'soft', swing: 0, prog: [[0, 1, 5, 4], [0, 4, 1, 5], [5, 1, 0, 4], [0, 2, 1, 4]] },
  space: { bpm: [118, 138], scale: 'minor', lead: 'saw', comp: 'arp', bass: 'synth', drums: 'electro', swing: 0, prog: [[0, 5, 2, 6], [0, 3, 5, 6], [0, 2, 5, 4], [5, 6, 0, 0]] },
  abstract: { bpm: [124, 146], scale: 'phryg', lead: 'square', comp: 'stab', bass: 'acid', drums: 'house', swing: 0.1, prog: [[0, 1, 0, 6], [0, 5, 1, 0], [0, 3, 1, 6], [0, 1, 5, 1]] },
  menu: { bpm: [120, 120], scale: 'major', lead: 'marimba', comp: 'ukulele', bass: 'pluckbass', drums: 'calypso', swing: 0.16, prog: [[0, 5, 1, 4], [0, 3, 1, 4], [3, 4, 2, 5], [1, 4, 0, 0]] },
  villain: { bpm: [92, 92], scale: 'minor', lead: 'accordion', comp: 'stab', bass: 'pluckbass', drums: 'polska', beats: 3, swing: 0, prog: [[0, 4, 0, 4], [3, 0, 4, 0], [5, 4, 5, 4], [3, 4, 0, 0]] },
};
const DR = { // k kick, s snare, h hat, p percussion: 16 (or 12) steps
  calypso: { k: '9..5..9...5.9...', s: '....7..3....7.4.', h: '5.7.5.7.5.7.5.77', p: '..6..6....6..6..' }, polska: { k: '9.......5...', s: '....6...7...', h: '5.4.6.4.6.44', p: '..........3.' },
  tribal: { k: '9..4..8.9..4..6.', s: '......5.......5.', h: '4.4.4.4.4.4.4.4.', p: '7.57..75.7.57.66' }, soft: { k: '7.........5.....', s: '........4.......', h: '..4...4...4...44', p: '....2.......2...' },
  electro: { k: '9...9...9...9.4.', s: '....8.......8...', h: '..7...7...7...76', p: '...3..3....3..3.' }, house: { k: '9...9...9...9...', s: '....7.......7..4', h: '..8.4.8...8.4.8.', p: '3..5..3..5..3.5.' },
};
export class Audio {
  constructor() { this.ctx = null; this.song = null; this.beatPhase = 0; this.duck = 1; }
  // Browsers want a user gesture before sound starts.
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !this.paused) this.ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const c = (this.ctx = new A({ latencyHint: 'interactive' }));
    this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 5; this.master = c.createGain(); this.comp.connect(this.master).connect(c.destination);
    this.mus = c.createGain(); this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 18000; this.mus.connect(this.lp).connect(this.comp); this.fx = c.createGain(); this.fx.connect(this.comp); this.vox = c.createGain(); this.vox.connect(this.comp);
    const len = c.sampleRate * 1.6, ir = c.createBuffer(2, len, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.32; this.rev.connect(rg).connect(this.comp);
    const nb = (this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate)), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.volumes(); this.startRoll(); if (this.want) this.play(...this.want);
  }
  volumes() { if (!this.ctx) return; const t = this.ctx.currentTime, s = settings; this.master.gain.setTargetAtTime(s.master, t, 0.05); this.mus.gain.setTargetAtTime(s.music * 0.75 * this.duck, t, 0.08); this.fx.gain.setTargetAtTime(s.sfx, t, 0.05); this.vox.gain.setTargetAtTime(s.voice, t, 0.05); }
  setDuck(v) { this.duck = v; this.volumes(); }
  muffle(on) { if (this.ctx) this.lp.frequency.setTargetAtTime(on ? 520 : 18000, this.ctx.currentTime, 0.12); }
  suspend(on) { this.paused = on; if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume(); }
  // ---- one-shot building blocks
  tone(o) { // f, f2, t, d, type, g, a, out, det
    const c = this.ctx; if (!c) return; const t = o.t ?? c.currentTime, n = c.createOscillator(), g = c.createGain(), a = o.a ?? 0.004, d = o.d ?? 0.2; n.type = o.type || 'sine'; n.frequency.setValueAtTime(o.f, t); if (o.f2) n.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + (o.fd || d)); if (o.det) n.detune.value = o.det;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.g ?? 0.2, t + a); if (o.hold) g.gain.setValueAtTime(o.g ?? 0.2, t + a + o.hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + (o.hold || 0) + d);
    let last = g; if (o.cut) { const f = c.createBiquadFilter(); f.type = o.ft || 'lowpass'; f.Q.value = o.q || 1; f.frequency.setValueAtTime(o.cut, t); if (o.cut2) f.frequency.exponentialRampToValueAtTime(o.cut2, t + (o.cd || d)); n.connect(f).connect(g); } else n.connect(g);
    if (o.pan) { const p = c.createStereoPanner(); p.pan.value = o.pan; last.connect(p); last = p; } last.connect(o.out || this.fx); if (o.rev) { const r = c.createGain(); r.gain.value = o.rev; last.connect(r).connect(this.rev); }
    if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 5.6; lg.gain.value = o.vib; l.connect(lg).connect(n.detune); l.start(t); l.stop(t + a + (o.hold || 0) + d + 0.05); }
    n.start(t); n.stop(t + a + (o.hold || 0) + d + 0.05);
  }
  hiss(o) { const c = this.ctx; if (!c) return; const t = o.t ?? c.currentTime, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.noise; n.loop = true; f.type = o.ft || 'bandpass'; f.Q.value = o.q ?? 1; f.frequency.setValueAtTime(o.f, t); if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.d); g.gain.setValueAtTime(o.a ? 0.0001 : o.g, t); if (o.a) g.gain.linearRampToValueAtTime(o.g, t + o.a); g.gain.exponentialRampToValueAtTime(0.0001, t + (o.a || 0) + o.d); n.connect(f).connect(g).connect(o.out || this.fx); if (o.rev) g.connect(this.rev); n.start(t, Math.random()); n.stop(t + (o.a || 0) + o.d + 0.05); }
  voice(k, m, t, d, g) {
    const f = hz(m), out = this.mus, B = { f, t, out };
    switch (k) {
      case 'steel': this.tone({ ...B, d: d + 0.35, g: g * 0.5, rev: 0.4 }); this.tone({ ...B, f: f * 2.01, d: 0.3, g: g * 0.28 }); this.tone({ ...B, f: f * 3.98, d: 0.09, g: g * 0.12 }); break;
      case 'marimba': this.tone({ ...B, d: 0.38, g: g * 0.62, rev: 0.25 }); this.tone({ ...B, f: f * 4, d: 0.07, g: g * 0.25 }); this.hiss({ t, f: 1800, d: 0.015, g: g * 0.12, out }); break;
      case 'kalimba': this.tone({ ...B, type: 'triangle', d: 0.5, g: g * 0.42, rev: 0.3 }); this.tone({ ...B, f: f * 5.4, d: 0.06, g: g * 0.1 }); break;
      case 'ukulele': this.tone({ ...B, type: 'triangle', d: 0.24, g: g * 0.5, cut: 3600, cut2: 700 }); this.tone({ ...B, type: 'sawtooth', d: 0.07, g: g * 0.1, cut: 2600 }); break;
      case 'harp': this.tone({ ...B, type: 'triangle', d: 0.9, g: g * 0.42, cut: 3200, cut2: 900, rev: 0.6 }); break;
      case 'bell': this.tone({ ...B, d: d + 0.9, g: g * 0.4, rev: 0.7 }); this.tone({ ...B, f: f * 2.76, d: 0.5, g: g * 0.12, rev: 0.5 }); this.tone({ ...B, f: f * 5.4, d: 0.18, g: g * 0.05 }); break;
      case 'accordion': for (const x of [-9, 8]) this.tone({ ...B, type: 'sawtooth', det: x, a: 0.035, hold: Math.max(0.01, d - 0.1), d: 0.09, g: g * 0.17, cut: 2100, rev: 0.12, vib: 5 }); this.tone({ ...B, type: 'square', f: f / 2, a: 0.035, hold: Math.max(0.01, d - 0.1), d: 0.08, g: g * 0.07, cut: 1200 }); break;
      case 'fiddle': this.tone({ ...B, type: 'sawtooth', a: 0.05, hold: d * 0.6, d: 0.12, g: g * 0.15, cut: 2400, vib: 14, rev: 0.25 }); break;
      case 'saw': for (const x of [-11, 0, 11]) this.tone({ ...B, type: 'sawtooth', det: x, a: 0.01, hold: d * 0.55, d: 0.18, g: g * 0.13, cut: 4200, cut2: 1300, rev: 0.35, vib: 6 }); break;
      case 'square': this.tone({ ...B, type: 'square', a: 0.004, hold: d * 0.35, d: 0.14, g: g * 0.17, cut: 3800, cut2: 900, rev: 0.25 }); this.tone({ ...B, type: 'square', f: f * 1.005, d: 0.16, g: g * 0.1, cut: 3000 }); break;
      case 'arp': this.tone({ ...B, type: 'sawtooth', d: 0.16, g: g * 0.24, cut: 1900, cut2: 400, q: 5, rev: 0.35 }); break;
      case 'stab': this.tone({ ...B, type: 'sawtooth', d: 0.13, g: g * 0.24, cut: 2600, cut2: 600, rev: 0.25 }); break;
      case 'round': this.tone({ ...B, d: Math.max(0.2, d * 0.8), g: g * 0.95 }); this.tone({ ...B, type: 'triangle', f: f * 2, d: 0.12, g: g * 0.14 }); break;
      case 'pluckbass': this.tone({ ...B, type: 'triangle', d: 0.3, g, cut: 900, cut2: 200 }); break;
      case 'synth': this.tone({ ...B, type: 'sawtooth', d: 0.17, g: g * 0.6, cut: 800, cut2: 170, q: 6 }); this.tone({ ...B, d: 0.2, g: g * 0.6 }); break;
      case 'acid': this.tone({ ...B, type: 'sawtooth', d: 0.16, g: g * 0.5, cut: 300 + 2300 * Math.abs(Math.sin(t * 0.35)), cut2: 160, q: 11 }); this.tone({ ...B, d: 0.15, g: g * 0.5 }); break;
    }
  }
  drum(k, t, g, st) {
    const out = this.mus;
    if (k === 'k') this.tone({ f: st === 'tribal' ? 130 : 150, f2: 44, fd: 0.09, t, d: 0.22, g: g * 0.8, out });
    else if (k === 's') { if (st === 'soft' || st === 'polska') this.hiss({ t, f: 2600, q: 0.8, d: 0.09, g: g * 0.22, out }); else { this.hiss({ t, f: 1900, q: 0.6, d: 0.14, g: g * 0.4, out, rev: 1 }); this.tone({ f: 220, f2: 140, t, d: 0.08, g: g * 0.25, out }); } }
    else if (k === 'h') this.hiss({ t, f: 8500, ft: 'highpass', d: g > 0.65 ? 0.09 : 0.03, g: g * 0.12, out });
    else if (st === 'tribal') this.tone({ f: 190 + 130 * ((g * 10) % 3), f2: 120, t, d: 0.13, g: g * 0.42, out }); else if (st === 'calypso') this.tone({ f: 880, t, d: 0.035, type: 'triangle', g: g * 0.3, out }); else this.tone({ f: 1250, f2: 700, t, d: 0.035, g: g * 0.18, out });
  }
  // Compose a song: eight bars of A and eight of B, four sections.
  compose(world, seed) {
    const st = STYLES[world] || STYLES.menu, r = rng(hash(world + ':' + seed)), n = (st.beats || 4) * 4, sc = SC[st.scale], root = 48 + ((r() * 12) | 0), bpm = st.bpm[0] + r() * (st.bpm[1] - st.bpm[0]);
    const deg = (d, o = 0) => root + 12 * (o + Math.floor(d / 7)) + sc[((d % 7) + 7) % 7], pick = (a) => a[(r() * a.length) | 0];
    const motif = () => { const cells = n === 12 ? [[0, 4, 8], [0, 3, 4, 8], [0, 4, 6, 8, 10], [0, 8], [0, 2, 4, 8, 10]] : [[0, 3, 6, 8, 11, 14], [0, 4, 6, 8, 12], [0, 2, 4, 8, 10, 12], [0, 6, 8, 14], [0, 3, 6, 10, 12], [0, 4, 8, 10, 12, 14]]; let p = pick([0, 2, 4]); return pick(cells).map((s) => { const q = [s, p]; p += pick([-2, -1, -1, 1, 1, 2, 3, -3]); p = Math.max(-3, Math.min(8, p)); return q; }); };
    const parts = [0, 1].map((B) => { const prog = pick(st.prog), m1 = motif(), m2 = motif(), up = B ? 2 : 0; return Array.from({ length: 8 }, (_, bar) => { const ch = prog[bar % 4], m = bar % 4 === 3 ? m2.slice(0, 3).concat([[n - 4, 0]]) : bar % 2 ? m2 : m1; return { ch, notes: m.map(([s, d], i, a) => { let q = d + up; if (s % 8 === 0) { const c = [0, 2, 4, 7].map((x) => x + ch); q = c.reduce((b, x) => (Math.abs(x - q) < Math.abs(b - q) ? x : b)); } return { s, m: deg(q, 2), l: ((a[i + 1] ? a[i + 1][0] : n) - s) }; }) }; }); });
    return { st, n, bpm, parts, deg, dr: DR[st.drums], r, order: [0, 0, 1, 0, 1, 1], root, flavour: (r() * 4) | 0 };
  }
  play(world, seed = 0) { this.want = [world, seed]; if (!this.ctx) return; const key = world + seed; if (this.key === key) return; this.key = key; this.song = this.compose(world, seed); this.step = 0; this.next = this.ctx.currentTime + 0.12; this.t0 = this.next; }
  stop() { this.song = null; this.key = this.want = null; }
  // Call every frame: schedules what falls inside the look-ahead window.
  tick() {
    const s = this.song, c = this.ctx; if (!s || !c || c.state !== 'running') return 0; const sl = 60 / s.bpm / 4 * (this.rush ? 0.84 : 1); if (this.next < c.currentTime - 0.4) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.18) {
      const i = this.step % s.n, bar = Math.floor(this.step / s.n), sec = s.order[Math.floor(bar / 8) % s.order.length], b = s.parts[sec][bar % 8], t = this.next + (i % 2 ? s.st.swing * sl : 0), full = bar >= 2;
      for (const x of b.notes) if (x.s === i && (full || s.st.lead === 'accordion')) this.voice(s.st.lead, x.m, t, x.l * sl, 0.34);
      const waltz = s.n === 12, bp = waltz ? [0, 8] : [[0, 6, 8, 14], [0, 4, 8, 12], [0, 3, 6, 10, 14], [0, 8, 11]][s.flavour]; if (s.st.bass === 'synth' || s.st.bass === 'acid') { if (i % 2 === 0 && i % 4) this.voice(s.st.bass, s.deg(b.ch, -1) + (i % 8 === 6 ? 12 : 0), t, sl * 2, 0.34); } else if (bp.includes(i)) this.voice(s.st.bass, s.deg(b.ch + (i === bp[1] ? 4 : 0), -1), t, sl * 3, 0.42);
      const comp = s.st.comp; if (comp === 'arp' || comp === 'harp' || comp === 'kalimba') { if (i % (comp === 'arp' ? 1 : 2) === 0) this.voice(comp, s.deg(b.ch + [0, 2, 4, 7, 4, 2][(i / (comp === 'arp' ? 1 : 2)) % 6 | 0], 1), t, sl * 2, 0.17); } else if ((waltz ? [4, 8] : s.flavour % 2 ? [2, 6, 10, 14] : [4, 7, 12, 15]).includes(i)) for (const x of [0, 2, 4]) this.voice(comp, s.deg(b.ch + x, 1), t + x * 0.006, sl * 2, 0.17);
      for (const k in s.dr) { const q = s.dr[k][i]; if (q !== '.' && (full || k === 'k')) this.drum(k, t, q / 10, s.st.drums); } if (bar % 8 === 7 && i >= s.n - 4) this.drum('s', t, 0.35 + (i - s.n + 4) * 0.13, s.st.drums);
      if (i === 0 && bar % 8 === 0 && bar) this.hiss({ t, f: 6000, ft: 'highpass', d: 0.9, g: 0.09, out: this.mus });
      this.step++; this.next += sl;
    }
    const p = ((c.currentTime - this.t0) / (sl * 4)) % 1; return Math.exp(-p * 5);
  }
  // ---- effects
  startRoll() { const c = this.ctx, n = c.createBufferSource(); n.buffer = this.noise; n.loop = true; const f = (this.rf = c.createBiquadFilter()); f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.value = 120; const g = (this.rg = c.createGain()); g.gain.value = 0; n.connect(f).connect(g).connect(this.fx); n.start(); const w = c.createBufferSource(); w.buffer = this.noise; w.loop = true; const wf = (this.wf = c.createBiquadFilter()); wf.type = 'bandpass'; wf.Q.value = 0.6; wf.frequency.value = 700; const wg = (this.wg = c.createGain()); wg.gain.value = 0; w.connect(wf).connect(wg).connect(this.fx); w.start(0, 0.4); }
  roll(speed, ground, mat = 'top') { if (!this.ctx) return; const t = this.ctx.currentTime, k = ground ? Math.min(1, speed / 12) : 0, hi = mat === 'ice' ? 900 : mat === 'metal' ? 420 : mat === 'sticky' ? 60 : 130; this.rg.gain.setTargetAtTime(k * 0.5, t, 0.05); this.rf.frequency.setTargetAtTime(hi + speed * 38, t, 0.05); const w = Math.max(0, speed - 7) / 14; this.wg.gain.setTargetAtTime(Math.min(0.24, w * 0.24), t, 0.1); this.wf.frequency.setTargetAtTime(500 + speed * 45, t, 0.1); }
  sfx(k, a = 1) {
    if (!this.ctx) return; const t = this.ctx.currentTime, T = (o) => this.tone(o), H = (o) => this.hiss(o);
    switch (k) {
      case 'bun': { this.combo = t - (this.lastBun || 0) < 1.2 ? Math.min(12, (this.combo || 0) + 1) : 0; this.lastBun = t; const f = hz(76 + [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28][this.combo]); T({ f, d: 0.12, g: 0.2, type: 'triangle' }); T({ f: f * 1.5, t: t + 0.06, d: 0.22, g: 0.18, type: 'triangle', rev: 0.3 }); H({ t, f: 3000, d: 0.03, g: 0.05 }); break; }
      case 'cake': [0, 4, 7, 12, 16, 19].forEach((x, i) => T({ f: hz(72 + x), t: t + i * 0.055, d: 0.3, g: 0.17, type: 'triangle', rev: 0.4 })); break;
      case 'life': [0, 4, 7, 12, 7, 12, 16].forEach((x, i) => T({ f: hz(67 + x), t: t + i * 0.08, d: 0.24, g: 0.16, type: 'square', cut: 3000, rev: 0.3 })); break;
      case 'hit': T({ f: 210 + a * 12, f2: 80, d: 0.12, g: Math.min(0.5, 0.08 + a * 0.05) }); H({ f: 1100 + a * 90, d: 0.05, g: Math.min(0.32, a * 0.03) }); T({ f: 1900, d: 0.08, g: Math.min(0.1, a * 0.01), type: 'triangle' }); break;
      case 'clack': T({ f: 900, f2: 500, d: 0.07, g: Math.min(0.4, 0.1 + a * 0.04), type: 'triangle' }); T({ f: 2300, d: 0.05, g: 0.1 }); H({ f: 3000, d: 0.03, g: 0.14 }); break;
      case 'bumper': T({ f: 280, f2: 880, fd: 0.1, d: 0.22, g: 0.26, type: 'square', cut: 2600 }); T({ f: 560, f2: 1500, t: t + 0.03, d: 0.16, g: 0.14 }); break;
      case 'spring': T({ f: 160, f2: 950, fd: 0.24, d: 0.36, g: 0.3, type: 'triangle', vib: 90 }); break;
      case 'jump': T({ f: 240, f2: 700, fd: 0.14, d: 0.17, g: 0.24, type: 'triangle' }); break;
      case 'boost': H({ f: 400, f2: 4200, d: 0.5, g: 0.34 }); T({ f: 130, f2: 720, d: 0.4, g: 0.17, type: 'sawtooth', cut: 1800 }); break;
      case 'portal': for (let i = 0; i < 9; i++) T({ f: 320 * 1.17 ** (i % 2 ? i : 8 - i), t: t + i * 0.034, d: 0.17, g: 0.13, rev: 0.6 }); break;
      case 'crumble': for (let i = 0; i < 7; i++) H({ t: t + i * 0.045, f: 420 + Math.random() * 900, d: 0.06, g: 0.18 }); break;
      case 'fall': T({ f: 1150, f2: 130, fd: 1.15, d: 1.2, g: 0.2, vib: 40, rev: 0.4 }); break;
      case 'splash': H({ f: 900, f2: 300, d: 0.7, g: 0.5, rev: 1 }); H({ t: t + 0.08, f: 3000, d: 0.5, g: 0.2 }); break;
      case 'goal': [[0, 0], [4, 0.1], [7, 0.2], [12, 0.3], [11, 0.5], [12, 0.6], [16, 0.7], [19, 0.8]].forEach(([x, d]) => { T({ f: hz(67 + x), t: t + d, d: 0.3, g: 0.17, type: 'sawtooth', cut: 3400, rev: 0.4 }); T({ f: hz(55 + x), t: t + d, d: 0.22, g: 0.13, type: 'square', cut: 1500 }); }); [0, 4, 7, 12].forEach((x) => T({ f: hz(67 + x), t: t + 0.95, hold: 0.3, d: 0.8, g: 0.1, type: 'sawtooth', cut: 3000, rev: 0.5 })); H({ t: t + 0.95, f: 6000, ft: 'highpass', d: 1, g: 0.14 }); break;
      case 'over': [[7, 0], [6, 0.3], [5, 0.6], [4, 0.9]].forEach(([x, d], i) => T({ f: hz(55 + x), t: t + d, hold: i === 3 ? 0.6 : 0.1, d: 0.24, g: 0.22, type: 'sawtooth', cut: 1200, vib: i === 3 ? 60 : 0 })); break;
      case 'count': T({ f: 660, d: 0.16, g: 0.25, type: 'square', cut: 2600 }); break; case 'go': T({ f: 990, hold: 0.12, d: 0.4, g: 0.24, type: 'square', cut: 3200, rev: 0.4 }); T({ f: 1320, hold: 0.12, d: 0.4, g: 0.13, type: 'square', cut: 3200 }); break;
      case 'tick': T({ f: 1500, d: 0.03, g: 0.16, type: 'square', cut: 4000 }); break; case 'move': T({ f: 620, d: 0.05, g: 0.1, type: 'triangle' }); break;
      case 'ok': T({ f: 660, d: 0.07, g: 0.15, type: 'triangle' }); T({ f: 990, t: t + 0.06, d: 0.13, g: 0.15, type: 'triangle' }); break; case 'back': T({ f: 660, d: 0.06, g: 0.13, type: 'triangle' }); T({ f: 440, t: t + 0.06, d: 0.12, g: 0.13, type: 'triangle' }); break;
      case 'pin': for (let i = 0; i < 1 + a; i++) { const q = t + Math.random() * 0.12; T({ t: q, f: 700 + Math.random() * 700, d: 0.09, g: 0.17, type: 'triangle' }); H({ t: q, f: 1500, d: 0.05, g: 0.17 }); } break;
      case 'punch': T({ f: 210, f2: 55, d: 0.2, g: 0.55 }); H({ f: 1400, d: 0.1, g: 0.4 }); T({ f: 900, f2: 1800, fd: 0.06, d: 0.1, g: 0.1, type: 'square' }); break;
      case 'whoosh': H({ f: 300, f2: 2600, d: 0.45, g: 0.34 }); break; case 'glide': H({ f: 1800, f2: 700, d: 0.8, g: 0.25 }); T({ f: 300, f2: 620, d: 0.3, g: 0.12, type: 'triangle' }); break;
      case 'crunch': for (let i = 0; i < 5; i++) H({ t: t + i * 0.02 + Math.random() * 0.02, f: 1800 + Math.random() * 2500, d: 0.04, g: 0.35 }); break;
      case 'cheer': for (let i = 0; i < 4; i++) H({ t: t + i * 0.1, f: 900 + i * 350, q: 2, a: 0.25, d: 1.3, g: 0.12, rev: 1 }); break;
      case 'moo': T({ f: 170, f2: 125, fd: 0.8, hold: 0.5, d: 0.35, g: 0.22, type: 'sawtooth', cut: 700, vib: 20, rev: 0.6 }); break;
      case 'beam': T({ f: 200, f2: 480, hold: 0.9, d: 0.6, g: 0.13, type: 'sawtooth', cut: 1400, vib: 120, rev: 0.6 }); break;
    }
  }
  // Nonsense speech with a voice per character.
  babble(who, text = 'blaha blaha', mood = 1) {
    if (!this.ctx) return 0; const V = { bosse: [250, 'sawtooth', 1.25], gunnar: [105, 'sawtooth', 0.8], signe: [330, 'triangle', 1.35], lars: [135, 'triangle', 0.62], kvack: [300, 'square', 1.5], greta: [205, 'square', 1.05], zorp: [390, 'sine', 1.6], baron: [92, 'sawtooth', 0.75] }[who] || [220, 'sawtooth', 1];
    const c = this.ctx, syl = (text.toLowerCase().match(/[aeiouyåäö]+/g) || ['a']).slice(0, 26), F = { a: [800, 1250], e: [480, 1900], i: [310, 2300], o: [480, 850], u: [340, 720], y: [320, 1900], å: [520, 860], ä: [680, 1700], ö: [480, 1450] }; let t = c.currentTime + 0.02; const L = 0.125 / V[2] ** 0.5;
    syl.forEach((s, i) => { const f0 = V[0] * (1 + 0.16 * Math.sin(i * 1.9 + text.length) + (i === syl.length - 1 && /\?/.test(text) ? 0.35 : 0)) * mood, f = F[s[0]] || F.a, o = c.createOscillator(), g = c.createGain(); o.type = V[1]; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * 0.92, t + L); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(V[1] === 'square' ? 0.2 : 0.36, t + 0.02); g.gain.linearRampToValueAtTime(0.0001, t + L * 0.92);
      for (const [q, k] of [[f[0], 1], [f[1] * V[2] ** 0.25, 0.5]]) { const b = c.createBiquadFilter(), bg = c.createGain(); b.type = 'bandpass'; b.frequency.value = q; b.Q.value = 5; bg.gain.value = k * 1.6; o.connect(b).connect(bg).connect(g); } g.connect(this.vox); const rv = c.createGain(); rv.gain.value = 0.15; g.connect(rv).connect(this.rev); if (i % 3 === 0) this.hiss({ t, f: 3200, d: 0.02, g: 0.05, out: this.vox }); o.start(t); o.stop(t + L); t += L * (0.92 + 0.2 * (i % 2)); });
    return t - c.currentTime;
  }
}
