#!/bin/bash
# Rebuilds every number of this study (about 3 minutes, one core, under 1 GB). Needs $FFCC_DATA, the MFL archive, and two files made by e-models (see REPORT.md).
cd "$(dirname "$0")" || exit 1; export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 NUMBA_NUM_THREADS=1
PY="${PY:-/home/user/ffcc-venv/bin/python -W ignore}"
for s in build.py q1_lineups.py teams.py q2_sources.py q3_persistence.py q1_titles.py params.py charts.py; do echo "== $s"; $PY $s > "${FFCC_BEHAVIOUR_TMP:-/tmp/behaviour}/${s%.py}.log" 2>&1 || { tail -5 "${FFCC_BEHAVIOUR_TMP:-/tmp/behaviour}/${s%.py}.log"; exit 1; }; done; echo done
