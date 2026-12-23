#!/bin/bash
# Review 6. What does it cost to forget the yearly refresh, or to do half of it?   bash review/6/forgotten.sh   (about 2 minutes, needs the lab's data)
# Works on copies in a temporary folder; nothing in the repository changes.
LAB="$(cd "$(dirname "$0")/../.." && pwd)"; T="${TMPDIR:-/tmp}/r6-forgotten"; PY="${FFCC_PYTHON:-/home/user/ffcc-venv/bin/python}"; rm -rf "$T"; mkdir -p "$T"
copy() { mkdir -p "$T/$1" && for d in shared b-valuation e-models c-picks r-real-leagues; do cp -r "$LAB/$d" "$T/$1/"; done; cp "$LAB/review/6/refresh-before.sh" "$T/$1/shared/params/refresh.sh"; } # the script as it was reviewed; single parts were removed afterwards
run() { FFCC_REFRESH="$T/$1-out" FFCC_PYTHON="$PY" sh "$T/$1/shared/params/refresh.sh" "$2" 2>&1 | grep -v 'New files'; }

echo "1. A year forgotten: base.json and aging.json as they were one season ago (seasons to 2024), against today's"
copy old; b="$T/old/shared/py/build_base_params.py"
sed -i -e '14s/2026/2025/' -e '37s/2025/2024/' -e '56s/2025/2024/' "$b"; run old base | grep 'base.json: [0-9]'; cp "$T/old-out/lab/shared/params/base.json" "$T/base-old.json"
sed -i -e 's/^LAST_FULL = 2025/LAST_FULL = 2024/' -e 's/^LAST_SEEN = 2026/LAST_SEEN = 2025/' "$T/old/b-valuation/py/common.py"; run old aging | grep 'aging.json: [0-9]'
"$PY" -W ignore - "$LAB/shared/params/base.json" "$T/base-old.json" <<'PY'
import json, sys, pathlib
new, old = (json.loads(pathlib.Path(p).read_text()) for p in sys.argv[1:3])
def curves(x, path=''):
    if isinstance(x, dict):
        for k, v in x.items():
            if not str(k).startswith('_'): yield from curves(v, f'{path}.{k}')
    elif isinstance(x, list) and len(x) >= 12 and all(isinstance(v, (int, float)) for v in x): yield path, x
a, b = dict(curves(new)), dict(curves(old))
for k in a:
    if k in b: d = [abs(x - y) for x, y in zip(a[k], b[k])]; print(f'   {k}: average change {sum(d)/len(d):.2f}, largest {max(d):.2f} over {len(d)} places')
PY
echo "   the trap: after 'refresh.sh base' and then 'refresh.sh aging' the new base.json is $(cmp -s "$T/base-old.json" "$T/old-out/lab/shared/params/base.json" && echo 'still there' || echo 'gone, the old one is back')"
echo "2. Half done: the season is raised in line 14 only, five other lines of the list are forgotten (2026 is not finished)"
copy half; sed -i '14s/2026/2027/' "$T/half/shared/py/build_base_params.py"; run half base | grep -E 'ok|FAILED|base.json: [0-9]'; "$PY" -c "import json;print('   the file says seasons', json.load(open('$T/half-out/lab/shared/params/base.json'))['_meta']['seasons'])"
echo "3. The year is raised, the data were not fetched"
copy nodata; sed -i '15s/2026/2027/;17,18s/2027/2028/;14s/2026/2028/' "$T/nodata/shared/py/build_base_params.py"; run nodata base | tail -3
echo "4. Places with a year from 2025 on in the scripts that refresh.sh runs, and the lines the page names"
cd "$LAB"; files="shared/py/fetch_data.sh shared/py/ffdata.py shared/py/build_base_params.py b-valuation/py/common.py b-valuation/py/panel.py b-valuation/py/aging.py $(for s in extract_weekly_history build_panel harness e1_predict e1_evaluate e2_distributions e3_correlations e5_availability make_params e7_waivers e6_rest_of_season e4_regression e8_roles; do ls e-models/weekly/$s.py 2>/dev/null; done) $(for s in lib slots 01_build_panel 02_fetch_archive 03_part1_capital rookie_window 00_check_inputs 04_part4_slots 07_worth 08_window 06_real_drafts 10_params; do ls c-picks/$s.py 2>/dev/null; done)"
for f in $files; do n=$(grep -vE '^\s*#' $f | grep -cE '20(2[5-9])'); [ "$n" -gt 0 ] && echo "$n $f"; done | sort -rn | awk '{t+=$1; print "   " $0} END {print "   together", t, "lines in", NR, "files"}'
