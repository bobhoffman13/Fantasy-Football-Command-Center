#!/usr/bin/env bash
# Rebuilds every number of REPORT.md. From the repository root: bash research/ffcc-2027/d-trades/run_all.sh [real|synthetic]
# real needs the lab's data (see CONTRACTS.md), e-models/season (s5_oos.parquet) and r-real-leagues/markets/build.py; player level files stay in /tmp/d-trades.
set -euo pipefail; cd "$(dirname "$0")"; export OMP_NUM_THREADS=1; PY="${FFCC_PY:-/home/user/ffcc-venv/bin/python} -W ignore"; what="${1:-all}"
if [ "$what" != synthetic ]; then
  $PY real_accept_data.py; node real-accept.mjs 6; node real-accept.mjs 4 record; $PY real_accept_auc.py > /dev/null; $PY real_lasting.py > /dev/null; $PY real_lasting_curve.py > /dev/null
  $PY real_panel.py; $PY real_resale.py; $PY real_curse_data.py; node exp-curse.mjs real 40; $PY evidence.py > /dev/null
fi
if [ "$what" != real ]; then
  node --test trades.test.mjs; node exp-curse.mjs synthetic 100; node exp-recall.mjs 16; node exp-truth.mjs 12; node exp-truth.mjs 12 --real-prices; FROM=100 node exp-truth.mjs 40; FROM=100 node exp-truth.mjs 40 --real-prices; node exp-multi.mjs 8; node bench-browser.mjs; node demo.mjs
fi
