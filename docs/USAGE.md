# Playing and configuring

Everything about playing is also in the game under **Help**, in English and
Swedish. This page repeats the most important parts and adds what the person
running the server needs.

## Controls

| | Keyboard | Gamepad | Phone or tablet |
|---|---|---|---|
| Tilt the world | Arrows or WASD | Left stick or d-pad | Drag a finger anywhere, or tilt the device |
| Jump, punch, bowl, open the ball | Space or right Shift | A | Button at the bottom right |
| Change camera | C or Tab | Y | |
| Restart the level | R or Backspace | X | Pause menu |
| Pause | Esc or P | Start | Button at the top right |

All keys can be changed in Settings → Controls. In *Bumper Brawl* for two,
player 1 uses the arrows and Space, player 2 uses WASD and C.

## Language

Click a flag in the top right corner of any menu, or go to Settings → Game.
Until then the game follows the language of the browser.

## Ways to play

| Mode | What it is |
|---|---|
| Story | 60 levels in six worlds, seven films, endless tries |
| Challenge | The classic: limited lives, a clock and a Top 10 |
| Practice | Any level, no pressure |
| Time attack | One level, one clock, and your own ghost to beat |
| Bun hunt | The goal stays shut until you have every bun |
| Bun Run Race | Six balls, three tracks |
| Ten-Pin Fika | Bowling with yourself as the ball, 1–4 players |
| Glide & Splat | Open the ball, glide and land on the target, 1–4 players |
| Bumper Brawl | Boxing gloves on springs, 1–2 players |

| Rules | |
|---|---|
| Classic | Only tilting |
| Deluxe | Classic plus a jump button |
| Zen | No clock, no lives |
| Sudden death | One life, double score |
| Arcade ’01 | Exactly 60 seconds per level, no extra lives |

**Mutators** can be combined: Mirror, Moon gravity, Buttered floor, Bouncy, Too
much coffee, Big head and Lights out.

| Difficulty | Width | Rails | Obstacle speed | Time | Lives | Score |
|---|---|---|---|---|---|---|
| Super easy | 150% | everywhere | 60% | ×2 | 9 | ×0.5 |
| Easy | 122% | more | 80% | ×1.5 | 5 | ×0.75 |
| Normal | 100% | as designed | 100% | ×1 | 3 | ×1 |
| Hard | 88% | as designed | 112% | ×0.85 | 3 | ×1.5 |
| Super hard | 78% | fewer | 122% | ×0.75 | 2 | ×2 |
| Insane | 68% | fewer | 132% | ×0.65 | 1 | ×3 |

## Score and Top 10

A bun gives 100 points. At the goal you also get 100 points for each
second left (double if more than half the time is left), 5,000 for finding every
bun, and 5,000 for each level that a green or red goal skips. All of it is
multiplied by rules, difficulty and mutators. Each mode has a Top 10 for each
difficulty; Time attack and racing have one for each level or track as well.

## Demo

The title screen starts the demo by itself after 40 seconds, or press **Demo**.
The computer plays random levels until you touch something.

## Settings

- **Game**: language, camera, camera speed, field of view, visible tilt, map, text size, demo
- **Controls**: every key, sensitivity, inverted axes, finger or tilt steering
- **Look**: six themes, accent colour, the colours of your ball
- **Graphics**: quality from Low to Ultra, and 3D for red/cyan glasses or
  side-by-side TVs and headsets (menus and numbers stay flat)
- **Sound**: volume for music, effects and voices

They are kept in the browser. If the game is slow, leave quality on Auto or
choose Low.

## The server

Options come from four places. Later ones win: built-in defaults, the
configuration file, environment variables, the command line.

```bash
bin/rollinrollinrollin -config configs/config.example.json -port 9000
```

Check a configuration without starting:

```bash
bin/rollinrollinrollin -config my.json -check-config
```

See what is in effect, in the format of a configuration file:

```bash
bin/rollinrollinrollin -port 9000 -print-config
```

| Flag | Meaning | Default |
|---|---|---|
| `-access-log` | Log every HTTP request | `false` |
| `-check-config` | Validate the configuration and exit |  |
| `-config` | JSON configuration file |  |
| `-data-dir` | Directory for the high score lists | `data` |
| `-demo-after` | Seconds idle on the title screen before the demo plays (0 = off) | `40` |
| `-difficulties` | Comma separated difficulties offered (default: all) |  |
| `-difficulty` | Difficulty preselected in the menu | `normal` |
| `-drop-caps` | Drop all Linux capabilities | `true` |
| `-frame-ancestors` | Comma separated origins allowed to embed the game in a frame (e.g. an arcade launcher) |  |
| `-group` | Group to drop to (default: the user's primary group) |  |
| `-http-redirect-port` | With TLS: also listen on this port and redirect HTTP to HTTPS (0 = off) | `0` |
| `-idle-timeout` | HTTP keep-alive idle timeout | `2m0s` |
| `-landlock` | Restrict file system and network access with Landlock | `true` |
| `-language` | Language for browsers that prefer neither English nor Swedish: en, sv or empty (English) |  |
| `-listen` | IP address to listen on (0.0.0.0, ::, 127.0.0.1, ...) | `0.0.0.0` |
| `-log-format` | Text or json | `text` |
| `-log-level` | Debug, info, warn or error | `info` |
| `-max-conns-per-ip` | Simultaneous connections allowed per client address (0 = unlimited) | `64` |
| `-music-volume` | Default music volume 0..1 | `0.6` |
| `-no-new-privs` | Set PR_SET_NO_NEW_PRIVS | `true` |
| `-port` | TCP port of the game server | `8080` |
| `-print-config` | Print the effective configuration as JSON and exit |  |
| `-public-url` | Public base URL (used for redirects and logs), e.g. https://rollin.example.com |  |
| `-quality` | Default graphics quality: auto, low, medium, high or ultra | `auto` |
| `-rate-burst` | API request burst per client | `40` |
| `-rate-limit` | API requests per minute and client | `120` |
| `-read-timeout` | HTTP read timeout | `10s` |
| `-sandbox` | Enable the in-process sandbox (master switch) | `true` |
| `-scores-per-list` | Entries kept per high score list | `10` |
| `-seccomp` | Install the seccomp system call filter | `true` |
| `-sfx-volume` | Default sound effect volume 0..1 | `0.8` |
| `-theme` | Default theme: candy, midnight, nordic, retro, jungle or contrast | `candy` |
| `-title` | Title shown in the browser | `RollinRollinRollin` |
| `-tls-cert` | TLS certificate chain (PEM); enables HTTPS together with -tls-key |  |
| `-tls-key` | TLS private key (PEM) |  |
| `-trust-proxy-headers` | Trust X-Forwarded-For/-Proto from any peer (behind a reverse proxy only) | `false` |
| `-trusted-proxies` | Comma separated CIDRs whose X-Forwarded-For is trusted |  |
| `-user` | When started as root: drop privileges to this user after binding the port |  |
| `-version` | Print the version and exit |  |
| `-write-timeout` | HTTP write timeout | `30s` |

`-p` and `-c` are short for `-port` and `-config`. The environment variable for a flag is `RRR_` and its name in capitals, for
example `RRR_DATA_DIR`. [config.example.json](../configs/config.example.json)
shows the names used in the file.

`SIGHUP` loads a new certificate. `SIGTERM` lets current requests finish and
then stops.

## High scores

They are in `scores.json` in the data directory. To clear them, stop the server
and remove the file. To back them up, copy it.
