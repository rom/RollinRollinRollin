#!/usr/bin/env bash
# Removes RollinRollinRollin installed by scripts/install.sh.
#
# Usage: sudo scripts/uninstall.sh [--purge] [--dry-run]
#   --purge        also delete the configuration (/etc/rollinrollinrollin, including
#                  the TLS key), the data (/var/lib/rollinrollinrollin, the scores),
#                  the certbot deploy hook and the system user rollinrollinrollin
#   -n, --dry-run  print what would be done, change nothing
#   -h, --help     show this help
# Without --purge, configuration, TLS files, scores and the user are kept, so
# a later install.sh continues where you left off.
set -euo pipefail

usage() { awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$0"; }
die() { echo "error: $*" >&2; exit 1; }

purge=0 dry=0
while [ $# -gt 0 ]; do
  case "$1" in
    --purge) purge=1; shift ;;
    -n|--dry-run) dry=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; die "unknown argument $1" ;;
  esac
done
run() {
  if [ "$dry" -eq 1 ]; then printf '+'; printf ' %q' "$@"; printf '\n'; else "$@"; fi
}
[ "$dry" -eq 1 ] || [ "$(id -u)" -eq 0 ] || die "run as root (sudo), or use --dry-run"

units=(rollinrollinrollin.service rollinrollinrollin-certs-reload.path rollinrollinrollin-certs-reload.service)
if command -v systemctl >/dev/null; then
  run systemctl disable --now rollinrollinrollin-certs-reload.path rollinrollinrollin.service || true
fi
for u in "${units[@]}"; do run rm -f "/etc/systemd/system/$u"; done
if command -v systemctl >/dev/null; then run systemctl daemon-reload || true; fi
run rm -f /usr/local/bin/rollinrollinrollin
run rm -rf /usr/local/share/doc/rollinrollinrollin

# mandatory access control
if command -v semodule >/dev/null && semodule -l 2>/dev/null | awk '{print $1}' | grep -qx rollinrollinrollin; then
  # port labels reference the module's type and must go first
  if command -v semanage >/dev/null; then
    semanage port -l 2>/dev/null | awk '$1 == "rollinrollinrollin_port_t" { $1 = ""; $2 = ""; gsub(/,/, ""); print }' |
      tr ' ' '\n' | grep -E '^[0-9]+(-[0-9]+)?$' | while read -r p; do
        run semanage port -d -t rollinrollinrollin_port_t -p tcp "$p" || true
      done || true
  fi
  run semodule -r rollinrollinrollin || true
fi
if [ -f /etc/apparmor.d/usr.local.bin.rollinrollinrollin ]; then
  if command -v apparmor_parser >/dev/null; then
    run apparmor_parser -R /etc/apparmor.d/usr.local.bin.rollinrollinrollin || true
  fi
  run rm -f /etc/apparmor.d/usr.local.bin.rollinrollinrollin
fi

if [ "$purge" -eq 1 ]; then
  run rm -rf /etc/rollinrollinrollin /var/lib/rollinrollinrollin /var/lib/private/rollinrollinrollin
  run rm -f /etc/letsencrypt/renewal-hooks/deploy/rollinrollinrollin.sh
  if id rollinrollinrollin >/dev/null 2>&1; then run userdel rollinrollinrollin || true; fi
  if getent group rollinrollinrollin >/dev/null 2>&1; then run groupdel rollinrollinrollin || true; fi
  echo "RollinRollinRollin removed, including configuration, TLS files, scores and the user."
  echo "A Let's Encrypt certificate, if any, is still managed by certbot (certbot delete --cert-name ...)."
else
  echo "RollinRollinRollin removed. Kept: /etc/rollinrollinrollin (config, TLS), /var/lib/rollinrollinrollin (scores), user rollinrollinrollin."
  echo "Use --purge to delete them as well."
fi
