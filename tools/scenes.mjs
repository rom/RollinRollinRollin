// Screenshots for the README and the docs (docs/img).
const run = (o, t, x) => ({ go: `rrr.startRun(${JSON.stringify({ mode: 'challenge', world: 'all', diff: 'normal', rules: 'classic', mods: {}, char: 'bosse', auto: true, ...o })})`, t, ...x });
const at = (level, o, t, x) => run({ mode: 'practice', level, ...o }, t, x);
const big = { w: 1280, h: 720 }, phone = { w: 390, h: 844, touch: true }, land = { w: 844, h: 390, touch: true }, tab = { w: 820, h: 1180, touch: true }, uhd = { w: 3840, h: 2160 };
const ui = (code, x) => ({ go: code, ...big, ...x });
export default {
  cover: { w: 960, h: 600, t: 4, go: "rrr.play.mode('select'); document.querySelectorAll('.menu,.flags,.corner,.tag').forEach((e) => e.remove()); document.querySelector('.logo').style.fontSize = '122px'" },
  f0: ui("import('/js/game/story.js').then((m) => rrr.film(m.STORY[0]))", { t: 30 }),
  title: { ...big, t: 4 }, 'title-phone': { ...phone, t: 4 }, 'title-land': { ...land, t: 4 }, 'title-tab': { ...tab, t: 4 }, 'title-4k': { ...uhd, t: 4 },
  modes: ui('rrr.ui.modes()'), 'modes-phone': ui('rrr.ui.modes()', phone), rules: ui("rrr.ui.rules('challenge')"), 'rules-phone': ui("rrr.ui.rules('challenge')", phone), chars: ui("rrr.ui.chars(() => {}, () => {})", { t: 4 }), 'chars-phone': ui("rrr.ui.chars(() => {}, () => {})", { ...phone, t: 4 }), 'chars-land': ui("rrr.ui.chars(() => {}, () => {})", { ...land, t: 4 }),
  levels: ui("rrr.ui.levels('time')"), course: ui('rrr.ui.course()'), help: ui('rrr.ui.help()'), 'help-things': ui("rrr.ui.help('things')"), 'help-chars': ui("rrr.ui.help('chars')"), 'help-phone': ui("rrr.ui.help('controls')", phone), settings: ui("rrr.ui.settings('look')"), keys: ui("rrr.ui.settings('controls')"), graphics: ui("rrr.ui.settings('graphics')"), 'keys-phone': ui("rrr.ui.settings('controls')", phone), top: ui('rrr.ui.top()'),
  'play-beach': at(6, {}, 9, big), 'play-woods': at(16, { char: 'gunnar' }, 8, big), 'play-jungle': at(28, { char: 'lars' }, 9, big), 'play-sky': at(37, { char: 'greta' }, 8, big), 'play-space': at(47, { char: 'zorp' }, 9, big), 'play-abstract': at(56, { char: 'kvack' }, 9, big),
  'play-phone': at(4, {}, 9, phone), 'play-land': at(4, {}, 9, land), 'play-4k': at(11, { char: 'signe' }, 9, uhd),
  pins: ui("rrr.startParty('bowling', { players: 2, world: 'beach', auto: true, diff: 'normal', char: 'lars' })", { t: 2 }), pins2: ui("rrr.startParty('bowling', { players: 2, world: 'beach', auto: true, diff: 'normal', char: 'lars' })", { t: 5 }),
  film: ui("import('/js/game/story.js').then((m) => rrr.film(m.STORY[0]))", { t: 22 }), 'film-end': ui("import('/js/game/story.js').then((m) => rrr.film(m.STORY[6]))", { t: 14 }),
  ...Object.fromEntries([[1, 9], [1, 20], [2, 8], [2, 18], [3, 8], [3, 18], [4, 9], [4, 20], [5, 8], [5, 17], [6, 8], [6, 24]].map(([i, t]) => [`f${i}-${t}`, ui(`import('/js/game/story.js').then((m) => rrr.film(m.STORY[${i}]))`, { t, w: 960, h: 540 })])),
  goal: { ...at(6, {}, 21, big) }, dark: at(5, { mods: { dark: true } }, 8, big),
  fighting: ui("rrr.startParty('fight', { players: 2, auto: true, diff: 'normal', char: 'gunnar' })", { t: 7 }), racing: ui("rrr.startParty('race', { track: 1, auto: true, diff: 'normal', char: 'signe' })", { t: 14 }), bowling2: ui("rrr.startParty('bowling', { players: 2, world: 'jungle', auto: true, diff: 'normal', char: 'lars' })", { t: 6.2 }), gliding: ui("rrr.startParty('target', { players: 1, world: 'sky', auto: true, diff: 'normal', char: 'greta' })", { t: 6 }),
  anaglyph: { ...at(47, { char: 'zorp' }, 9, big), set: { stereo: 'anaglyph' } }, sbs: { ...at(47, { char: 'zorp' }, 9, big), set: { stereo: 'sbs' } },
};
