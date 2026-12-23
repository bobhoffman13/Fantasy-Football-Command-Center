#!/bin/bash
# Verifies the whole lab: only research files changed, nothing unsafe to publish, every test green. Run from anywhere.
#   bash research/ffcc-2027/review/verify.sh          (three parts at a time; about a minute)
# Needs Node 22. Python checks use $FFCC_PY (default: the lab's environment, then python3) and skip what needs raw data that is missing.
cd "$(dirname "$0")/../../.." || exit 1
PY=${FFCC_PY:-/home/user/ffcc-venv/bin/python}; [ -x "$PY" ] || PY=python3
export OMP_NUM_THREADS=1 PY; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; export T
part() { # name, command...: one line of result, details only on failure
  local name=$1 out; shift
  if out=$("$@" 2>&1); then printf '%-52s ok %s\n' "$name" "$(echo "$out" | grep -E '^(# |ℹ )?(tests|pass|skipped) |^Ran |^[0-9]+ files' | tr '\n' ' ')"
  else printf '%-52s FAIL\n' "$name"; echo "$out" | grep -E 'not ok|✖|Error|FAIL|STOP|outside' | head -12; touch "$T/bad"; fi; }
only_research() { local base c n=0; base=$(git merge-base HEAD origin/main) || return 0
  for c in $(git log --format=%H --grep='^Research lab' "$base"..HEAD -- . ':!research'); do echo "outside research/: $c"; n=1; done; return $n; }
export -f part only_research
{ echo "part 'research commits touch only research/' only_research"
  echo "part 'public safety scan' $PY research/ffcc-2027/review/public_safety_scan.py"
  echo "part 'app tests (unchanged app)' node --test 'test/**/*.test.mjs'"
  git ls-files -co --exclude-standard 'research/ffcc-2027/**/*.test.mjs' | xargs -n1 dirname | sort -u | while read -r d; do echo "part 'js  ${d#research/ffcc-2027/}' node --test $d/*.test.mjs"; done
  git ls-files -co --exclude-standard 'research/ffcc-2027/**/test_*.py' | sort | while read -r t; do echo "part 'py  ${t#research/ffcc-2027/}' $PY -W ignore $t"; done
} | tr '\n' '\0' | xargs -0 -P "${JOBS:-3}" -I{} bash -c '{}'
[ -e "$T/bad" ] && { echo 'PROBLEMS ABOVE'; exit 1; } || echo 'ALL GREEN'
