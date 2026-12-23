#!/usr/bin/env bash
# Rebuilds every number of i-weekly/REPORT.md. From the repository root: bash research/ffcc-2027/i-weekly/run_all.sh   (about 15 minutes, one process at a time)
# Needs the panel of e-models/weekly in /tmp/weekly/panel.parquet (see that report) and the public data caches described in the lab's CONTRACTS.md.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p /tmp/i-weekly results; export OMP_NUM_THREADS=1
PY="${PY:-/home/user/ffcc-venv/bin/python} -W ignore"
(cd py && $PY common.py >/dev/null && $PY future.py >/dev/null && $PY dump.py >/dev/null && $PY stream.py >/dev/null && $PY questionable.py >/dev/null)
node exp/winprob_real.mjs deal_sf 5 >/dev/null; node exp/winprob_real.mjs deal_1qb 3 >/dev/null
for d in deal_sf deal_1qb; do node exp/lateswap.mjs $d >/dev/null; node exp/pickup.mjs $d >/dev/null; done
node exp/winprob_real.mjs real_2020 1 >/dev/null
node exp/season.mjs 3 >/dev/null; node exp/season.mjs 1 "" 192 >/dev/null; node exp/season.mjs 2 "" 168 strict >/dev/null
node exp/real_rosters.mjs 6 >/dev/null
node exp/bids.mjs >/dev/null
node exp/jobs.mjs
node --test weekly.test.mjs bids.test.mjs
