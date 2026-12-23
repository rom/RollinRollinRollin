// Runs the solver bot over every course: node tools/solve.mjs [difficulty|all] [level]
import { LEVELS, RACES, buildLevel } from '../web/static/js/sim/levels.js';
import { DIFF_IDS } from '../web/static/js/sim/track.js';
import { World, newBall } from '../web/static/js/sim/physics.js';
import { solve } from '../web/static/js/sim/bot.js';
const [d = 'normal', only] = process.argv.slice(2);
let bad = 0;
// does the course run into itself? (route points far apart along the way
// but close in space); 3 is the head room a ball needs
function overlaps(lv) {
  const r = lv.route.filter((q) => q.mover === undefined);
  let s = 0; const S = r.map((q, i) => (s += i ? Math.hypot(q.p[0] - r[i - 1].p[0], q.p[2] - r[i - 1].p[2]) : 0));
  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
    const need = Math.min(r[i].w, 9) / 2 + Math.min(r[j].w, 9) / 2, d = Math.hypot(r[i].p[0] - r[j].p[0], r[i].p[2] - r[j].p[2]);
    if (S[j] - S[i] > need * 3 && d < need && Math.abs(r[i].p[1] - r[j].p[1]) < 3) return `${i}~${j} at ${r[i].p.map((x) => x.toFixed(0))}`;
  }
  return '';
}
for (const diff of d === 'all' ? DIFF_IDS : [d]) for (const def of [...LEVELS, ...RACES]) {
  if (only && String(def.id) !== only) continue;
  const lv = buildLevel(def, diff), t0 = Date.now(), ov = overlaps(lv);
  if (ov) { bad++; console.log(diff, def.id, 'OVERLAP', ov, def.en); }
  const r = solve(new World(lv, { gravity: lv.gravity }), newBall, lv.time + 5);
  const late = r.ok && r.t > lv.time;
  if (!r.ok || late) bad++;
  if (!r.ok || late || d !== 'all') console.log(diff, String(def.id).padStart(2), r.ok ? (late ? 'LATE' : 'ok  ') : 'FAIL ' + r.why, 't=' + r.t.toFixed(1), '/', lv.time, r.ok ? '' : `route ${r.i}/${r.n} at ${r.p.map((x) => x.toFixed(1))}`, Date.now() - t0 + 'ms', def.en);
}
console.log(bad ? bad + ' problems' : 'all solved');
process.exit(bad ? 1 : 0);
