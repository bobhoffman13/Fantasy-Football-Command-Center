#!/usr/bin/env bash
# Rebuilds every number of REPORT.md. From the repository root: bash research/ffcc-2027/d-trades/run_all.sh [real|synthetic|replay]
# replay: real players 2021 to 2026 and real rosters of 2020, about an hour of CPU on four cores in ten minutes; needs real first (real_accept_data.py).
# real needs the lab's data (see CONTRACTS.md), e-models/season (s5_oos.parquet) and r-real-leagues/markets/build.py; player level files stay in /tmp/d-trades.
set -euo pipefail; cd "$(dirname "$0")"; export OMP_NUM_THREADS=1; PY="${FFCC_PY:-/home/user/ffcc-venv/bin/python} -W ignore"; what="${1:-all}"
if [ "$what" = real ] || [ "$what" = all ]; then
  $PY real_accept_data.py; node real-accept.mjs 6; node real-accept.mjs 4 record; $PY real_accept_auc.py > /dev/null; $PY real_lasting.py > /dev/null; $PY real_lasting_curve.py > /dev/null
  $PY real_panel.py; $PY real_resale.py; $PY real_curse_data.py; node exp-curse.mjs real 40; $PY evidence.py > /dev/null; $PY real_age_trust.py > /dev/null
fi
if [ "$what" = replay ] || [ "$what" = all ]; then
  W=/tmp/rev2; T="${FFCC_TRADES_TMP:-/tmp/d-trades}"; mkdir -p "$W" "$T"; A=../review/2/arrived.mjs # names of real players: these files stay outside the repository
  for y in 2021 2022 2023 2024 2025 2026; do [ -f "$W/world_$y.json" ] || $PY -I ../review/2/world.py "$y" "$W"; done
  replay() { for s in august week9; do node $A $s 2021,2022 1,2,3,4,5,6 "$T/$s.$1.1.json" > /dev/null & node $A $s 2023,2024,2025,2026 4,5,6,7,8,9 "$T/$s.$1.2.json" > /dev/null & done; wait; }
  replay long; node replay_table.mjs results/replay.json august="$T/august.long.1.json,$T/august.long.2.json" week9="$T/week9.long.1.json,$T/week9.long.2.json"
  SIMPLE=0.75 replay short; node simpler_table.mjs "$T"
  $PY real_rosters_data.py; for k in 0 1 2; do node real-rosters.mjs 4 $k/3 "$T/rr$k.json" > /dev/null & done; wait; node real-rosters.mjs sum "$T"/rr[012].json > /dev/null; for k in 0 1 2; do node real-answers.mjs $k/3 "$T/ra$k.json" > /dev/null & done; wait; node real-answers.mjs sum "$T"/ra[012].json > /dev/null
fi
if [ "$what" = synthetic ] || [ "$what" = all ]; then
  node --test trades.test.mjs answer.test.mjs; node exp-curse.mjs synthetic 100; node exp-recall.mjs 16; node exp-truth.mjs 12; node exp-truth.mjs 12 --real-prices; FROM=100 node exp-truth.mjs 40; FROM=100 node exp-truth.mjs 40 --real-prices; node exp-multi.mjs 8; node bench-browser.mjs; node demo.mjs
fi
