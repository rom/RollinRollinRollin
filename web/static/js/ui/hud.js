// In-game overlay: timer, buns, score, mini map, banners and subtitles.
import { h, face } from './dom.js';
import { BUN } from './icons.js';
import { t, L } from '../i18n.js';
import { settings } from '../game/settings.js';
import { fmt } from '../game/run.js';
import { bowlScore } from '../game/party.js';
const $ = (id) => document.getElementById(id);
const num = (n) => Math.round(n).toLocaleString(settings.lang === 'sv' ? 'sv-SE' : 'en-GB');
export class Hud {
  constructor(app) { this.app = app; this.el = $('hud'); this.film_ = $('film'); $('skip').addEventListener('click', () => app.play?.act('pause')); }
  base(kids) {
    const p = h('button.round.f#pause', { type: 'button', 'aria-label': t('paused'), click: () => this.app.pause() }, 'II'); p.id = 'pause'; p.className = 'round'; this.banners = h('div'); this.tip = h('div.hint', { hidden: true });
    this.el.replaceChildren(...kids, this.banners, this.tip, p); this.el.hidden = false; const pl = this.app.play || {}; const jump = pl.press || pl.w?.rules?.jump; this.tj(jump || this.party_); $('touch').hidden = false; this.el.style.setProperty('--hud', settings.hud); $('tjump').textContent = this.party_ ? '●' : '⬆';
  }
  // the round button is for fingers only
  tj(on) { const off = !on || !(this.app.input.last === 'touch' || matchMedia('(hover: none)').matches); $('tjump').hidden = off; this.el.classList.toggle('fingers', !off); }
  hide() { this.el.hidden = true; this.el.replaceChildren(); $('touch').hidden = true; this.film(null); }
  level(p) {
    this.party_ = false; const o = p.o, run = o.run, d = o.def; this.jump = p.w.rules.jump; this.play = p; this.lastS = -1;
    this.tm = h('div.tm'); this.sc = h('div.sc'); this.bn = h('span'); this.bnb = h('div.bn', { svg: BUN }); this.bnb.append(this.bn); this.sp = h('span.sp'); this.lf = h('div.lf'); this.map = h('canvas.map', { hidden: !settings.minimap });
    this.card = h('div.introcard', {}, h('p', {}, `${t(d.world)} ${d.n}`), h('h2', {}, L(d)));
    const solo = o.mode !== 'challenge' && o.mode !== 'story'; this.base([h('div.hl', {}, h('div.lvn', {}, `${d.n}. ${L(d)}`), this.bnb), h('div.hc', {}, h('div.lab', {}, t('time')), this.tm), h('div.hr', {}, h('div.lab', {}, solo ? t('best') : t('score')), this.sc, this.lf), h('div.hb', {}, this.sp, h('div.lab', {}, t('speed'))), this.map, this.card]);
    this.tj(this.jump); if (o.demo) this.el.append(h('div.demo', {}, t('demobar'))); this.solo = solo; if (solo) this.sc.textContent = o.best ? fmt(o.best) : p.gh ? fmt(p.gh.p.length / 90) : '–'; if (run && isFinite(run.lives)) this.lf.append(face(o.char), '×' + run.lives); else if (run && !o.demo && run.tries > 1) this.lf.append(h('span.lab', {}, t('tries', run.tries))); this.drawMap(p);
  }
  drawMap(p) { const pts = p.lv.route.filter((r) => r.mover === undefined).map((r) => r.p), xs = pts.map((q) => q[0]), zs = pts.map((q) => q[2]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs); this.mk = 150 / Math.max(12, x1 - x0, z1 - z0) / 1.12; this.mc = [(x0 + x1) / 2, (z0 + z1) / 2]; this.pts = pts; this.map.width = this.map.height = 220; }
  tick(p) {
    if (p.phase !== 'intro' && this.card) { this.card.remove(); this.card = null; } const left = p.untimed ? p.time : Math.max(0, p.limit - p.time), s = Math.floor(left), c = Math.floor((left - s) * 100); this.tm.replaceChildren(String(s), h('small', {}, '.' + String(c).padStart(2, '0'))); const low = !p.untimed && left < 10 && p.phase === 'play'; this.tm.classList.toggle('low', low);
    if (low && s !== this.lastS) { this.app.audio.sfx('tick'); if (this.lastS !== s && s === 9) this.toast(t('hurry')); this.app.audio.rush = true; } this.lastS = s; this.bn.textContent = `${p.got}/${p.max}`; if (!this.solo) this.sc.textContent = num(p.o.run?.score || 0);
    const v = Math.hypot(...p.b.v) * 3.6 * 0.8; this.sp.textContent = Math.round(v); if (!settings.minimap) return; const g = this.map.getContext('2d'), k = this.mk * 1, X = (q) => 110 + (q[0] - this.mc[0]) * k, Y = (q) => 110 + (q[2] - this.mc[1]) * k; g.clearRect(0, 0, 220, 220); g.lineWidth = 9; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.65)'; g.beginPath(); this.pts.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](X(q), Y(q))); g.stroke();
    p.lv.buns.forEach((b, i) => { if (p.taken.has(i) || b.mover !== undefined) return; g.fillStyle = b.n > 1 ? '#7dff9a' : '#ffb040'; g.beginPath(); g.arc(X(b.p), Y(b.p), b.n > 1 ? 4 : 2.6, 0, 7); g.fill(); }); for (const q of p.lv.goals) { g.fillStyle = { blue: '#4d9dff', green: '#3bdc77', red: '#ff5060' }[q.type]; g.beginPath(); g.arc(X(q.p), Y(q.p), 8, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
    const x = X(p.b.p), y = Y(p.b.p), a = p.cam.yaw; g.fillStyle = '#ff3b7a'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + Math.sin(a) * 13, y - Math.cos(a) * 13); g.lineTo(x + Math.sin(a + 2.4) * 10, y - Math.cos(a + 2.4) * 10); g.lineTo(x + Math.sin(a - 2.4) * 10, y - Math.cos(a - 2.4) * 10); g.closePath(); g.fill(); g.stroke();
  }
  bun() { if (!this.bnb) return; this.bnb.classList.remove('bump'); void this.bnb.offsetWidth; this.bnb.classList.add('bump'); }
  party(p) { this.party_ = true; this.card = null; this.play = p; this.A = h('div.hl'); this.B = h('div.hc'); this.C = h('div.hr'); this.D = h('div.hb'); this.base([this.A, this.B, this.C, this.D]); this.k = ''; const race = p.constructor.name === 'Race' || p.rs; if (race) this.tj(false); if (this.pend) { this.hint(this.pend); this.pend = ''; } }
  once(k, f) { if (this.k !== k) { this.k = k; f(); } }
  race(p, s) { const l = [...p.rs].sort((a, b) => a.pos - b.pos); this.once(l.map((x) => x.i + (x.done ? 'd' : '')).join(), () => { this.A.replaceChildren(h('div.ord', {}, l.map((x, i) => h('div', { cls: x.i ? '' : 'me' }, `${i + 1}`, face(x.c), x.i ? t('c_' + x.c) : t('you'))))); this.C.replaceChildren(h('div.lab', {}, t('lap')), h('div.pos', {}, String(p.rs[0].pos + 1))); }); this.B.replaceChildren(h('div.lab', {}, t('time')), h('div.tm', {}, fmt(p.rs[0].done || p.time))); this.D.replaceChildren(h('div.sp', {}, String(Math.round(s * 2.9))), h('div.lab', {}, t('speed'))); }
  bowl(p) { this.once(p.ps.map((x) => x.rolls.join()).join('|') + p.turn + p.frame, () => { this.A.replaceChildren(...p.ps.map((x, i) => { const sc = bowlScore(x.rolls); return h('div.prow', { cls: i === p.turn ? '' : 'off' }, face(x.c), h('div.frames', {}, x.frames.map((f, k) => h('div.fr', { cls: i === p.turn && k === p.frame ? 'on' : '' }, h('small', {}, f.map((n, j) => (n === 10 && (j === 0 || k === 9) ? 'X' : j && f[j - 1] + n === 10 && f[j - 1] !== 10 ? '/' : n || '–')).join('') || ' '), sc[k] ?? ' ')))); })); }); }
  target(p) { this.once(p.ps.map((x) => x.s.join()).join('|') + p.turn, () => { this.A.replaceChildren(...p.ps.map((x, i) => h('div.prow', { cls: i === p.turn ? '' : 'off' }, face(x.c), h('div.frames', {}, Array.from({ length: 5 }, (_, k) => h('div.fr', { cls: i === p.turn && k === p.rn ? 'on' : '' }, String(x.s[k] ?? ' ')))), h('div.sc', {}, String(x.s.reduce((a, b) => a + b, 0)))))); }); const d = Math.hypot(p.T[0] - p.b.p[0], p.T[2] - p.b.p[2]); this.C.replaceChildren(h('div.sc', {}, `${Math.round(d)} m`), h('div.lab', {}, `▼ ${Math.max(0, Math.round(p.b.p[1] - p.T[1]))} m`)); }
  fight(p) { this.once(p.fs.map((f) => f.wins + '' + f.out).join() + p.rn, () => { this.A.replaceChildren(h('div.ord', {}, p.fs.map((f) => h('div', { cls: (f.human ? 'me' : '') + (f.out ? ' prow off' : '') }, face(f.c), f.name, ' ' + '★'.repeat(f.wins))))); }); this.B.replaceChildren(h('div.lab', {}, t('round', p.rn)), h('div.tm', {}, String(Math.max(0, Math.ceil(p.time))))); }
  hint(s) { if (!this.tip || !this.tip.isConnected) { this.pend = s; return; } this.tip.hidden = !s; this.tip.textContent = s || ''; }
  banner(s, c) { const b = h('div.banner', { cls: c }, s); this.banners?.replaceChildren(b); setTimeout(() => b.remove(), 1750); }
  toast(s) { if (!this.banners) return; const b = h('div.toast', {}, s); this.banners.append(b); setTimeout(() => b.remove(), 1800); }
  flash(c) { const f = $('flash'); if (!settings.motion) return; f.style.background = c; f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on'))); }
  film(title) { this.film_.hidden = !title; if (!title) return; this.el.hidden = true; $('touch').hidden = true; $('skip').textContent = t('skip') + ' ›'; this.film_.querySelector('.filmtitle')?.remove(); const b = h('div.filmtitle', {}, title); this.film_.append(b); setTimeout(() => b.remove(), 3600); }
  caption(who, text, id) { const c = $('cap'); c.className = id === 'n' ? 'nar' : ''; c.replaceChildren(...(who ? [h('b', {}, who + ':')] : []), text); }
}
