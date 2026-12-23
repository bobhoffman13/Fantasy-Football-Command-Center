#!/bin/bash
# Reruns everything with the parameter files as they are now. Two processes at a time, every part under about a minute, 20 to 30 minutes in total.
# Raw parts go to /tmp/f-seasons, summaries to results/. "bash run_all.sh quick" only runs the tests and the credibility test (about 2 minutes).
set -e; cd "$(dirname "$0")"; PY=${PY:-/home/user/ffcc-venv/bin/python}; two() { bash -c "$1" & local a=$!; bash -c "$2" & local b=$!; wait $a; wait $b; } # stops the script if one part fails
node --test tests/seasons.test.mjs | grep -E "^# (pass|fail)"
two "node credibility.mjs 700 '{}' credibility.json > /dev/null" "node title_model.mjs 600 > /dev/null"; node check_world.mjs 200 '{}' world_check.json > /dev/null
if [ "$1" = quick ]; then exit 0; fi
two "node check_world.mjs 100 '{\"discount\":0.8}' world_check_patient_market.json > /dev/null" "node check_world.mjs 100 '{\"discount\":0.5}' world_check_impatient_market.json > /dev/null"
rm -rf /tmp/f-seasons/parts /tmp/f-seasons/sets
two "node strategies.mjs active 0 130" "node strategies.mjs active 130 130"; two "node strategies.mjs active 260 160" "node strategies.mjs active 420 160"
for s in passive growth once oldEdge casual; do two "node strategies.mjs $s 0 150" "node strategies.mjs $s 150 150"; done; two "node strategies.mjs crowded 0 140" "node strategies.mjs crowded 140 140"; two "node strategies.mjs patient 0 80" "node strategies.mjs patient 80 80"
for s in active passive growth once oldEdge casual crowded patient; do node aggregate.mjs $s strategies_$s.json > /dev/null; done
two "node exchange.mjs 0 150" "node exchange.mjs 150 150"; two "node exchange.mjs 300 160" "node exchange.mjs 460 160"; node exchange_table.mjs '' exchange.json > /dev/null
two "node exchange.mjs 0 190 '{\"rookieGrowth\":1.0}' old" "node exchange.mjs 0 190 '{\"friction\":0}' fr0"; node exchange_table.mjs old exchange_past_rookie_gains.json > /dev/null; node exchange_table.mjs fr0 exchange_no_friction.json > /dev/null
two "node rebuild_ends.mjs 0 90" "node rebuild_ends.mjs 90 90"; two "node rebuild_ends.mjs 180 80" "node rebuild_ends.mjs 260 80"; node rebuild_ends.mjs table rebuild_ends.json > /dev/null
two "node rebuild_ends.mjs 0 80 '{\"nextYearRatio\":0.7}' Growth" "node rebuild_ends.mjs 80 80 '{\"nextYearRatio\":0.7}' Growth"; node rebuild_ends.mjs table rebuild_ends_dearer_picks.json Growth > /dev/null
for i in 0 6 12 18; do two "node sensitivity.mjs one $i 3 60" "node sensitivity.mjs one $((i + 3)) 3 60"; done; for i in 0 6 12 18 24; do two "node sensitivity.mjs draw $i 3" "node sensitivity.mjs draw $((i + 3)) 3"; done
two "node rule_runs.mjs 0 16 10" "node rule_runs.mjs 16 16 10"; two "node rule_runs.mjs 32 16 10" "node rule_runs.mjs 48 16 10"
two "node long.mjs 0 70" "node long.mjs 70 70"; two "node long.mjs 140 70" "node long.mjs 210 70"; two "node long.mjs 280 70" "node long.mjs 350 70"; two "node long.mjs 420 35" "node long.mjs 455 35"; node long.mjs table long.json > /dev/null
two "node long.mjs 0 70 '{\"rookieGrowth\":0.81}' Lowrookie" "node long.mjs 70 70 '{\"rookieGrowth\":0.81}' Lowrookie"; two "node long.mjs 0 80 '{\"discount\":0.8}' Patient" "node long.mjs 0 80 '{\"nextYearRatio\":0.8}' Dearpicks"; node long.mjs 0 80 '{"discount":0.8,"nextYearRatio":0.8,"rookieGrowth":0.81}' Fairmarket
for t in Lowrookie Patient Dearpicks Fairmarket; do node long.mjs table long_$t.json $t > /dev/null; done
node analyse.mjs > /dev/null; node audit.mjs 90 '{}' audit.json > /dev/null; node cost.mjs > /dev/null; $PY -W ignore spread_real.py > /dev/null; $PY -W ignore charts.py
