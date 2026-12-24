// node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { LEVELS, RACES, WORLDS, buildLevel } from '../web/static/js/sim/levels.js';
import { DIFFS, DIFF_IDS } from '../web/static/js/sim/track.js';
import { World, newBall, R } from '../web/static/js/sim/physics.js';
import { solve } from '../web/static/js/sim/bot.js';
import { STRINGS, t, L, detectLang, suggestLang, setLang } from '../web/static/js/i18n.js';
import { settings, DEFAULT_KEYS } from '../web/static/js/game/settings.js';
import { HELP } from '../web/static/js/ui/helptext.js';
import { STORY } from '../web/static/js/game/story.js';

const root = new URL('../', import.meta.url).pathname, web = root + 'web/static/';
const files = (d) => readdirSync(d).flatMap((f) => (statSync(d + f).isDirectory() ? files(d + f + '/') : [d + f]));
const src = files(web + 'js/').filter((f) => f.endsWith('.js')).map((f) => [f, readFileSync(f, 'utf8')]);

test('sixty levels in six worlds, with names in both languages', () => {
  assert.equal(LEVELS.length, 60);
  for (const w of WORLDS) assert.equal(LEVELS.filter((l) => l.world === w).length, 10, w);
  assert.equal(new Set(LEVELS.map((l) => l.en)).size, 60);
  for (const l of [...LEVELS, ...RACES]) assert.ok(l.en && l.sv, `level ${l.id}`);
});

test('every level can be built on every difficulty', () => {
  for (const d of DIFF_IDS) for (const def of LEVELS) {
    const lv = buildLevel(def, d); assert.ok(lv.goals.length && lv.route.length > 2 && lv.time > 5, `${def.id} ${d}`);
    for (const q of lv.route) assert.ok(q.p.every(Number.isFinite), `${def.id} ${d}: bad route`);
  }
});

test('a ball at rest stays put, and does not sink into the floor', () => {
  for (const def of LEVELS.filter((l) => l.n === 1)) {
    const lv = buildLevel(def, 'normal'), w = new World(lv, { gravity: lv.gravity }), b = newBall(lv.start.p);
    for (let i = 0; i < 240; i++) { w.t += 1 / 120; w.stepBall(b, 0, 0); }
    assert.ok(Math.hypot(b.p[0] - lv.start.p[0], b.p[2] - lv.start.p[2]) < 0.2, `${def.en} drifts`); assert.ok(b.p[1] > lv.start.p[1] - 0.2 - R * 0.1, `${def.en} sinks`);
  }
});

test('the simulation is deterministic', () => {
  const go = () => { const lv = buildLevel(LEVELS[12], 'normal'); return JSON.stringify(solve(new World(lv, { gravity: lv.gravity }), newBall, 60)); };
  assert.equal(go(), go());
});

test('the bot reaches the goal (one level per world; "make solve" tries them all)', () => {
  for (const def of LEVELS.filter((l) => l.n === 3)) { const lv = buildLevel(def, 'normal'), r = solve(new World(lv, { gravity: lv.gravity }), newBall, lv.time); assert.ok(r.ok, `${def.en}: ${r.why}`); }
});

test('all texts exist in English and Swedish', () => {
  for (const [k, v] of Object.entries(STRINGS)) { assert.ok(v.length === 2 && v[0] && v[1], k); const n = (s) => (s.match(/\{\d\}/g) || []).sort().join(); assert.equal(n(v[0]), n(v[1]), `placeholders of ${k}`); }
  const missing = new Set();
  for (const [f, s] of src) for (const m of s.matchAll(/\bt\('([a-z0-9_]*[a-z0-9])'[,)]/gi)) if (!(m[1] in STRINGS)) missing.add(`${m[1]} (${f.slice(web.length)})`);
  for (const [p, ids] of Object.entries({ '': [...DIFF_IDS, ...WORLDS], dd_: DIFF_IDS, m_: ['story', 'challenge', 'practice', 'time', 'buns', 'race', 'bowling', 'target', 'fight'], d_: ['story', 'challenge', 'practice', 'time', 'buns', 'race', 'bowling', 'target', 'fight'], r_: ['classic', 'deluxe', 'zen', 'sudden', 'arcade'], rd_: ['classic', 'deluxe', 'zen', 'sudden', 'arcade'], x_: ['mirror', 'moon', 'ice', 'bouncy', 'fast', 'bighead', 'dark'], xd_: ['mirror', 'moon', 'ice', 'bouncy', 'fast', 'bighead', 'dark'], c_: ['bosse', 'gunnar', 'signe', 'lars', 'kvack', 'greta', 'zorp', 'baron', 'chase', 'close', 'far', 'top', 'first'], b_: ['bosse', 'gunnar', 'signe', 'lars', 'kvack', 'greta', 'zorp', 'baron'], k_: Object.keys(DEFAULT_KEYS), h_: Object.keys(HELP), th_: ['candy', 'midnight', 'nordic', 'retro', 'jungle', 'contrast'], p_: ['0', '1', '2', '3', '4', '5'], q_: ['auto', 'low', 'medium', 'high', 'ultra'], st_: ['off', 'anaglyph', 'sbs', 'speed', 'grip', 'weight'], set_: ['game', 'controls', 'look', 'graphics', 'sound'], t_: ['stick', 'tilt'] })) for (const i of ids) if (!(p + i in STRINGS)) missing.add(p + i);
  // settings rows and menu buttons name their text as the first argument
  for (const m of src.find(([f]) => f.endsWith('ui/ui.js'))[1].matchAll(/\b(?:tog|sl|ch|col|row|M)\('([a-z0-9_]*[a-z0-9])'/gi)) if (!(m[1] in STRINGS)) missing.add(m[1]);
  assert.deepEqual([...missing], []);
});

test('help and films are complete in both languages', () => {
  for (const [k, l] of Object.entries(HELP)) { assert.ok(l.length, k); for (const e of l) if (['p', 'h3', 'h4', 'li'].includes(e[0])) assert.ok(e[1] && e[2] && e[1] !== e[2], `${k}: ${e[1]}`); }
  assert.ok(STORY.length >= 7); for (const s of STORY) for (const g of ['en', 'sv']) { settings.lang = g; assert.ok(L(s.title), g); } settings.lang = 'sv'; assert.equal(t('settings'), STRINGS.settings[1]);
});

test('client and server agree on difficulties', () => {
  const go = readFileSync(root + 'internal/game/game.go', 'utf8'); for (const d of DIFF_IDS) assert.match(go, new RegExp(`\\{"${d}", ${DIFFS[d].score}\\}`));
});

test('every imported or named file exists', () => {
  for (const [f, s] of src) for (const m of s.matchAll(/from '(\.[^']+)'/g)) assert.ok(existsSync(new URL(m[1], 'file://' + f)), `${f}: ${m[1]}`);
  for (const l of Object.values(HELP)) for (const e of l) if (e[0] === 'img') assert.ok(existsSync(web + e[1]), e[1]);
  for (const c of ['bosse', 'gunnar', 'signe', 'lars', 'kvack', 'greta', 'zorp', 'baron']) assert.ok(existsSync(`${web}img/chars/${c}.webp`), c);
});

test('every text has the same placeholders in both languages', () => {
  const holes = (s) => (s.match(/\{\d+\}/g) || []).sort().join(); for (const [k, v] of Object.entries(STRINGS)) { assert.ok(v[0] && v[1], k); assert.equal(holes(v[0]), holes(v[1]), k); }
});

test('the browser decides the language until the player picks one', () => {
  const store = {}, old = {}; const put = (k, value) => { old[k] ??= Object.getOwnPropertyDescriptor(globalThis, k) || null; Object.defineProperty(globalThis, k, { value, configurable: true, writable: true }); };
  put('localStorage', { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }); put('location', { search: '' }); put('document', { documentElement: {} });
  const pick = (languages, server) => { settings.lang = ''; put('navigator', { languages }); detectLang(); suggestLang(server); return settings.lang; };
  assert.equal(pick(['sv-SE', 'en'], 'en'), 'sv'); assert.equal(pick(['en-GB', 'sv'], 'sv'), 'en'); assert.equal(pick(['de'], 'sv'), 'sv'); assert.equal(pick(['de'], ''), 'en');
  setLang('sv'); assert.equal(JSON.parse(store['rrr.settings']).lang, 'sv'); for (const [k, d] of Object.entries(old)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
});
