# RollinRollinRollin

**Monkeys. Marbles. Missing buns.**

![Title screen](docs/img/title.webp)

Baron von Knäcke, a badger with a crispbread empire, has stolen every cinnamon
bun in the world. Seven animals (one of them from space) climb into glass
balls to get them back. You do not steer the ball: you tilt the world, and
the ball does what balls do.

A 3D game for the web browser in the spirit of *Super Monkey Ball*, on phones,
tablets, computers and very large TVs. In English and Swedish
(pick a flag in the top right corner).
🇸🇪 *Finns på svenska: klicka på flaggan.*

## Start

You need [Go](https://go.dev) 1.24 or later.

```bash
make build
```

```bash
bin/rollinrollinrollin -port 8080
```

Open <http://localhost:8080>. That is all: one program, no database, no internet
connection needed.

## What is in it

- **60 levels** in six worlds: beach, woods, jungle, sky, space and a place that
  is best described as *checkered*
- **8 characters**, sculpted, furred and animated, all with opinions
- **7 films** between the worlds
- **9 ways to play**: story, challenge, practice, time attack against your own
  ghost, bun hunt, racing, bowling, gliding and boxing, for up to 4 players
- **5 rule sets, 7 mutators and 6 difficulties**, from Super easy to Insane
- **Music for every level** and sound effects, all generated, no sound files
- **Top 10** for every mode and difficulty
- **Demo mode**, where the computer shows off
- **Built-in handbook**: rules, variants, controls, characters and tips
- **Settings** for keys, colours, six themes, cameras, graphics and sound
- **Real 3D** with red/cyan glasses, or side by side for TVs and headsets
- Keyboard, gamepad, touch and tilting the phone

| | |
|---|---|
| ![Beach](docs/img/play-beach.webp) Beach | ![Woods, in Swedish](docs/img/play-woods-sv.webp) Woods, in Swedish |
| ![Jungle](docs/img/play-jungle.webp) Jungle | ![Sky](docs/img/play-sky.webp) Sky |
| ![Space](docs/img/play-space.webp) Space | ![Abstract](docs/img/play-abstract.webp) Abstract |

### The cast

![Character selection](docs/img/chars.webp)

### The films

| | |
|---|---|
| ![The opening](docs/img/film.webp) | ![Greta has wrestled bigger biscuits](docs/img/f5-17.webp) |

### The party games

| | |
|---|---|
| ![Racing](docs/img/racing.webp) Bun Run Race | ![Bowling](docs/img/pins.webp) Ten-Pin Fika |
| ![Gliding](docs/img/gliding.webp) Glide & Splat | ![Boxing](docs/img/fighting.webp) Bumper Brawl |

### Menus and help

| | |
|---|---|
| ![Modes](docs/img/modes.webp) | ![Rules, difficulty and mutators](docs/img/rules.webp) |
| ![Settings in Swedish](docs/img/settings-sv.webp) | ![Help](docs/img/help.webp) |

### On a phone

<img src="docs/img/title-phone.webp" width="240" alt="Title screen on a phone"> <img src="docs/img/play-phone.webp" width="240" alt="Playing on a phone">

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Tilt | Arrows / WASD | Left stick | Drag, or tilt the phone |
| Jump, punch, bowl | Space | A | Button |
| Camera | C | Y | |
| Restart level | R | X | Pause menu |
| Pause | Esc | Start | Button |

## Options

The port and some forty other things can be set on the command line, with
environment variables or in a configuration file:

```bash
bin/rollinrollinrollin -port 9000 -language sv -theme midnight -difficulty easy
```

```bash
bin/rollinrollinrollin -config configs/config.example.json
```

`-h` lists them all, and so does [docs/USAGE.md](docs/USAGE.md).

## HTTPS, servers and hardening

- `scripts/gen-selfsigned.sh` makes a certificate for home use.
- `scripts/letsencrypt.sh` gets one from Let's Encrypt and keeps it renewed.
- `scripts/install.sh` installs a locked-down systemd service.
- The server confines itself with **Landlock**, **seccomp** and dropped
  **capabilities**. Profiles for **SELinux** and **AppArmor**, a container and an nginx
  example are in `deploy/`.

## Arcade launcher

The game fits into the [Arcade launcher](https://github.com/rom/arcadelauncher):
it starts in the launcher's language, reports high scores and has a way
back to the arcade in its menus. `scripts/arcade-register.sh` adds it; see
[docs/INSTALL.md](docs/INSTALL.md#arcade-launcher).

## Documentation

| | |
|---|---|
| [Installation](docs/INSTALL.md) | Building, service, HTTPS, proxy, Docker, arcade |
| [Usage](docs/USAGE.md) | Playing, rules, every option |
| [Design and architecture](docs/DESIGN.md) | How it works, and how to change it |
| [Security](docs/SECURITY.md) | Threats, the layers of protection, checklist |

## Licence

[GPL v3](LICENSE). Three.js is MIT and the fonts are OFL; their licences are next to
the files. Not affiliated with SEGA. No code, graphics or music from any
other game is used. No buns were harmed permanently.
