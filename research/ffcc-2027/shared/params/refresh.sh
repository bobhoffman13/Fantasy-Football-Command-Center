#!/bin/sh
# Measures the four parameter files again, in a copy, and shows what changed. Nothing in the repository is replaced.
#   sh research/ffcc-2027/shared/params/refresh.sh        about 10 minutes; page: shared/params/README.md. Always all four: single runs put the old file of the other parts back.
# First add the finished season (list of places on the page) and fetch the data: bash shared/py/fetch_data.sh; data-mfl_public for the rookie drafts.
set -e
[ $# -eq 0 ] || { echo "This script takes no part names any more, it always measures all four files. See shared/params/README.md"; exit 2; }
LAB="$(cd "$(dirname "$0")/../.." && pwd)"; OUT="${FFCC_REFRESH:-/tmp/ffcc-refresh}"; COPY="$OUT/lab"; PY="${FFCC_PYTHON:-/home/user/ffcc-venv/bin/python} -W ignore"
export FFCC_DATA="${FFCC_DATA:-/home/user/ffcc-data}" FFCC_WORK="$OUT/weekly" FFCC_PICKS_CACHE="$OUT/picks" OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 NUMBA_NUM_THREADS=1
mkdir -p "$COPY" "$OUT/log" "$FFCC_WORK" "$FFCC_PICKS_CACHE"
for d in shared b-valuation e-models c-picks r-real-leagues; do mkdir -p "$COPY/$d"; cp -r "$LAB/$d/." "$COPY/$d/"; done
export PYTHONPATH="$COPY/shared/py"
step() { d="$1"; shift; for s in "$@"; do printf '  %s ' "$s"; (cd "$COPY/$d" && $PY "$s" > "$OUT/log/$(basename "$s").log" 2>&1) || { echo FAILED; tail -5 "$OUT/log/$(basename "$s").log"; exit 1; }; echo ok; done; }
echo "base.json: points by preseason rank"; step shared/py build_base_params.py
echo "aging.json: how fast players and prices age"; step b-valuation/py panel.py aging.py
echo "weekly_dist.json: spread, injuries, links between players"; step e-models/weekly extract_weekly_history.py build_panel.py e1_predict.py e1_evaluate.py e2_distributions.py e3_correlations.py e5_availability.py make_params.py e7_waivers.py e6_rest_of_season.py e4_regression.py e8_roles.py make_params.py
echo "picks.json: what draft slots became"; step c-picks 01_build_panel.py 02_fetch_archive.py 03_part1_capital.py rookie_window.py 00_check_inputs.py 04_part4_slots.py 07_worth.py 08_window.py 06_real_drafts.py 10_params.py
$PY "$LAB/shared/params/compare.py" "$LAB/shared/params" "$COPY/shared/params"
echo "New files: $COPY/shared/params. Copy one over only after reading the list above, then run: node --test \"research/ffcc-2027/*/*.test.mjs\""
