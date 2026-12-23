# Design and architecture

## The idea

You do not steer the ball. You tilt the world, and the ball does as it pleases.
Everything else follows from three rules:

1. **Readable at a glance.** Checkered floors show speed and slope. The goal
   has a pillar of light. The camera looks where you are going.
2. **Failing is funny and short.** Falling takes two seconds and nobody
   shouts at you.
3. **No surprises in the physics.** The same input always gives the same roll,
   on every machine.

## Overview

```
 browser                                               server (Go, one file)
┌───────────────────────────────────────────┐        ┌─────────────────────────┐
│ main.js   loop, screens, settings         │  GET   │ embedded web/static     │
│  ├ game/  lounge play run party film      │ ─────► │   gzip, ETag, CSP       │
│  │   ├ sim/     levels track physics bot  │        │ /api/config             │
│  │   ├ render/  engine stage worlds       │  JSON  │ /api/run    token       │
│  │   │          character ball fx         │ ◄────► │ /api/scores top lists   │
│  │   └ audio/   sequencer, effects        │        │ /healthz                │
│  ├ ui/    menus, HUD, help                │        │ sandbox · rate limits   │
│  └ arcade.js   the launcher               │        └───────────┬─────────────┘
└───────────────────────────────────────────┘                scores.json
```

The browser runs the whole game. The server hands out files and keeps
high scores. There is no build step for the client: the files in `web/static`
are what the browser loads.

## Simulation (`js/sim`)

Knows nothing about graphics, so it also runs in Node for tests.

- **levels.js** has the 60 levels and 3 race tracks as short lists of
  parts: `straight`, `curve`, `ramp`, `gap`, `mover`, `bumper` and so on.
- **track.js** builds a level from those parts for a given difficulty. Width,
  rails, speed of moving parts and time limit all change. It also makes the
  route used by the map, the camera and the computer players.
- **geom.js** finds the nearest point on boxes, curved ribbons, cylinders
  and other shapes. A grid keeps the search short.
- **physics.js** moves the balls in steps of 1/120 second: gravity in the
  tilted direction, rolling resistance, bounces, moving floors, balls
  hitting balls. The picture is interpolated between steps, so it is
  smooth on 60, 120 and 144 Hz screens.
- **bot.js** plays. The same computer player runs the demo, your opponents and
  `tools/solve-all.sh`, which checks that every level can be finished on every
  difficulty.

| Difficulty | Width | Rails | Obstacle speed | Time | Lives | Score |
|---|---|---|---|---|---|---|
| Super easy | 150% | everywhere | 60% | ×2 | 9 | ×0.5 |
| Easy | 122% | more | 80% | ×1.5 | 5 | ×0.75 |
| Normal | 100% | as designed | 100% | ×1 | 3 | ×1 |
| Hard | 88% | as designed | 112% | ×0.85 | 3 | ×1.5 |
| Super hard | 78% | fewer | 122% | ×0.75 | 2 | ×2 |
| Insane | 68% | fewer | 132% | ×0.65 | 1 | ×3 |

## Characters (`tools/bake`, `js/render/character.js`)

The eight characters are **sculpted in code** as signed distance fields:
soft shapes that melt into each other, with separate layers for eyes, teeth,
cloth, glasses, antlers and so on. `tools/bake` turns them into meshes with
bone weights, colours and baked shading, in a full and a light version. The
result is in `assets/chars/*.bin`.

In the game each character has a skeleton and is animated by rules instead
of recordings: walking that follows the real speed of the ball, balancing,
panic, falling, cheering, sulking, sleeping. Blinking, gaze and mouth
work on their own, so lips move with the subtitles. Fur is drawn as thin
shells on the higher quality settings.

To change a character, edit `tools/bake/characters.mjs` and run:

```bash
node tools/bake/bake.mjs bosse
```

## Pictures (`js/render`)

Three.js draws with WebGL 2. **engine.js** has light, shadows, bloom and
colour grading, the anaglyph and side-by-side 3D views, and automatic quality:
when frames take too long the resolution and effects step down.
**worlds.js** builds the surroundings of the six worlds from a seed, so each
level has its own beach. **stage.js** makes the course itself. **themes.js** has
their colours and light.

## Films (`game/film.js`, `game/story.js`)

Seven films, played by the same characters in the same engine. A film is a list
of shots: who stands where, what they do, where the camera moves and which
line is said, in both languages. All can be skipped.

## Sound (`js/audio/audio.js`)

No sound files at all. Music and effects are made by Web Audio when needed. Each
world has its style, and every level gets its own tempo, key and melody from
its number. The rolling sound follows speed and surface, and the
characters talk in a babble with their own pitch.

## Texts (`js/i18n.js`, `js/ui/helptext.js`)

Every text is a pair, `['English', 'Svenska']`. A test checks that no text is
missing. To add a language, add a third value to each pair and a flag in
`icons.js`.

## Server (`cmd`, `internal`)

| Package | Does |
|---|---|
| `config` | Defaults, then file, then `RRR_*` variables, then flags |
| `server` | Files, headers, API, limits, TLS with reload |
| `scores` | The lists, checked and written atomically to one JSON file |
| `game` | The facts about modes and difficulties that the checks need |
| `sandbox` | Landlock, seccomp, capabilities; see [SECURITY.md](SECURITY.md) |

### API

| Call | Answer |
|---|---|
| `GET /healthz` | `200` when ready |
| `GET /api/config` | Title, difficulties and defaults for new players |
| `GET /api/scores?mode=&difficulty=&level=` | One list. `difficulty=all` gives the best of all points modes |
| `POST /api/run` | `{mode, difficulty}` → a signed token with the start time |
| `POST /api/scores` | `{name, score, mode, difficulty, level, ms, character, rules, token}` → rank |

The score is worked out in the browser, so a determined cheater can cheat a
little. The token and the checks keep the impossible out.

## Tests

| Command | Checks |
|---|---|
| `make test` | Go tests, and the simulation, texts and level tests in Node |
| `make solve` | The computer finishes every level and race on all difficulties |
| `node tools/pictures.mjs URL DIR title chars` | Takes pictures of the named screens; needs Playwright |

## Thanks

- The feeling comes from *Super Monkey Ball* (Amusement Vision, 2001). This is a
  fan's homage: no code, graphics, names or music from it are used.
- The server, scripts and hardening are adapted from
  [Mad-marbels](https://github.com/rom/Mad-marbels).
- [Three.js](https://threejs.org) (MIT), the fonts Lilita One and Baloo 2 (OFL).
  The licences are next to the files. `tools/vendor.sh` fetches them again.
