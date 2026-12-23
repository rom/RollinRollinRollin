// The 60 courses: six worlds of ten. Every course is a small program for the
// construction kit in track.js. Titles are [English, Swedish].
import { Track, DIFFS } from './track.js';

export const WORLDS = ['beach', 'woods', 'jungle', 'sky', 'space', 'abstract'];

const T = (sec, en, sv, build, o = {}) => ({ sec, en, sv, build, ...o });
export const LEVELS = [
  // ---------------------------------------------------------------- beach
  T(60, 'Baby Steps in Flip-Flops', 'Babysteg i badtofflor', (b) => b.start().go(14, { buns: 5 }).goal()),
  T(60, 'Turn Left at the Seagull', 'Sväng vänster vid måsen', (b) => b.start().go(8, { buns: 3 }).turn(-90, 7, { buns: 4 }).go(8, { buns: 3 }).goal()),
  T(60, 'Sandal Slalom', 'Sandalslalom', (b) => b.start().go(4).zig(2, 9, 45, { buns: 3 }).go(4).goal()),
  T(60, 'Beach Bumps', 'Strandgupp', (b) => b.start().go(4).wave(18, 1.1, 3, { buns: 6 }).turn(90, 7).ramp(8, 1.5, { buns: 2 }).go(3).goal()),
  T(60, 'The Ferry to Fika', 'Färjan till fikat', (b) => b.start().go(6, { buns: 2 }).ferry(11, { l: 5 }).go(6, { buns: 3 }).turn(60, 8).go(4).goal()),
  T(60, 'Lifeguard Off Duty', 'Badvakten har lunch', (b) => b.start().go(6).narrow(9, 2.2, { buns: 4 }).go(3).narrow(9, 1.7, { buns: 4 }).go(4).goal()),
  T(60, 'Spin the Parasol', 'Snurra parasollet', (b) => b.start().go(5).spinDisc(5, { buns: 6 }).go(5, { buns: 2 }).spinDisc(4, { dir: -1, T: 7, buns: 4 }).go(4).goal()),
  T(60, 'Wave Machine', 'Vågmaskinen', (b) => b.start().go(3).pipe(14, { buns: 5 }).pipe(16, { amp: 1.4, n: 2, buns: 6 }).go(4).slider(5, { amp: 2.5, T: 6 }).go(4).goal()),
  T(75, 'Beach Ball Bingo', 'Badbollsbingo', (b) => b.start().go(3).bumpers(['ooooo', 'B.B.B', '.o.o.', '.B.B.', 'o.o.o', 'B.B.B', '..o..']).go(4).spring(7, 0).go(5).goal()),
  T(75, 'Sunset Superslide', 'Solnedgångsrutschen', (b) => b.start().go(5).ramp(16, -5, { buns: 6 }).turn(120, 10, { bank: 22, dy: -2, buns: 6 }).ramp(12, -3, { buns: 3 }).boost(11).go(10, { buns: 3 }).goal('blue')
    .branch((q) => { q.go(5, { w: 1.4 }); q.goal('green', 4, 4); }, -4, 3, 90)),
  // ---------------------------------------------------------------- woods
  T(60, 'Mind the Moose', 'Se upp för älgen', (b) => b.start().go(6, { buns: 2 }).hammers(1, { T: 4 }).go(4, { buns: 2 }).turn(-70, 8).go(5).goal()),
  T(60, 'Log Ride', 'Stockåkning', (b) => b.start().go(5).log(8, { r: 1.9, T: 18, buns: 4 }).go(4).turn(45, 7).log(9, { r: 1.7, dir: -1, buns: 4 }).go(4).goal()),
  T(60, 'Mushroom Picking', 'Kantarellplockning', (b) => b.start().go(3).tiles(['..#..', '.o#o.', '##.##', 'o#.#o', '.###.', '..O..']).go(3).goal()),
  T(75, 'Allemansrätten', 'Allemansrätten', (b) => b.start().turn(90, 6, { buns: 3 }).ramp(8, 1.5).turn(-90, 6, { buns: 3 }).narrow(8, 2, { buns: 3 }).turn(-90, 6).ramp(8, -1.5).turn(90, 6, { buns: 3 }).goal()),
  T(60, 'Crispbread Press', 'Knäckebrödspressen', (b) => b.start().go(5).presses(2, { T: 4 }).go(4, { buns: 3 }).goal()),
  T(75, 'Ice on the Lake', 'Is på sjön', (b) => b.start().go(4).ice(12, { w: 6, rail: 'LR', buns: 4 }).turn(60, 9, { mat: 'ice', w: 6, rail: 'LR', v: 3.6 }).ice(8, { w: 5, buns: 3 }).go(4).goal()),
  T(75, 'Lumberjack Lounge', 'Timmerhuggarens vila', (b) => b.start().go(4).pushers(3, { T: 4.4 }).go(4, { buns: 3 }).turn(90, 6).pushers(2, { T: 3.8 }).go(3).goal()),
  T(75, 'Troll Bridge', 'Trollbron', (b) => b.start().go(4).narrow(10, 1.6, { buns: 4 }).rocker(8, { amp: 10, buns: 3 }).narrow(8, 1.5, { buns: 3 }).rocker(7, { amp: 14, T: 4.4 }).go(3).goal()),
  T(75, 'Midsummer Merry-go-round', 'Midsommarkarusellen', (b) => b.start().go(4).spinner(5, { T: 6, buns: 8 }).go(5).spinner(5, { T: 5, dir: -1, buns: 8 }).go(4).goal()),
  T(90, 'Over the River and Through the IKEA', 'Vilse i möbelvaruhuset', (b) => b.start().go(3).tiles(['..o..', '###W#', '#W##o', '##W##', 'W###W', '##W#O', 'o###.', '..#..']).turn(90, 6).log(8, { buns: 3 }).go(3).ferry(10).go(3).goal()),
  // ---------------------------------------------------------------- jungle
  T(75, 'Welcome to the Bungle', 'Djungelfeber', (b) => b.start().go(4).turn(60, 7, { buns: 3 }).ramp(7, 2).turn(-120, 7, { buns: 5 }).ramp(8, -2, { buns: 2 }).turn(60, 7).go(3).goal()),
  T(60, 'Vine Swing', 'Liansving', (b) => b.start().go(4).hammers(3, { T: 3.8, buns: 3 }).go(4, { buns: 3 }).goal()),
  T(60, 'Crumbling Temple', 'Templet som smular', (b) => b.start().go(3).tiles(['.c.', '.c.', 'cco', 'c..', 'cc.', '.c.', '.c.']).go(4, { buns: 2 }).tiles(['ccc', 'c.c', 'cOc', '.c.']).go(3).goal()),
  T(75, 'Snake, Rattle & Roll', 'Orm i paradiset', (b) => b.start().go(3).pipe(8).seg({ len: 14, turn: 90, pipe: true, w: 6, buns: 5 }).seg({ len: 14, turn: -90, pipe: true, w: 6, buns: 5 }).seg({ len: 14, turn: -90, pipe: true, w: 5, buns: 5 }).go(4).goal()),
  T(75, 'Jump, Jiggle, Jungle', 'Studs i snåren', (b) => b.start().go(4).spring(8, 1).go(6, { buns: 2 }).spring(9, 0).go(6, { buns: 2 }).turn(90, 6).spring(8, -2).go(6).goal()),
  T(75, 'Porridge Swamp', 'Grötträsket', (b) => b.start().go(4).sticky(8, { w: 6, buns: 4 }).narrow(8, 2).sticky(6, { w: 4, buns: 2 }).turn(-90, 6).presses(2, { T: 3.6 }).go(3).goal()),
  T(75, 'Toucan Play That Game', 'Tukan spela det spelet', (b) => b.start().go(4).slider(5, { amp: 3, T: 5.5, buns: 2 }).go(4, { buns: 2 }).slider(5, { amp: 3, T: 5, ph: 0.4, buns: 2 }).turn(80, 7, { buns: 3 }).lift(5, 3).go(4).goal()),
  T(90, 'Lost Fika Ruins', 'Den försvunna fikans ruiner', (b) => b.start().go(3).bowl(6, 1.8, { drop: 4 }).go(5, { buns: 3 }).turn(90, 7).hammers(2, { T: 3.4 }).go(4).goal()),
  T(90, 'Waterfall Whoops', 'Vattenfallet, hoppsan', (b) => b.start().ramp(14, -4, { buns: 4 }).stairs(4, -0.6).turn(90, 6).wave(14, 1.2, 2, { buns: 4 }).kicker(7, { v: 12 }).go(8, { buns: 3 }).goal()),
  T(90, 'King of the Swingers', 'Apornas konung', (b) => b.start().go(4).narrow(6, 1.6, { buns: 3 }).hammers(2, { T: 3 }).turn(90, 6, { buns: 3 }).log(8, { r: 1.7, T: 12 }).turn(-90, 6).pushers(2, { T: 3.4 }).spinner(5, { T: 4.8, buns: 8 }).go(3).goal()
    ),
  // ---------------------------------------------------------------- sky
  T(75, 'Head in the Clouds', 'Huvudet bland molnen', (b) => b.start().ramp(10, 2.5, { buns: 3 }).turn(180, 7, { dy: 2, buns: 6 }).ramp(8, 1.5).go(4).goal()),
  T(75, 'Fan Club', 'Fläktklubben', (b) => b.start().go(4).wind(9, 2.4, { w: 5, buns: 3 }).go(4).wind(9, 2.6, { w: 5, side: -1, buns: 3 }).go(4).goal()),
  T(75, 'Balloon Ferry Company', 'Ballongrederiet', (b) => b.start().go(4).ferry(10, { dy: 2 }).go(4, { buns: 3 }).ferry(12, { dy: -1, T: 9 }).turn(-90, 6, { buns: 3 }).ferry(9, { dy: 3 }).go(4).goal()),
  T(75, 'Trampoline Trampoline', 'Studsmattans studsmatta', (b) => b.start().go(4).spring(8, 2).go(7).spring(8, 2).go(7).spring(8, 2).go(7).spring(8, -4).go(6).goal()),
  T(90, 'Stairway to Seven', 'Trappan till sjuan', (b) => b.start().go(3).stairs(6, -0.5, 3, { buns: 1 }).turn(180, 6, { buns: 4 }).narrow(10, 1.8, { buns: 4 }).stairs(4, -0.7, 2.6).go(4).goal()),
  T(75, 'Air Traffic Lack of Control', 'Flygledarens semester', (b) => b.start().go(4).slider(5, { amp: 2.4, T: 5.5 }).slider(5, { amp: 2.4, T: 5.5, ph: 0.5 }).slider(5, { axis: 'y', amp: 1, T: 5 }).go(4, { buns: 3 }).goal()),
  T(90, 'Loose Screws Airlines', 'Skruv Lös Airlines', (b) => b.start().go(4).spinner(5, { T: 4.6, arms: 3, buns: 8 }).go(4).spinDisc(5, { T: 6, buns: 6 }).go(4).spinner(5, { T: 4.4, arms: 2, dir: -1 }).go(3).goal()),
  T(90, 'Weather or Not', 'Vindstilla? Knappast', (b) => b.start().go(4).narrow(8, 2.4, { buns: 3 }).wind(8, 3, { w: 4, T: 5, buns: 2 }).turn(90, 7).wind(10, 3, { w: 4, T: 4, side: -1, buns: 3 }).rocker(8, { amp: 12 }).go(4).goal()),
  T(90, 'Cloud Nine and Three Quarters', 'Moln nio och trekvart', (b) => b.start().go(3).tiles(['ccc', 'c.c', 'cOc', '.c.']).go(3).ferry(10, { dy: 2 }).turn(-90, 6, { buns: 3 }).hammers(2, { T: 3 }).spring(9, 1).go(6).goal()),
  T(100, 'The Long Way Down', 'Den långa vägen ner', (b) => b.start().seg({ len: 44, turn: 540, dy: -10, bank: 14, w: 5, v: 4.6, buns: 14 }).go(4).kicker(8, { v: 13 }).go(14, { buns: 3 }).goal()),
  // ---------------------------------------------------------------- space
  T(75, 'One Small Roll for Moose', 'Ett litet rull för en älg', (b) => b.start().go(5).spring(12, 2).go(6, { buns: 3 }).turn(90, 7).spring(12, 0).go(7).goal(), { g: 0.55 }),
  T(75, 'Orbital Fika Station', 'Rymdstation Fika', (b) => b.start().go(4).spinDisc(6, { T: 12, hole: 1.8, buns: 6 }).go(4, { buns: 2 }).spinDisc(6, { T: 10, hole: 1.8, dir: -1, buns: 6 }).go(4).goal()),
  T(75, 'Conveyor of Doom-ish', 'Det ganska onda bandet', (b) => b.start().go(4).belt(9, -2.6, { w: 4, buns: 3 }).go(3).belt(9, 3, { w: 3.2, buns: 3 }).turn(-90, 6).belt(8, -3, { w: 3 }).go(3).goal()),
  T(75, 'Beam Me Up, Snotty', 'Stråla upp mig, Snorre', (b) => b.start().go(6, { buns: 2 }).teleport(14, 6, 3, 90).go(8, { buns: 3 }).teleport(10, -8, -5, -90).narrow(8, 1.8, { buns: 3 }).go(4).goal()),
  T(75, 'Asteroid Belt (No Trousers)', 'Asteroidbältet utan byxor', (b) => b.start().go(3).bumpers(['.o.o.', 'B.B.B', 'o.B.o', 'B...B', '.oBo.', 'B...B', '.B.B.', '..o..']).go(3).hammers(2, { T: 2.9 }).go(4).goal()),
  T(90, 'Black Hole Sundae', 'Svart hål med strössel', (b) => b.start().go(3).bowl(7, 2.6, { drop: 5 }).go(6, { buns: 3 }).bowl(6, 2.2, { drop: 5 }).turn(60, 7).narrow(8, 1.6, { buns: 4 }).go(3).goal()),
  T(90, 'Lost Sock Nebula', 'De borttappade strumpornas nebulosa', (b) => b.start().go(3).ice(9, { w: 5, buns: 3 }).slider(5, { amp: 3, T: 5 }).go(4).turn(90, 7, { mat: 'ice', w: 5.5, v: 3.2, buns: 3 }).go(4).lift(5, 4).go(4).goal()),
  T(90, 'Rocket Surgery', 'Raketkirurgi', (b) => b.start().go(3).kicker(10, { v: 14 }).go(12, { buns: 3 }).turn(180, 9, { bank: 20, buns: 5 }).kicker(12, { v: 15 }).go(14, { buns: 3 }).goal()),
  T(90, 'Zero-G Squeeze', 'Tyngdlöst trångmål', (b) => b.start().go(3).presses(3, { T: 3 }).go(3).pushers(3, { T: 3.2 }).turn(-90, 6, { buns: 3 }).narrow(8, 1.4, { buns: 4 }).go(3).goal()),
  T(110, 'Are We There Yet?', 'Är vi framme snart?', (b) => b.start().go(3).belt(8, -2.5, { w: 3.5 }).spinner(5, { T: 4.4, arms: 3 }).go(2).turn(90, 6, { buns: 3 }).ferry(12, { dy: 3 }).go(4).teleport(12, 0, 2).go(5).log(9, { r: 1.7, T: 11, buns: 4 }).go(3).goal()),
  // ---------------------------------------------------------------- abstract
  T(75, 'Modern Art, Do Not Touch', 'Modern konst, rör ej', (b) => b.start().go(3).tiles(['..o..', '.##..', '##...', 'o#o..', '.###.', '..##o', '...#.', '..##.', '..#..'], { s: 1.9 }).go(3).goal()),
  T(75, 'Wobble Theory', 'Vingelteori', (b) => b.start().go(3).rocker(7, { amp: 16, T: 4.2, buns: 3 }).rocker(7, { amp: 18, T: 3.8, buns: 3 }).rocker(7, { amp: 16, T: 3.6, buns: 3 }).go(4).goal()),
  T(90, 'Synchronised Panic', 'Synkroniserad panik', (b) => b.start().go(3).hammers(5, { gap: 4.2, T: 3 }).go(3, { buns: 3 }).goal()),
  T(90, 'The Floor Is a Suggestion', 'Golvet är ett förslag', (b) => b.start().go(3).tiles(['.c.', 'ccc', 'c.c', 'c.c', 'cOc', '.c.', '.c.', 'cc.', 'c..', 'cc.', '.c.'], { s: 1.9 }).go(3).goal()),
  T(90, 'Thread the Noodle', 'Nudeln genom nålsögat', (b) => b.start().go(3).zig(2, 7, 60, { w: 1.7, buns: 3 }).go(3).seg({ len: 18, turn: 270, w: 1.6, dy: 3, buns: 6 }).go(4).goal()),
  T(90, 'Ctrl+Alt+Defeat', 'Ctrl+Alt+Deprimerad', (b) => b.start().go(3).teleport(8, 11, 0, 180).go(4).pushers(2, { T: 3 }).go(3).teleport(8, 8, 4, 90).go(4, { buns: 2 }).presses(2, { T: 3 }).go(3).goal()),
  T(90, 'Escher Called, He Wants His Stairs', 'Escher ringde om trapporna', (b) => b.start().go(2).stairs(4, -0.6, 2.8, { w: 4 }).turn(-90, 5, { buns: 2 }).lift(5, 5).turn(-90, 5, { buns: 2 }).stairs(4, -0.6, 2.8, { w: 4 }).turn(-90, 5).lift(5, 5).go(3).goal()),
  T(90, 'Pinball Therapy', 'Flipperterapi', (b) => b.start().go(2).bumpers(['..o..', 'B.B.B', '.BoB.', 'B...B', '.B.B.', 'o.B.o', 'B...B', '.o.o.']).spinner(5, { T: 4, arms: 4, buns: 8 }).bumpers(['..o..', '.B.B.', 'B.o.B', '..B..']).go(3).goal()),
  T(100, 'Everything, Everywhere, All Wobbly', 'Allt, överallt, på en gång-ung', (b) => b.start().go(3).slider(4.5, { amp: 3, T: 4.4 }).rocker(7, { amp: 14, T: 4 }).spinDisc(4.5, { T: 5 }).go(3).hammers(2, { T: 2.8 }).log(8, { r: 1.6, T: 10 }).go(4).goal()),
  T(140, 'The Baron’s Last Crumb', 'Baronens sista smula', (b) => b.start().go(3).presses(2, { T: 3 }).turn(90, 6, { buns: 3 }).spinner(5, { T: 4.2, arms: 3, buns: 8 }).go(4).ferry(11, { dy: 3 }).go(3).tiles(['.c.', 'cOc', '.c.']).turn(-90, 6).pushers(2, { T: 3 }).narrow(8, 1.4, { buns: 4 }).spring(9, 1).go(9).hammers(2, { T: 2.8 }).go(4).goal('red')),
].map((l, i) => ({ ...l, id: i + 1, world: WORLDS[Math.floor(i / 10)], n: (i % 10) + 1 }));

// Long tracks for the race party game.
export const RACES = [
  T(180, 'Buns of Steel Speedway', 'Bullar av stål', (b) => b.start(9, 10).go(14, { w: 9, rail: 'LR' }).turn(90, 14, { w: 8, bank: 16, rail: 'LR' }).boost(14, { w: 8 }).wave(24, 1.4, 3, { w: 8, rail: 'LR', v: 8 }).turn(120, 13, { w: 8, bank: 18, rail: 'LR' }).ramp(20, 3, { w: 8, rail: 'LR' }).turn(-90, 14, { w: 8, bank: 14, rail: 'LR' }).ramp(24, -5, { w: 8, rail: 'LR' }).boost(15, { w: 8 }).turn(-120, 14, { w: 8, bank: 20, rail: 'LR' }).go(24, { w: 8, rail: 'LR' }).goal('blue', 8, 9), { world: 'beach' }),
  T(180, 'Pine Needle Grand Prix', 'Granbarrens Grand Prix', (b) => b.start(9, 10).go(10, { w: 8, rail: 'LR' }).zig(3, 14, 50, { w: 7, rail: 'LR' }).pipe(26, { w: 9, dy: -3 }).seg({ len: 30, turn: 150, pipe: true, w: 9 }).boost(14, { w: 7 }).ramp(18, 7, { w: 7, rail: 'LR' }).turn(180, 13, { w: 8, bank: 18, rail: 'LR' }).ramp(22, -1, { w: 7, rail: 'LR' }).go(16, { w: 8, rail: 'LR' }).goal('blue', 8, 9), { world: 'woods' }),
  T(180, 'Milky Way or the Highway', 'Vintergatan nästa', (b) => b.start(9, 10).boost(15, { w: 8 }).go(18, { w: 8, rail: 'LR' }).turn(270, 13, { w: 8, bank: 20, dy: -7, rail: 'LR' }).wave(26, 1.8, 3, { w: 8, rail: 'LR', v: 8 }).turn(-180, 13, { w: 8, bank: 20, rail: 'LR' }).boost(16, { w: 8 }).go(20, { w: 8, rail: 'LR' }).pipe(30, { w: 10 }).turn(-90, 14, { w: 8, bank: 12, rail: 'LR' }).go(14, { w: 8, rail: 'LR' }).goal('blue', 8, 9), { world: 'space' }),
].map((l, i) => ({ ...l, id: 'race' + (i + 1), race: true }));

const cache = new Map();
export function buildLevel(def, diff = 'normal', opts = {}) {
  const key = [def.id, diff, !!opts.mirror].join();
  if (cache.has(key)) return cache.get(key);
  const b = new Track(diff, { mirror: opts.mirror, seed: def.id });
  def.build(b); b.finish();
  const lv = {
    id: def.id, def, diff, world: def.world, stat: b.stat, movers: b.movers, triggers: b.triggers, buns: b.buns, goals: b.goals,
    route: b.route, decor: b.decor, start: { p: b.startP, yaw: b.startYaw }, killY: b.killY, gravity: def.g || 1,
    time: Math.round(def.sec * DIFFS[diff].time),
  };
  if (cache.size > 6) cache.delete(cache.keys().next().value);
  cache.set(key, lv);
  return lv;
}
