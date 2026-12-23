"""Chair 5: every table of 20 or more entries in a published JSON file of the lab: where, how long, what a row looks like, does it carry
player ids or names, and does the file name a source or a licence?   python -I review/5/tables.py [part of a path]"""
import json, pathlib, re, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parents[2]; want = sys.argv[1] if len(sys.argv) > 1 else ''
files = [f for f in subprocess.run(['git', '-C', str(ROOT), 'ls-files', '-co', '--exclude-standard', '.'], capture_output=True, text=True).stdout.split('\n') if f.endswith('.json') and want in f]
IDS = re.compile(r'(?i)^(fp_?id|gsis(_id)?|sleeper(_id)?|mfl_id|pfr_id|player_?id|player|name|full_name|college|draft_id|league_id|franchise|owner)$')
def shape(v, d=0):
    if isinstance(v, dict): return '{' + ', '.join(f'{k}: {shape(x, d + 1)}' for k, x in list(v.items())[:9]) + (', ...' if len(v) > 9 else '') + '}' if d < 2 else '{..}'
    if isinstance(v, list): return f'[{len(v)}: ' + ', '.join(shape(x, d + 1) for x in v[:3]) + ']' if d < 2 else '[..]'
    return repr(v)[:26]
total = 0
for f in sorted(files):
    try: j = json.loads((ROOT / f).read_text(encoding='utf8'))
    except Exception as e: print('NOT JSON', f, e); continue
    found, ids = [], set()
    def walk(v, path):
        if isinstance(v, dict):
            ids.update(f'{path}.{k}' for k in v if IDS.match(k))
            if len(v) >= 20: found.append((path or '(top)', len(v), 'keys ' + ', '.join(list(v)[:4]), shape(next(iter(v.values())))))
            for k, x in list(v.items()): walk(x, f'{path}.{k}' if len(v) < 20 else f'{path}.*')
        elif isinstance(v, list):
            if len(v) >= 20: found.append((path or '(top)', len(v), 'list', shape(v[0])))
            for x in v[:400]: walk(x, f'{path}[]')
    walk(j, '')
    meta = json.dumps(j.get('_meta', {}) if isinstance(j, dict) else {}); lic = 'licence named' if re.search(r'(?i)licen[cs]e|CC[- ]?BY|CC0|GPL', meta) else 'source named' if re.search(r'(?i)source|nflverse|dynastyprocess|fantasypros|underdog', meta) else 'no source in the file'
    seen = {}
    for p, n, k, s in found: a = seen.setdefault((p, k if k == 'list' else 'keys'), [0, 0, k, s]); a[0] += 1; a[1] = max(a[1], n)
    if seen or ids:
        total += 1; print(f'\n{f}  ({lic}){"  IDS: " + ", ".join(sorted(ids)[:6]) if ids else ""}')
        for (p, _), (c, n, k, s) in list(seen.items())[:14]: print(f'   {p}  x{c}, up to {n} entries, {k[:70]}, first: {s[:170]}')
print(f'\n{len(files)} files, {total} with a longer table or an id column')
