"""Review 6. How fast was this app really built, and how much care did it get?   python3 review/6/pace.py
Reads only the git history of the app (research/ left out). A sitting = commits with less than 90 minutes between them.
The first commit of a sitting has no start time, so each sitting gets 45 minutes on top (ASSUMED; 90 minutes is printed too)."""
import re, subprocess, datetime as dt, collections, pathlib
root = pathlib.Path(__file__).resolve().parents[4]
git = lambda *a: subprocess.run(['git', *a], cwd=root, capture_output=True, text=True).stdout
raw = git('log', 'origin/lead/next', 'origin/main', '--no-merges', '--reverse', '--format=@%at|%h|%s', '--numstat', '--', '.', ':!research')
commits = []
for line in raw.splitlines():
    if line.startswith('@'):
        t, h, s = line[1:].split('|', 2); commits.append(dict(t=int(t), h=h, s=s, code=0, tests=0)); continue
    m = re.match(r'(\d+)\t\d+\t(.+)', line)
    if not m or 'fixtures' in m[2] or 'package-lock' in m[2]: continue
    kind = 'tests' if m[2].startswith('test/') else 'code' if re.search(r'\.(js|mjs|css|html|yml)$', m[2]) else None
    if kind: commits[-1][kind] += int(m[1])
sit = []
for c in sorted(commits, key=lambda c: c['t']):
    if sit and c['t'] - sit[-1][-1]['t'] < 90 * 60: sit[-1].append(c)
    else: sit.append([c])
span = lambda s, extra: (s[-1]['t'] - s[0]['t']) / 3600 + extra
first = [s for s in sit if any('Import into' in c['s'] or 'Build Fantasy' in c['s'] for c in s)]
print('month      sittings  hours(45 min)  hours(90 min)  code lines  test lines  commits that repair')
by = collections.defaultdict(list)
for s in sit: by[dt.datetime.utcfromtimestamp(s[0]['t']).strftime('%Y-%m')].append(s)
for m, S in sorted(by.items()):
    cs = [c for s in S for c in s]; fix = [c for c in cs if re.search(r'\bfix|match|honor|cramped|drop redundant|defeat|prevent|gaps', c['s'], re.I)]
    print(f"{m}   {len(S):7d} {sum(span(s, .75) for s in S):12.1f} {sum(span(s, 1.5) for s in S):14.1f} {sum(c['code'] for c in cs):12d} {sum(c['tests'] for c in cs):11d} {len(fix):10d}")
h = sum(span(s, .75) for s in sit); H = sum(span(s, 1.5) for s in sit); code = sum(c['code'] for c in commits); tests = sum(c['tests'] for c in commits)
print(f'all: {len(sit)} sittings, {h:.0f} to {H:.0f} hours, {code} code lines + {tests} test lines: {(code + tests) / H:.0f} to {(code + tests) / h:.0f} lines an hour')
big = sorted((s for s in sit), key=lambda s: -sum(c['code'] + c['tests'] for c in s))[:6]
for s in big: print('  ', dt.datetime.utcfromtimestamp(s[0]['t']).strftime('%Y-%m-%d'), f"{span(s, .75):.1f} h, {sum(c['code'] for c in s)} + {sum(c['tests'] for c in s)} lines:", s[0]['s'][:70])
