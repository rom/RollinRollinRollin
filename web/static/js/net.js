// High scores: shared list on the server, with a local list as a fallback.
import { progress, saveProgress } from './game/settings.js';
const key = (m, d, l) => [m, d, l || 0].join('|');
export class Net {
  constructor() { this.token = null; this.cfg = {}; }
  async config() { try { this.cfg = await (await fetch('api/config', { cache: 'no-store' })).json(); } catch { this.cfg = {}; } return this.cfg; }
  // A run token tells the server when a game started.
  async begin(mode, difficulty) { this.token = null; try { const r = await fetch('api/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode, difficulty }) }); if (r.ok) this.token = (await r.json()).token; } catch { /* offline */ } }
  local(e) { const k = key(e.mode, e.difficulty, ['time', 'race'].includes(e.mode) ? e.level : 0), l = (progress.local[k] ||= []); l.push({ ...e, date: new Date().toISOString() }); l.sort((a, b) => b.score - a.score); l.length = Math.min(10, l.length); saveProgress(); return l.findIndex((x) => x.name === e.name && x.score === e.score) + 1; }
  async submit(e) { const rank = this.local(e); try { const r = await fetch('api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...e, token: this.token }) }); if (r.ok) { const j = await r.json(); return { online: true, rank: j.rank }; } } catch { /* offline */ } return { online: false, rank }; }
  async top(mode, difficulty, level) {
    const q = new URLSearchParams({ mode, difficulty }); if (level) q.set('level', level);
    try { const r = await fetch('api/scores?' + q, { cache: 'no-store' }); if (r.ok) return { online: true, scores: (await r.json()).scores || [] }; } catch { /* offline */ } return { online: false, scores: progress.local[key(mode, difficulty, level)] || [] };
  }
}
