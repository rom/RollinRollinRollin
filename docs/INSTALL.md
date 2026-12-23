# Installation

RollinRollinRollin is **one program file**. The web pages, 3D models, music and
fonts are inside it. It needs no database and no internet connection.

- [Build](#build) · [Try it](#try-it) · [Linux service](#linux-service) ·
  [HTTPS](#https) · [Reverse proxy](#reverse-proxy) · [Docker](#docker) ·
  [Arcade launcher](#arcade-launcher) · [Upgrade and remove](#upgrade-and-remove)

## Build

You need Go 1.24 or later. Node.js 20 or later is only needed for the
JavaScript tests.

```bash
git clone https://github.com/rom/rollinrollinrollin.git
```

```bash
cd rollinrollinrollin && make build
```

The result is `bin/rollinrollinrollin`, about 22 MB. It is linked statically, so
it can be copied to any Linux machine with the same type of processor. For
another machine, for example a Raspberry Pi:

```bash
GOOS=linux GOARCH=arm64 make build
```

It also builds for macOS and Windows, but the sandbox only exists on Linux.

## Try it

```bash
bin/rollinrollinrollin -port 8080 -data-dir data
```

Open <http://localhost:8080>, or `http://<address-of-the-computer>:8080` on a
phone or TV in the same network.

## Linux service

```bash
make build
```

```bash
sudo scripts/install.sh
```

The script creates the user `rollinrollinrollin`, installs the program, a
configuration file and a hardened systemd service, and loads the SELinux
module or AppArmor profile if the machine uses either. `--dry-run` shows
what it would do without doing it.

| What | Where |
|---|---|
| Program | `/usr/local/bin/rollinrollinrollin` |
| Configuration | `/etc/rollinrollinrollin/config.json` |
| Certificate | `/etc/rollinrollinrollin/tls/` |
| High scores | `/var/lib/rollinrollinrollin/` |

To change the port, edit `port` in the configuration and restart:

```bash
sudo systemctl restart rollinrollinrollin
```

The service may only open ports 80, 443, 8080 and 8443. For any other
port, change `SocketBindAllow=` with `sudo systemctl edit rollinrollinrollin`.

## HTTPS

HTTPS is needed for steering by tilting a phone and for installing the game
as an app, because browsers require it. On `localhost` it works without.

**A certificate for home use**, signed by yourself. Browsers show a warning
the first time. With `-c` you get a small certificate authority of your own;
import its `ca.pem` on your devices and the warning goes away.

```bash
scripts/gen-selfsigned.sh -c -n rollin.local -i 192.168.1.20 certs
```

```bash
bin/rollinrollinrollin -port 8443 -tls-cert certs/fullchain.pem -tls-key certs/privkey.pem
```

**A certificate from Let's Encrypt**, for a server with a public name. Port 80
must be reachable from the internet. The script also sets up renewal, and
the server takes the new certificate into use without interrupting anybody.

```bash
sudo scripts/letsencrypt.sh -d rollin.example.com -m admin@example.com
```

Then set `tlsCert`, `tlsKey` and, if you like, `httpRedirectPort` in the
configuration; see [config.example.json](../configs/config.example.json).

## Reverse proxy

[deploy/nginx/rollinrollinrollin.conf](../deploy/nginx/rollinrollinrollin.conf) is
a ready example. Let the game listen on `127.0.0.1` only, and give it the
address of the proxy so that rate limits apply to each player:

```bash
bin/rollinrollinrollin -listen 127.0.0.1 -port 8080 -trusted-proxies 127.0.0.1/32,::1/128
```

All paths in the game are relative, so it also works below a subdirectory.

## Docker

```bash
docker compose -f deploy/docker/compose.yaml up -d --build
```

The container runs without root, without capabilities and with a read-only
file system. The scores are kept in the volume `data`.

## Arcade launcher

The game follows the conventions of the
[Arcade launcher](https://github.com/rom/arcadelauncher). With the launcher's
repository next to this one:

```bash
make build
```

```bash
scripts/arcade-register.sh -g ../arcadelauncher/games -c ../arcadelauncher/web/img/covers ../arcadelauncher/configs/arcade.json
```

This adds [the catalog entry](../deploy/arcade/rollinrollinrollin.json) (the old
catalog is kept as `arcade.json.bak`), the cover picture and the program.
Build and restart the launcher afterwards. What you get:

- The game starts when somebody picks it, in the language of the launcher.
- **Back to the arcade** in the title and pause menus returns to the
  launcher. So does holding Esc, or Select + Start on a gamepad.
- Scores show up in the launcher's own top list.
- The game's sandbox is applied on top of the launcher's.

## Upgrade and remove

Build the new version and run `sudo scripts/install.sh` again. Configuration
and scores are kept. To remove it (`-h` lists the options):

```bash
sudo scripts/uninstall.sh
```
