#!/bin/sh
# Rebuilds every result of this workstream from the repository root: sh research/ffcc-2027/b-valuation/run_all.sh  (10 to 13 minutes on one core)
set -e
cd "$(dirname "$0")"; T=/tmp/b-valuation; mkdir -p $T; export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 NUMBA_NUM_THREADS=1
PY="${FFCC_PYTHON:-/home/user/ffcc-venv/bin/python} -W ignore"
for s in panel replacement aging_estimator_check aging cohorts backtest horizon rookies packages; do echo "== $s"; $PY py/$s.py > $T/$s.log 2>&1 || { tail -5 $T/$s.log; exit 1; }; done
echo "== engine on real players"; $PY py/engine_real.py export; node engine_real.mjs; $PY py/engine_real.py score
for s in adversarial scalar consolidation; do echo "== $s"; node $s.mjs > $T/$s.log; done
echo "== quality"; node quality.mjs --browser > $T/quality.log
node --test engine.test.mjs adversarial.test.mjs | grep -E "^# (pass|fail)"
