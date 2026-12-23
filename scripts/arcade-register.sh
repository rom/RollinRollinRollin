#!/usr/bin/env bash
# Adds RollinRollinRollin to an Arcade launcher
# (https://github.com/rom/arcadelauncher).
#
# Usage: scripts/arcade-register.sh [options] ARCADE.JSON
#   ARCADE.JSON       the game catalog of the launcher (configs/arcade.json in
#                     its repository, /etc/arcade/arcade.json when installed)
#   -c, --covers DIR  also copy the cover picture into DIR (web/img/covers in the
#                     launcher's repository; build the launcher again afterwards,
#                     or start it with -static-dir web)
#   -g, --games DIR   also copy the binary (bin/rollinrollinrollin) into DIR/rollinrollinrollin
#                     (the launcher's gamesDir)
#   -r, --remove      take the game out of the catalog instead
#   -h, --help        show this help
# An existing entry with the same id is replaced. The old catalog is kept as
# ARCADE.JSON.bak. Restart the launcher to load the new catalog.
set -euo pipefail

usage() { awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$0"; }
die() { echo "error: $*" >&2; exit 1; }
root=$(cd "$(dirname "$0")/.." && pwd)
id=rollinrollinrollin covers="" games="" remove=0 catalog=""
while [ $# -gt 0 ]; do
  case "$1" in
    -c|--covers) [ $# -ge 2 ] || die "$1 needs a value"; covers=$2; shift 2 ;;
    -g|--games) [ $# -ge 2 ] || die "$1 needs a value"; games=$2; shift 2 ;;
    -r|--remove) remove=1; shift ;;
    -h|--help) usage; exit 0 ;;
    -*) usage >&2; die "unknown option $1" ;;
    *) [ -z "$catalog" ] || die "only one catalog, please"; catalog=$1; shift ;;
  esac
done
[ -n "$catalog" ] || { usage >&2; exit 1; }
[ -f "$catalog" ] || die "$catalog not found"
command -v python3 >/dev/null || die "python3 is required"
if [ -n "$games" ] && [ ! -x "$root/bin/$id" ]; then die "bin/$id is missing: run make build first"; fi

cp -p "$catalog" "$catalog.bak"
python3 -I - "$catalog" "$root/deploy/arcade/$id.json" "$remove" <<'PY'
import json, os, sys
catalog, entry, remove = sys.argv[1:]
with open(catalog, encoding="utf-8") as f:
    c = json.load(f)
with open(entry, encoding="utf-8") as f:
    e = json.load(f)
games = c.setdefault("games", [])
at = next((i for i, g in enumerate(games) if g.get("id") == e["id"]), None)
if remove == "1":
    if at is not None:
        del games[at]
elif at is None:
    games.append(e)
else:
    games[at] = e
# write in place: owner, mode and SELinux label stay as they are
with open(catalog, "w", encoding="utf-8") as f:
    json.dump(c, f, indent=2, ensure_ascii=False)
    f.write("\n")
print(("removed from " if remove == "1" else "registered in ") + os.path.abspath(catalog))
PY
if [ "$remove" -eq 0 ]; then
  if [ -n "$covers" ]; then install -m 0644 "$root/deploy/arcade/$id.jpg" "$covers/"; echo "cover copied to $covers"; fi
  if [ -n "$games" ]; then install -d -m 0755 "$games/$id"; install -m 0755 "$root/bin/$id" "$games/$id/$id"; echo "binary copied to $games/$id"; fi
fi
