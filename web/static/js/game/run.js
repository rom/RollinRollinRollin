// The rules around the levels: lives, score, order of levels and endings.
import { LEVELS, WORLDS } from '../sim/levels.js';
import { DIFFS } from '../sim/track.js';
import { LevelPlay, RULES, multiplier } from './play.js';
import { settings, progress, saveProgress } from './settings.js';
import { STORY } from './story.js';
import { t } from '../i18n.js';

export const fmt = (s) => { const m = Math.floor(s / 60), c = Math.floor((s % 60) * 100) / 100; return (m ? m + ':' + (c < 10 ? '0' : '') : '') + c.toFixed(2); };
export class Run {
  // o: {mode, level (index), world, tour, diff, rules, mods, char}
  constructor(app, o) {
    this.app = app; this.o = o; const D = DIFFS[o.diff], R = RULES[o.rules];
    this.order = o.mode === 'challenge' ? (o.world === 'all' ? LEVELS.map((_, i) => i) : LEVELS.map((_, i) => i).filter((i) => LEVELS[i].world === o.world)) : o.mode === 'story' || o.demo ? LEVELS.map((_, i) => i) : [o.level];
    this.i = o.mode === 'story' ? o.level || 0 : 0; this.lives = R.zen || o.mode !== 'challenge' ? Infinity : R.lives || D.lives; this.score = 0; this.buns = 0; this.bunTotal = 0; this.tries = 1; this.k = multiplier(o.rules, o.mods, o.diff); this.t0 = Date.now(); this.cleared = 0;
    if (!o.demo && o.mode !== 'practice') app.net.begin(o.mode, o.diff);
  }
  get def() { return LEVELS[this.order[this.i]]; }
  async start() { if (this.o.mode === 'story' && this.i % 10 === 0) await this.film(this.i / 10); await this.level(true); }
  async film(n) { await this.app.film(STORY[n]); progress.seen[n] = 1; saveProgress(); }
  async level(first) {
    if (this.dead) return; const o = this.o, key = `${this.def.id}|${o.diff}`; let ghost; if (o.mode === 'time') ghost = progress.ghosts[key];
    await this.app.setPlay(new LevelPlay(this.app, { def: this.def, diff: o.diff, rules: o.rules, mods: o.mods, mode: o.mode, char: o.char, demo: o.demo, auto: o.auto, quick: o.quick, ghost, first, run: this, onEnd: (r) => this.end(r), onBun: (n) => this.bun(n) }));
  }
  bun(n) { this.bunTotal += n; this.buns += n; this.score += Math.round(n * 100 * this.k); if (this.buns >= 100) { this.buns -= 100; if (isFinite(this.lives) && !RULES[this.o.rules].noLife && !RULES[this.o.rules].lives) { this.lives++; this.app.audio.sfx('life'); this.app.hud.toast(t('oneup')); } } }
  async end(r) {
    this.last = this.def.id; const o = this.o, d = this.def, key = `${d.id}|${o.diff}`;
    if (o.demo) { this.i = this.app.demoNext(); return this.level(true); }
    if (r.type !== 'goal') { this.tries++; saveProgress(); if (isFinite(this.lives) && --this.lives <= 0) return this.finish(false); return this.level(false); }
    progress.goals++; const rows = []; let sum = 0; const add = (k, v) => { if (v) { rows.push([t(k), v]); sum += v; } };
    const old = progress.best[key], best = !Object.values(o.mods).some(Boolean) && (!old || r.time < old); if (best) { progress.best[key] = Math.round(r.time * 1000) / 1000; if (o.mode === 'time' && JSON.stringify(progress.ghosts).length < 2.5e6) progress.ghosts[key] = { c: o.char, p: r.rec }; }
    const st = 1 + (r.left === 0 ? 1 : 0) + (r.time < r.limit * 0.5 ? 1 : 0); progress.stars[key] = Math.max(progress.stars[key] || 0, st);
    const skip = r.goal.type === 'red' ? 4 : r.goal.type === 'green' ? 2 : 0; if (!r.untimed) add('timebonus', Math.round((r.limit - r.time) * 100) * (r.time < r.limit / 2 ? 2 : 1)); if (r.left === 0 && r.max) add('perfbonus', 5000); if (skip && o.mode === 'challenge') add('warpbonus', skip * 5000); const got = Math.round(sum * this.k); this.score += got; this.cleared++;
    const last = this.i + 1 + (o.mode === 'challenge' ? skip : 0) >= this.order.length || !['challenge', 'story'].includes(o.mode);
    if (o.mode === 'story') progress.story = Math.max(progress.story, this.i + 1); saveProgress();
    const next = await this.app.ui.levelResult({ run: this, r, rows, got, best, old, stars: st, skip: o.mode === 'challenge' ? skip : 0, last }); if (this.dead) return;
    if (next === 'retry') { this.tries++; return this.level(false); } if (next === 'quit') return this.app.home();
    this.tries = 1; const was = this.i; this.i += 1 + (o.mode === 'challenge' ? skip : 0);
    if (o.mode === 'story') { if (this.i >= 60) { await this.film(6); return this.app.credits(); } if (Math.floor(was / 10) !== Math.floor(this.i / 10)) await this.film(this.i / 10); return this.level(true); }
    if (last) return o.mode === 'challenge' ? this.finish(true) : o.mode === 'buns' ? this.nextSingle() : this.nextSingle(); return this.level(true);
  }
  nextSingle() { this.order = [(this.order[0] + 1) % LEVELS.length]; this.i = 0; return this.level(true); }
  finish(won) { this.app.gameOver({ mode: this.o.mode, diff: this.o.diff, score: this.score, won, level: this.def?.id || this.last || 0, char: this.o.char, rules: this.o.rules, course: this.o.world, cleared: this.cleared }); }
  quit() { this.dead = true; if (this.o.mode === 'challenge' && this.score > 0) this.finish(false); else this.app.home(); }
  restart() { if (isFinite(this.lives)) { this.lives--; if (this.lives <= 0) return this.finish(false); } this.tries++; return this.level(false); }
}
export { WORLDS, LEVELS };
void settings;
