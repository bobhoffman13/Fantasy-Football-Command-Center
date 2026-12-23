"""Chair 5: looks at EVERY version of every file that anyone can download from the public repository, not only at today's files.

  /home/user/ffcc-venv/bin/python -I review/5/history_scan.py            lab part: reachable from the lab branches, not from main
  /home/user/ffcc-venv/bin/python -I review/5/history_scan.py --main     the app's own part (public before the lab started)

Prints file, line and KIND only, never the value. Checks what public_safety_scan.py does not: old versions, ids of players, lower-case
and one-word names, kickers and defences, base64 contents, commit messages and authors, longer patterns for keys and addresses."""
import base64, collections, csv, glob, io, os, re, subprocess, sys, zlib
REPO = subprocess.run(['git', '-C', os.path.dirname(os.path.abspath(__file__)), 'rev-parse', '--show-toplevel'], capture_output=True, text=True).stdout.strip()
git = lambda *a, **k: subprocess.run(['git', '-C', REPO, *a], capture_output=True, **k).stdout
MAIN = '--main' in sys.argv
LAB = ['HEAD', 'origin/claude/brave-babbage-i9qtct', 'origin/research/ffcc-2027-intelligence-lab']
others = [r for r in git('for-each-ref', '--format=%(refname:short)', 'refs/remotes', text=True).split() if r not in LAB and r != 'origin']
revs = others if MAIN else [*LAB, '--not', *others]
DATA = os.environ.get('FFCC_DATA', '/home/claude/data')

# ---- every blob with its paths
objs = [l.split(' ', 1) for l in git('rev-list', '--objects', *revs, text=True).splitlines() if ' ' in l]
paths = collections.defaultdict(set)
for h, p in objs: paths[h].add(p)
p = subprocess.run(['git', '-C', REPO, 'cat-file', '--batch'], input='\n'.join(paths).encode(), capture_output=True).stdout
blobs, i = {}, 0
while i < len(p):
    e = p.index(b'\n', i); h, kind, size = p[i:e].decode().split(); size = int(size)
    if kind == 'blob': blobs[h] = p[e + 1:e + 1 + size]
    i = e + 1 + size + 1
head = {}
for l in git('ls-tree', '-r', 'HEAD', text=True).splitlines(): head[l.split()[2]] = l.split('\t')[1]
print(f"{'app' if MAIN else 'lab'}: {len(blobs)} file versions, {sum(map(len, blobs.values())) // 1024} KB, {len({q for v in paths.values() for q in v})} paths, {sum(1 for h in blobs if h in head)} of them in today's tree")

# ---- what to look for
SECRET = {
 'github token': r'gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}', 'provider key': r'\bsk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[A-Za-z0-9-]{10,}|hf_[A-Za-z0-9]{30,}|npm_[A-Za-z0-9]{30,}|SG\.[A-Za-z0-9_-]{20,}',
 'private key': r'-----BEGIN [A-Z ]*PRIVATE KEY', 'jwt': r'eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}', 'login in url': r'[a-z]+://[^/\s:@"\'`<>${}]+:[^/\s@"\'`<>${}]+@',
 'pushover-like': r'(?<![A-Za-z0-9])[aug][a-z0-9]{29}(?![A-Za-z0-9])', 'assigned secret': r'(?i)(?:passw(?:or)?d|passwort|api[_-]?key|secret|token|bearer|cookie|session[_-]?id)["\']?\s*[:=]\s*["\'`]?(?!synthetic|fake|example|test|null|true|false|undefined|process|\$|\{)[A-Za-z0-9+/_=.-]{12,}',
}
EMAIL = re.compile(rb'[A-Za-z0-9._%+-]+(?:@|\s?\(at\)\s?|%40)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+')
OKMAIL = re.compile(rb'(?i)(noreply@anthropic\.com|@(?:[a-z0-9-]+\.)*example\.(?:com|org|net)|@localhost|@[a-z0-9-]+\.invalid|noreply@github\.com|actions/|@\d)')
LONG = re.compile(rb'(?<![\d.A-Za-z_])(?!11000000000000000)\d{15,19}(?![\d.A-Za-z_])')
GSIS = re.compile(rb'(?<!\d)00-00\d{5}(?!\d)')
IP = re.compile(rb'(?<![\d.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\d.])')
PHONE = re.compile(rb'(?<![\d.\w])(?:\+?1[ .-]?)?\(?[2-9]\d{2}\)?[ .-][2-9]\d{2}[ .-]\d{4}(?![\d.\w])')
SESS = re.compile(rb'claude\.ai/(?:code/)?(?:session_|share/|chat/)[A-Za-z0-9-]+')
norm = lambda s: re.sub(r'[^a-z]', '', re.sub(r"\b(jr|sr|ii|iii|iv|v)\b\.?", '', s.lower()))
real, idset = {}, {}
with open(f'{DATA}/dp/db_playerids.csv', newline='', encoding='utf8') as f:
    for r in csv.DictReader(f):
        if r['position'] in ('QB', 'RB', 'WR', 'TE', 'PK', 'K', 'FB') and (r.get('draft_year') or '0')[:4] >= '1999' and ' ' in r['name']:
            n = norm(r['name'])
            if len(n) >= 8: real[n] = r['name']
people = set()
try:
    import pyarrow.parquet as pq
    for x in glob.glob('/home/user/dynastyprocess/data-mfl_public/**/*.parquet', recursive=True):
        names = pq.read_schema(x).names
        for c in ('franchise_name', 'league_name', 'owner_name', 'user_name'):
            if c in names: people |= {str(n).strip() for n in pq.read_table(x, columns=[c]).column(0).unique().to_pylist() if n}
except Exception as e: print('archive names not read:', type(e).__name__)
tok = lambda t: re.findall(r"[a-z0-9]+", re.sub(r"(?<=[a-z])['’.](?=[a-z])", '', t.lower()))
SUFFIX = {'jr', 'sr', 'ii', 'iii', 'iv', 'v'}
people = {' '.join(tok(n)) for n in people if len(n) >= 9 and ' ' in n}; people = {n for n in people if len(n) >= 9 and n.count(' ') in range(1, 6)}
real = {' '.join(w for w in tok(n) if w not in SUFFIX): n for n in real.values()}
ONLY = os.environ.get('SHOW')   # SHOW=1 prints the hit itself on this screen, for my own check; never used in a report

out = collections.defaultdict(lambda: collections.defaultdict(set)); players = collections.defaultdict(set)
def look(h, raw, note=''):
    where = sorted(paths[h])[0] + note
    t = raw.decode('utf8', 'ignore'); line = lambda pos: t.count('\n', 0, pos) + 1
    for k, rx in SECRET.items():
        for m in re.finditer(rx, t): out['secret? ' + k][where].add(line(m.start()))
    for k, rx in (('e-mail', EMAIL), ('15 to 19 digit id', LONG), ('ip address', IP), ('phone number', PHONE), ('claude session link', SESS)):
        for m in rx.finditer(raw):
            if k == 'e-mail' and OKMAIL.search(m.group(0)): continue
            out[k][where].add(raw.count(b'\n', 0, m.start()) + 1)
    g = set(GSIS.findall(raw))
    if g: out[f'nfl player ids (gsis)'][where].add(len(g))
    lines = t.split('\n')
    for ln, l in enumerate(lines, 1):
        w = tok(l)
        for a in range(len(w) - 1):
            for k in (2, 3):
                n = ' '.join(w[a:a + k])
                if n in real: players[where].add(real[n])
            for k in range(2, 7):
                n = ' '.join(w[a:a + k])
                if n in people: out['real franchise or league name of the archive' + (': ' + n if ONLY else '')][where].add(ln)
    return t
TEXTLESS = re.compile(r'\.(png|jpe?g|webp|gif|mp4|webm|woff2?|ttf|otf|ico)$')
binary = collections.Counter()
for h, raw in blobs.items():
    where = sorted(paths[h])[0]
    if TEXTLESS.search(where): binary[where.rsplit('.', 1)[1]] += 1; continue
    t = look(h, raw)
    for m in re.finditer(r'base64,([A-Za-z0-9+/=]{40,})|["\'`]([A-Za-z0-9+/]{200,}={0,2})["\'`]', t):   # look inside embedded contents
        try: d = base64.b64decode((m.group(1) or m.group(2)) + '==')
        except Exception: continue
        kind = 'png' if d[:4] == b'\x89PNG' else 'webp' if d[8:12] == b'WEBP' else 'jpg' if d[:2] == b'\xff\xd8' else 'woff2' if d[:4] == b'wOF2' else 'other'
        out[f'embedded {kind}'][where].add(len(d) // 1024)
        if kind == 'other': look(h, d, ' (base64)')
for k in sorted(out):
    print(f'\n[{k}] {len(out[k])} file versions or paths')
    for w in sorted(out[k])[:40]: print('  ', w, 'today' if any(head.get(h) and w in paths[h] for h in blobs if w in paths[h]) else 'ONLY IN HISTORY', 'KB' if k.startswith('embedded') else 'count' if 'gsis' in k else 'line', sorted(out[k][w])[:8])
print(f'\n[real player names] {len(players)} paths; the ones with 3 or more')
cur = {q for h in head for q in [head[h]]}
for w, n in sorted(players.items(), key=lambda x: -len(x[1])):
    if len(n) >= 3: print(f'   {len(n):4d}', w, 'today' if w in cur else 'ONLY IN HISTORY')
print('\nbinary files (looked at separately):', dict(binary))
print('\ncommits:', git('rev-list', '--count', *revs, text=True).strip())
who = collections.Counter(); msg = collections.Counter()
for rec in git('log', '--format=%x01%ae%x02%ce%x02%B', *revs, text=True).split('\x01')[1:]:
    a, c, b = rec.split('\x02')
    who['author: ' + ('assistant' if 'anthropic' in a else 'private address' if 'noreply' not in a else 'noreply')] += 1
    who['committer: ' + ('assistant' if 'anthropic' in c else 'private address' if 'noreply' not in c else 'noreply')] += 1
    if SESS.search(b.encode()): msg['session link in message'] += 1
    if [m for m in EMAIL.findall(b.encode()) if not OKMAIL.search(m)]: msg['address in message'] += 1
    for k, rx in SECRET.items():
        if re.search(rx, b): msg['secret? in message: ' + k] += 1
print(dict(who), dict(msg))
