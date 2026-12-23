#!/usr/bin/env bash
# Twenty league states of real life through all screens of the app, before and after the repairs, on throwaway copies. About three minutes.
#   bash research/ffcc-2027/a-audit/combined/states.sh
set -euo pipefail
cd "$(dirname "$0")/../../../.."
ROOT=$PWD
one() {
  COPY=$(mktemp -d /tmp/ffcc-states-XXXXXX)
  git archive HEAD | tar -x --exclude=research -C "$COPY"; mkdir -p "$COPY/research/ffcc-2027"; cp -r research/ffcc-2027/a-audit "$COPY/research/ffcc-2027/"
  if [ "$1" = after ]; then (cd "$COPY" && for p in repairs pickups offline; do GIT_CEILING_DIRECTORIES="$COPY" git apply -p1 "$ROOT/research/ffcc-2027/a-audit/combined/$p.patch"; done); fi
  node "$COPY/research/ffcc-2027/a-audit/combined/states.mjs" "$1" > "$ROOT/research/ffcc-2027/a-audit/combined/results/states-$1.json"
  rm -rf "$COPY"
}
one before & one after & wait
