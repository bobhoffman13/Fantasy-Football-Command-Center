#!/usr/bin/env bash
# The app before and after the combined repairs, in real Chromium on throwaway copies. About one minute.
#   bash research/ffcc-2027/a-audit/combined/browser.sh [directory for the pictures]
set -euo pipefail
cd "$(dirname "$0")/../../../.."
ROOT=$PWD OUT=${1:-/tmp/ffcc-combined-pictures}; mkdir -p "$OUT"
for name in before after; do
  COPY=$(mktemp -d /tmp/ffcc-visit-XXXXXX)
  git archive HEAD | tar -x --exclude=research -C "$COPY"; mkdir -p "$COPY/research/ffcc-2027"; cp -r research/ffcc-2027/a-audit "$COPY/research/ffcc-2027/"
  if [ $name = after ]; then (cd "$COPY" && for p in repairs offline; do GIT_CEILING_DIRECTORIES="$COPY" git apply -p1 "$ROOT/research/ffcc-2027/a-audit/combined/$p.patch"; done); fi
  node "$COPY/research/ffcc-2027/a-audit/combined/visit.mjs" $name "$OUT" | tee "$ROOT/research/ffcc-2027/a-audit/combined/results/browser-$name.json"
  rm -rf "$COPY"
done
