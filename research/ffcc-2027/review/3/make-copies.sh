#!/usr/bin/env bash
# Throwaway copies of the app for the checks in this directory. The repository is only read.
#   bash review/3/make-copies.sh <new directory> [commit]
# <dir>/base = the untouched app, <dir>/fixed = with a-audit/combined/repairs.patch and offline.patch.
# With a commit the patches of that commit are used. a983bf5 holds the first version, the one that was reviewed.
set -euo pipefail
out=$1; repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel); at=${2:-}
patches=research/ffcc-2027/a-audit/combined
for v in base fixed; do
  rm -rf "${out:?}/$v"; mkdir -p "$out/$v"
  git -C "$repo" archive HEAD -- . ':!research' | tar -x -C "$out/$v"
done
for p in repairs offline; do
  if [ -n "$at" ]; then git -C "$repo" show "$at:$patches/$p.patch" > "$out/$p.patch"; else cp "$repo/$patches/$p.patch" "$out/$p.patch"; fi
  (cd "$out/fixed" && GIT_CEILING_DIRECTORIES=$out git apply -p1 "$out/$p.patch")
done
echo "ready: $out/base $out/fixed"
