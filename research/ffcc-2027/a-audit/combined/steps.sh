#!/bin/bash
# Runs the release steps of HANDOFF.md on a throwaway clone and prints the test counts after each. Nothing in this checkout changes.
#   bash research/ffcc-2027/a-audit/combined/steps.sh lead/next      or: main      (about two minutes)
L="$(cd "$(dirname "$0")/../.." && pwd)"; R="$(cd "$L/../.." && pwd)"; B=${1:-lead/next}; D=$(mktemp -d /tmp/ffcc-steps-XXXXXX)
git clone -q --no-hardlinks "$R" $D/app 2>/dev/null; cd $D/app || exit 1
git fetch -q "$R" refs/remotes/origin/$B && git switch -q -c work FETCH_HEAD; git config user.name x; git config user.email x@example.invalid
t() { git add -A; git commit -qm "$1"; node --test "test/**/*.test.mjs" > $D/tap 2>&1; echo "$B | $1 | exit $? | $(grep -E '^# (tests|pass|fail|todo|skipped)' $D/tap | tr -d '#' | tr '\n' ' ')"; grep -E '^not ok' $D/tap | grep -v TODO | head -3; }
t "0 as it is"
node $L/a-audit/core/invented-fixtures.mjs . > /dev/null; t "a invented files"
git apply --3way $L/a-audit/combined/repairs.patch 2>&1 | grep -v cleanly | head -3; node $L/a-audit/combined/move-tests.mjs . > /dev/null; t "b repairs"
git apply --3way $L/a-audit/combined/pickups.patch 2>&1 | grep -v cleanly | head -3; t "c pickups"
git apply --3way $L/a-audit/combined/offline.patch 2>&1 | grep -v cleanly | head -3; node $L/a-audit/combined/move-tests.mjs . > /dev/null; t "d offline, old version number"
V=$(grep -oE "VERSION in sw.js to '[0-9a-f]+'" $D/tap | head -1 | grep -oE "[0-9a-f]{12}"); sed -i "s/^\(.*VERSION = '\)[0-9a-f]*'/\1$V'/" sw.js; t "d offline, with the number the test names"
rm -rf $D
