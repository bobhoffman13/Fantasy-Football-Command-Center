#!/usr/bin/env bash
# Tries corrections.patch in a throwaway copy of the repository. The app itself is not changed.
#   bash research/ffcc-2027/a-audit/platform/corrections.sh            the app's tests, then the platform tests with the corrected defects expected gone
#   bash research/ffcc-2027/a-audit/platform/corrections.sh browser    also repeats the browser measurements into results/corrected/ (about 10 minutes)
set -euo pipefail
FIXED=A3-01,A3-02,A3-03,A3-04,A3-05,A3-06,A3-07,A3-08,A3-11,A3-12,A3-14,A3-30,A3-31,A3-32,A3-33,A3-34,A3-36,A3-37,A3-38,A3-40,A3-41,A3-42,A3-43,A3-44,A3-46,A3-49,A3-53,A3-54
cd "$(dirname "$0")/../../../.."
ROOT=$PWD HERE=research/ffcc-2027/a-audit/platform COPY=$(mktemp -d /tmp/ffcc-corrected-XXXXXX)
trap 'rm -rf "$COPY"' EXIT
git archive HEAD | tar -x --exclude=research -C "$COPY"
mkdir -p "$COPY/research/ffcc-2027" && cp -r research/ffcc-2027/a-audit "$COPY/research/ffcc-2027/"
cd "$COPY" && git apply "$ROOT/$HERE/corrections.patch"
echo "The app's own tests, on the corrected copy:"; node --test "test/**/*.test.mjs" | grep -E "^(not ok|# (tests|pass|fail))"
echo "Platform tests, corrected defects expected gone:"; FFCC_EXPECT_FIXED=$FIXED node --test "$HERE/*.test.mjs" | grep -E "^(not ok|# (tests|pass|fail))"
if [ "${1:-}" = browser ]; then
  for s in refresh offline usability performance; do node "$HERE/browser/$s.mjs" > /dev/null; done
  mkdir -p "$ROOT/$HERE/results/corrected"
  for r in refresh offline storage injection usability performance; do cp "$HERE/results/$r.json" "$ROOT/$HERE/results/corrected/$r.json"; done
fi
