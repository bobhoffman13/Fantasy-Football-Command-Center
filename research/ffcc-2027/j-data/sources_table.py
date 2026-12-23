"""Checks sources.json (and ../m-competitive/innovations.json) and writes the source table of REPORT.md from it.
Usage: python3 research/ffcc-2027/j-data/sources_table.py [--check]     --check changes nothing and fails if the table is out of date"""
import json, pathlib, sys
H = pathlib.Path(__file__).parent; A, B = '<!-- sources:start -->', '<!-- sources:end -->'
need = ['id', 'name', 'rank', 'decision', 'fresh_when', 'allowed_here', 'works_with_pc_off', 'cost_usd', 'verdict', 'useful_fields', 'coverage', 'access', 'refresh', 'licence_and_limits', 'quality_problems', 'upkeep', 'incremental_value', 'checked', 'refs']
s = json.loads((H / 'sources.json').read_text(encoding='utf8'))['sources']
for x in s: assert all(x.get(k) not in (None, '', []) for k in need), (x.get('id'), [k for k in need if not x.get(k)])
assert [x['rank'] for x in s] == list(range(1, len(s) + 1)) and all(r['read'] for x in s for r in x['refs'])
table = '\n'.join(['| | Source | Decision it helps | Fresh when | Allowed for this private use | PC off | Cost | Verdict |', '|---|---|---|---|---|---|---|---|'] + [f"| {x['rank']} | {x['name']} | {x['decision']} | {x['fresh_when']} | {x['allowed_here']} | {x['works_with_pc_off']} | {x['cost_usd'] if x['cost_usd'][0] != '0' else '$' + x['cost_usd']} | {x['verdict']} |" for x in s])
I = H.parent / 'm-competitive' / 'innovations.json'
if I.exists():
    v = json.loads(I.read_text(encoding='utf8'))['innovations']; keys = ['rank', 'name', 'decision', 'evidence', 'evidence_lacking', 'cost_usd', 'complexity', 'risk', 'cheapest_test', 'kill_if', 'why_it_could_fail', 'class']
    for x in v: assert all(x.get(k) not in (None, '') for k in keys), (x.get('name'), [k for k in keys if not x.get(k)])
    assert len(v) >= 10 and [x['rank'] for x in v] == list(range(1, len(v) + 1)); print(len(v), 'innovations complete')
R = H / 'REPORT.md'; t = R.read_text(encoding='utf8'); new = t[:t.index(A) + len(A)] + '\n' + table + '\n' + t[t.index(B):]
if '--check' in sys.argv: assert new == t, 'the table in REPORT.md is older than sources.json'
else: R.write_text(new, encoding='utf8')
print(len(s), 'sources complete')
