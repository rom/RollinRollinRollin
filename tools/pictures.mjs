// Makes the pictures of the game from the running game: portraits, menu
// pictures and the screenshots in docs/img. Needs Playwright and a server:
//   bin/rollinrollinrollin -port 8090 -rate-limit 100000 &
//   node tools/pictures.mjs http://127.0.0.1:8090 OUTDIR NAME...
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , base = 'http://127.0.0.1:8090', out = '.', ...names] = process.argv;
const run = (o) => ({ go: `rrr.startRun(${JSON.stringify({ mode: 'practice', diff: 'normal', rules: 'classic', mods: {}, char: 'bosse', auto: true, level: 0, ...o })})` });
const party = (g, o) => ({ go: `rrr.startParty('${g}', ${JSON.stringify({ players: 2, track: 0, world: 'beach', auto: true, diff: 'normal', char: 'bosse', ...o })})` });
const film = (i) => ({ go: `import('/js/game/story.js').then((m) => rrr.film(m.STORY[${i}]))` });
const face = (c) => ({ w: 256, h: 256, bare: 1, face: c });
// name: what to start, seconds to play, size, bare = without the overlay
export const SHOTS = {
  ...Object.fromEntries(['bosse', 'gunnar', 'signe', 'lars', 'kvack', 'greta', 'zorp', 'baron'].map((c) => ['face-' + c, face(c)])),
  'world-beach': { ...run({ level: 4 }), t: 9, bare: 1 }, 'world-woods': { ...run({ level: 13, char: 'gunnar' }), t: 10, bare: 1 }, 'world-jungle': { ...run({ level: 23, char: 'lars' }), t: 10, bare: 1 },
  'world-sky': { ...run({ level: 33, char: 'greta' }), t: 10, bare: 1 }, 'world-space': { ...run({ level: 43, char: 'zorp' }), t: 10, bare: 1 }, 'world-abstract': { ...run({ level: 53, char: 'kvack' }), t: 10, bare: 1 },
  story: { ...film(0), t: 30, bare: 1 }, race: { ...party('race', { track: 0 }), t: 11, bare: 1 }, bowling: { ...party('bowling', { char: 'signe' }), t: 4.1, bare: 1 }, target: { ...party('target', { char: 'greta', world: 'sky' }), t: 7, bare: 1 }, fight: { ...party('fight', { char: 'gunnar' }), t: 7, bare: 1 }, things: { ...run({ level: 16, char: 'signe' }), t: 8, bare: 1 },
};
const size = (s) => [s.w || 640, s.h || 400];
const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
for (const n of names) {
  const [name, lang = 'en', dims, extra] = n.split('@'); let s = SHOTS[name]; if (!s) s = (await import('./scenes.mjs')).default[name]; if (!s) throw new Error('unknown picture ' + name);
  const [w, h] = dims ? dims.split('x').map(Number) : size(s), x = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +process.env.DPR || 1, hasTouch: !!s.touch });
  const p = await x.newPage(); p.on('pageerror', (e) => console.log(name, e.message)); await p.addInitScript(([l, st]) => localStorage.setItem('rrr.settings', JSON.stringify({ theme: 'candy', quality: 'low', demo: false, lang: l, motion: false, ...st })), [lang, s.set || {}]);
  await p.goto(base + '/'); const ready = () => p.waitForFunction(() => window.rrr && !rrr.busy && rrr.play && document.querySelector('#boot').classList.contains('out'), 0, { timeout: 120000 }); await ready();
  await p.evaluate((Q) => { const E = rrr.engine; window.real = E.render; E.render = () => {}; rrr.watch = () => {}; E.set({ quality: Q }); rrr.autoPause = () => {}; }, process.env.QUALITY || 'high');
  if (s.face) await p.evaluate(async (c) => {
    const { Character } = await import('/js/render/character.js'), E = rrr.engine, ch = await Character.load(c, { shadow: true }); rrr.paused = true; E.scene.children.forEach((o) => { if (o.isGroup || o.isMesh) o.visible = o.isMesh && o.geometry?.type === 'SphereGeometry'; }); rrr.play.tiltG.visible = false;
    E.scene.add(ch.group); ch.group.position.set(0, 20, 0); ch.group.rotation.y = 0.12; ch.play(c === 'baron' ? 'evil' : 'wave'); for (let i = 0; i < 40; i++) ch.update(0.05, {}); ch.play('idle'); for (let i = 0; i < 22; i++) ch.update(0.03, {}); ch.group.updateMatrixWorld(true);
    let top = 0; ch.b.head.getWorldPosition(E.cam.position); top = E.cam.position.y; E.cam.position.set(0, top + 0.1, 1.42); E.cam.fov = 34; E.cam.updateProjectionMatrix(); E.cam.lookAt(0, top + 0.06, 0); E.focus.set(0, top, 0);
  }, s.face);
  else {
    if (s.go) { if (!/^rrr\.play/.test(s.go)) await p.evaluate(() => rrr.ui.clear()); await p.evaluate(s.go + '; 0'); await p.waitForTimeout(200); await ready(); }
    await p.evaluate(async (T) => { let t = 0; while (t < T) { for (let i = 0; i < 40 && t < T; i++) { if (rrr.busy || rrr.ui.open && !rrr.play.menu) break; rrr.play.update(1 / 60); t += 1 / 60; } await new Promise((r) => setTimeout(r, rrr.busy ? 40 : 0)); } rrr.paused = true; }, s.t || 2.5);
    for (const c of s.click || []) await p.locator('#ui .f', { hasText: c }).first().click();
  }
  if (s.bare) await p.evaluate(() => { for (const i of ['hud', 'ui', 'film', 'touch', 'boot']) document.getElementById(i).style.display = 'none'; });
  await p.evaluate(() => { rrr.engine.resize(); real.call(rrr.engine, 0.016); real.call(rrr.engine, 0.016); rrr.redraw = rrr.play; }); await p.waitForTimeout(250);
  await p.screenshot({ path: `${out}/${name}${lang === 'sv' ? '-sv' : ''}${extra ? '-' + extra : ''}.png`, timeout: 300000 }); await x.close(); console.log(name);
}
await b.close();
