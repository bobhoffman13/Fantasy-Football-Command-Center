#!/usr/bin/env bash
# Helper for the FFCC private preview. See docs/PREVIEW.md.
#   preview.sh status    what is running, and the private address
#   preview.sh login     print the Tailscale sign-in link for this preview's own node (the owner opens it)
#   preview.sh serve     publish 127.0.0.1:8901 on the node's own hostname, inside the tailnet only
#   preview.sh build     rebuild the site from the private manifest
#   preview.sh restart   restart both services
#   preview.sh off       stop serving and stop both services (nothing is deleted)
set -euo pipefail
SOCK="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/tailscaled-ffcc.sock"
PORT=8901
NAME=ffcc-preview
ts() { "$HOME/.local/bin/tailscale" --socket="$SOCK" "$@"; }
here="$(cd "$(dirname "$0")" && pwd)"
case "${1:-status}" in
  status)
    systemctl --user is-active ffcc-preview.service ffcc-preview-tailscaled.service || true
    ts status --self --peers=false 2>&1 | head -3 || true
    ts serve status 2>&1 | head -6 || true ;;
  login)   timeout 25 "$HOME/.local/bin/tailscale" --socket="$SOCK" up --hostname="$NAME" --timeout=15s || true ;;
  serve)   ts serve --bg --https=443 "http://127.0.0.1:$PORT"; ts serve status ;;
  build)   node "$here/build-site.mjs" ;;
  restart) systemctl --user restart ffcc-preview-tailscaled.service ffcc-preview.service; sleep 3; "$0" status ;;
  off)     ts serve reset || true; systemctl --user disable --now ffcc-preview.service ffcc-preview-tailscaled.service ;;
  *) sed -n '2,9p' "$0"; exit 2 ;;
esac
