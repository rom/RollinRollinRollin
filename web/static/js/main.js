// Glue: start-up, the frame loop, and moving between menus, games and films.
import { Engine, autoQuality } from './render/engine.js';
import { Audio } from './audio/audio.js';
import { Input } from './game/input.js';
import { Hud } from './ui/hud.js';
import { UI } from './ui/ui.js';
import { Net } from './net.js';
import { Arcade } from './arcade.js';
import { settings, hasSettings } from './game/settings.js';
import { detectLang, t } from './i18n.js';
import { Run } from './game/run.js';
import { Film } from './game/film.js';
import { Lounge } from './game/lounge.js';
import { PARTY } from './game/party.js';
import { DIFF_IDS } from './sim/track.js';
import { WORLDS } from './sim/levels.js';

const $ = (id) => document.getElementById(id);
class App {
  constructor() {
    detectLang(); const cv = $('view'); this.autoQ = autoQuality(); this.arcade = new Arcade(); this.net = new Net();
    this.engine = new Engine(cv, { quality: this.quality(), scale: settings.scale, stereo: settings.stereo, bloom: settings.bloom, eye: settings.eye });
    this.audio = new Audio(); this.input = new Input(cv); this.hud = new Hud(this); this.ui = new UI(this); this.paused = false; this.play = null; this.run = null; this.T = 0; this.last = 0; this.ft = 16; this.drop = 1;
    this.input.onAction = (a, src, pad) => this.action(a, src, pad); const un = () => this.audio.unlock(); for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, un, { passive: true });
    // Enter follows the focused button natively; arrows are ours
    addEventListener('keydown', (e) => { if (this.demo && !e.repeat) return this.endDemo(e); if (e.defaultPrevented) return; if (!this.ui.open || this.input.capture || e.target.matches?.('input[type=text],select')) { if (e.key === 'Escape' && this.ui.open) this.ui.nav('back'); return; } const k = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Escape: 'back' }[e.key]; if (k) { e.preventDefault(); this.ui.nav(k); } });
    addEventListener('pointerdown', () => { document.body.classList.remove('nav'); if (this.demo) this.endDemo(); }, true);
    addEventListener('resize', () => this.engine.resize()); document.addEventListener('visibilitychange', () => this.hidden(document.hidden)); addEventListener('blur', () => { if (!this.demo) this.autoPause(); });
    const st = $('stick'); this.input.onStick = (s) => { st.classList.toggle('on', s.id !== null && this.input.last === 'touch'); st.style.left = s.ox + 'px'; st.style.top = s.oy + 'px'; const R = Math.min(innerWidth, innerHeight) * 0.13; st.firstElementChild.style.transform = `translate(${s.x * R}px,${s.y * R}px)`; };
    const j = $('tjump'); j.addEventListener('pointerdown', (e) => { e.preventDefault(); this.input.touchJump = true; this.play?.act('jump', 'touch'); }); for (const e of ['pointerup', 'pointercancel', 'pointerleave']) j.addEventListener(e, () => { this.input.touchJump = false; });
    cv.addEventListener('pointerdown', () => { if (this.play && !this.play.menu && !this.ui.open && (this.play instanceof Film || this.play.phase === 'intro')) this.play.act('jump'); });
    cv.addEventListener('webglcontextlost', (e) => e.preventDefault());
  }
  quality() { return settings.quality === 'auto' ? this.autoQ : settings.quality; }
  apply() { this.engine.set({ quality: this.quality(), scale: settings.scale * this.drop, stereo: settings.stereo, bloom: settings.bloom, eye: settings.eye }); this.audio.volumes(); $('fps').hidden = !settings.showFps; }
  async start() { await Promise.all([this.net.config().then((c) => this.defaults(c)), document.fonts?.load('20px "Lilita One"').catch(() => {})]); $('fps').hidden = !settings.showFps; requestAnimationFrame((n) => this.frame(n)); await this.home(); }
  // The server suggests settings to players who have none of their own yet.
  defaults(c) {
    this.diffs = (c.difficulties || []).map((d) => d.id).filter((d) => DIFF_IDS.includes(d)); if (!this.diffs.length) this.diffs = DIFF_IDS;
    if (!hasSettings) { if (c.lang && !new URLSearchParams(location.search).has('arcade-lang')) settings.lang = document.documentElement.lang = c.lang; for (const k of ['theme', 'quality', 'music', 'sfx', 'difficulty']) if (c[k] !== undefined) settings[k] = c[k]; this.ui.look(); this.apply(); }
    if (!this.diffs.includes(settings.difficulty)) settings.difficulty = this.diffs.includes('normal') ? 'normal' : this.diffs[0];
  }
  frame(now) {
    requestAnimationFrame((n) => this.frame(n)); const raw = now - this.last; this.last = now; const dt = Math.min(0.05, raw / 1000); this.input.poll(); if (document.hidden) return; const beat = this.audio.tick();
    if (this.play && !this.paused && !this.frozen) { this.T += dt; this.engine.time(this.T, beat); try { this.play.update(dt); } catch (e) { console.error(e); this.frozen = true; } }
    if (this.play && this.play.phase !== 'load' && (!this.paused || this.redraw !== this.play)) { this.engine.render(dt); this.redraw = this.paused ? this.play : null; } this.watch(raw);
    if (settings.demo && !this.demo && this.play?.menu && !this.busy && this.ui.root.querySelector('.title') && now - this.input.idle > (this.net.cfg.demoAfter ?? 40) * 1000 && (this.net.cfg.demoAfter ?? 1) > 0) this.startDemo();
  }
  // Lower the resolution, then the quality, if the machine cannot keep up.
  watch(ms) { if (ms > 250 || this.paused) return; this.ft += (ms - this.ft) * 0.05; if (settings.showFps) $('fps').textContent = `${Math.round(1000 / this.ft)} fps · ${this.quality()} · ${Math.round(this.drop * 100)}%`; if (settings.quality !== 'auto' || this.busy) return; this.slow = this.ft > 27 ? (this.slow || 0) + ms : 0; if (this.slow > 2500) { this.slow = 0; if (this.drop > 0.65) this.drop *= 0.82; else { const q = ['low', 'medium', 'high', 'ultra'], i = q.indexOf(this.autoQ); if (i > 0) { this.autoQ = q[i - 1]; this.drop = 0.85; } } this.apply(); } }
  action(a, src, pad) {
    if (src === 'pad') { this.audio.unlock(); if (this.demo) return this.endDemo(); } if (this.demo) return;
    if (this.ui.open) { if (src === 'pad') this.ui.nav(a); return; } const p = this.play; if (!p) return; if (p instanceof Film) return p.act(a); if (p.menu) return;
    if (a === 'pause') this.pause(); else if (a === 'retry' && this.run && ['play', 'fall', 'timeup'].includes(p.phase) && !isFinite(this.run.lives)) this.run.restart(); else p.act(a, src, pad);
  }
  boot(on, clear) { const b = $('boot'); b.classList.toggle('out', !on); b.classList.toggle('clear', !!clear); b.lastElementChild.textContent = t('loading'); }
  async setPlay(p) { this.busy = true; this.boot(true, true); const old = this.play; this.play = null; old?.dispose(); this.audio.muffle(false); await new Promise((r) => setTimeout(r, 30)); this.play = p; this.frozen = false; this.paused = false; try { await p.load(); } catch (e) { console.error(e); } if (this.play !== p) return; this.input.clear(); this.input.active = !p.menu; if (!p.menu && !this.demo) this.ui.clear(); this.busy = false; this.boot(false); this.last = performance.now(); }
  async lounge(mode, char) { if (!(this.play instanceof Lounge)) await this.setPlay(new Lounge(this, WORLDS[new Date().getDate() % 4 === 3 ? 0 : new Date().getDate() % 4])); if (this.play instanceof Lounge) this.play.mode(mode, char); }
  async home() { if (this.run) this.run.dead = true; this.run = null; this.demo = false; this.hud.hide(); if (!(this.play instanceof Lounge)) await this.lounge('title'); this.ui.title(); }
  startRun(o) { this.opts = o; this.run = new Run(this, o); return this.run.start(); }
  restartRun() { this.startRun({ ...this.opts, level: this.opts.mode === 'story' ? this.opts.level : this.opts.level }); }
  startParty(m, o) { this.run = null; this.ui.clear(); this.net.begin(m, ['race', 'fight'].includes(m) ? o.diff : 'normal'); return this.setPlay(new PARTY[m](this, { ...o, onEnd: (r) => { this.audio.sfx('cheer'); this.ui.partyOver(m, o, r); } })); }
  film(def) { return new Promise((res) => { this.ui.clear(); this.hud.hide(); this.setPlay(new Film(this, def, res)); }); }
  gameOver(o) { this.audio.sfx(o.won ? 'cheer' : 'over'); this.hud.hide(); this.ui.gameOver(o); }
  async credits() { this.run = null; this.hud.hide(); await this.lounge('title'); this.ui.credits(); }
  // ---- demo
  demoNext() { return (Math.random() * 60) | 0; }
  startDemo() { this.demo = true; this.ui.clear(); const c = ['bosse', 'gunnar', 'signe', 'lars', 'kvack', 'greta', 'zorp']; this.run = new Run(this, { mode: 'demo', demo: true, diff: 'normal', rules: 'classic', mods: {}, char: c[(Math.random() * 7) | 0], level: 0 }); this.run.i = this.demoNext(); this.run.level(true); }
  endDemo(e) { e?.preventDefault(); this.input.idle = performance.now(); this.home(); }
  // ---- pause
  pause() { const p = this.play; if (!p || p.menu || this.paused || this.demo || this.busy || this.ui.open || p instanceof Film) return; this.paused = true; this.audio.muffle(true); this.audio.roll(0, false); this.ui.pause(); }
  autoPause() { const p = this.play; if (p && !p.menu && ['play', 'race', 'fight', 'roll', 'pos', 'aim', 'pow'].includes(p.phase)) this.pause(); this.input.clear(); }
  resume(then) { this.paused = false; this.audio.muffle(false); this.ui.clear(); this.input.clear(); this.input.active = true; this.last = performance.now(); then?.(); }
  quit() { this.resume(); if (this.run) this.run.quit(); else this.home(); }
  hidden(h) { if (h) this.autoPause(); this.audio.suspend(h); this.last = performance.now(); this.input.idle = performance.now(); }
}
try { const app = new App(); window.rrr = app; app.start(); } catch (e) { console.error(e); $('boot').lastElementChild.textContent = t('nowebgl'); $('boot').firstElementChild.remove(); }
