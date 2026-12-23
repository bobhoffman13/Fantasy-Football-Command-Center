#!/usr/bin/env bash
# Rebuilds every number of REPORT.md. From the repository root: bash research/ffcc-2027/h-opponents/run_all.sh [synthetic|real]
# real needs the lab's data (CONTRACTS.md) and takes about 5 minutes; files with single leagues or managers stay in /tmp/h-opponents/cache. synthetic: about 15 minutes, the tests alone take 2 seconds.
set -euo pipefail; cd "$(dirname "$0")"; export OMP_NUM_THREADS=1 FFCC_H_TMP="${FFCC_H_TMP:-/tmp/h-opponents/cache}"; PY="${FFCC_PY:-/home/user/ffcc-venv/bin/python} -W ignore"; what="${1:-all}"; S="$FFCC_H_TMP/sim"; mkdir -p "$S"
if [ "$what" != synthetic ]; then
  for s in events traits activity bids_test params "portfolio_real dynasty" "portfolio_real bestball" diversify export_events; do set -- $s; echo "== $s"; $PY "py/$1.py" ${2:-} > "$FFCC_H_TMP/$1.log"; done; node card_real.mjs > /dev/null
fi
if [ "$what" != real ]; then
  node card_check.mjs; rm -f "$S"/*.json
  for i in 0 1 2 3 4 5; do node portfolio_sim.mjs run 0.24 $((i * 90)) 90 "$S/a$i.json"; done; for i in 0 1; do node portfolio_sim.mjs run 1 $((i * 90)) 90 "$S/c$i.json"; for z in 0.3 1; do SIZE=$z node portfolio_sim.mjs run 0.24 $((i * 90)) 90 "$S/s$z-$i.json"; done; done
  node portfolio_sim.mjs merge "$S"/*.json; node demo.mjs
fi
node --test opponents.test.mjs portfolio.test.mjs | grep -E '^(not ok|# (pass|fail))'
