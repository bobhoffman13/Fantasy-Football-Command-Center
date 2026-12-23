"""Chair 5: could somebody rebuild a protected list from the published totals? A total over one player IS that player's value.
Lists every published cell whose own count says it rests on 3 or fewer players or picks, and every table that is indexed by season AND rank or slot.
  python -I review/5/small_cells.py"""
import json, pathlib, re, subprocess
ROOT = pathlib.Path(__file__).resolve().parents[2]
files = [f for f in subprocess.run(['git', '-C', str(ROOT), 'ls-files', '-co', '--exclude-standard', '.'], capture_output=True, text=True).stdout.split('\n') if f.endswith('.json') and not f.startswith(('a-audit', 'k-ux', 'review', 'l-arch', 'm-comp'))]
N = re.compile(r'^(n|nPlayers|players|count|picks|n_players|nPicks|trades|n_with)$'); YEAR = re.compile(r'^(19|20)\d\d$'); hits, yearly = {}, {}
for f in files:
    j = json.loads((ROOT / f).read_text(encoding='utf8'))
    def walk(v, p, year=None):
        if isinstance(v, dict):
            small = [k for k in v if N.match(k) and isinstance(v[k], (int, float)) and not isinstance(v[k], bool) and 0 < v[k] <= 3]
            if small and len(v) > 1: hits.setdefault((f, re.sub(r'\.\d+|\[\d+\]', '[]', p)), []).append((p, v[small[0]], [k for k in v if k not in small][:5]))
            for k, x in v.items(): walk(x, f'{p}.{k}', k if YEAR.match(k) else year)
        elif isinstance(v, list):
            if year and len(v) >= 12 and all(isinstance(x, (int, float, dict)) for x in v): yearly.setdefault((f, re.sub(r'(19|20)\d\d', 'YYYY', p)), []).append((year, len(v), str(v[0])[:90]))
            for i, x in enumerate(v): walk(x, f'{p}[{i}]', str(x.get('year') or x.get('season') or '') if isinstance(x, dict) and YEAR.match(str(x.get('year') or x.get('season') or '')) else year)
    walk(j, '')
print('cells on 3 or fewer:'); [print(f'  {f} {p}  {len(v)} cells, e.g. n={v[0][1]} fields {v[0][2]}') for (f, p), v in hits.items()]
print('\nlists of 12 or more inside one season:'); [print(f'  {f} {p}  seasons {sorted({y for y, _, _ in v})}, length up to {max(n for _, n, _ in v)}, first {v[0][2]}') for (f, p), v in yearly.items()]
