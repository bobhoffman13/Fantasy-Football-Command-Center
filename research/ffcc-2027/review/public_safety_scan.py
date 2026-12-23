"""Run before every push of this PUBLIC repository. Exit code 1 = do not push.
    python review/public_safety_scan.py                    the files of the lab as they are on disk
    python review/public_safety_scan.py --root <folder>    an exported copy (what a commit really contains)
Checks for secrets, e-mail addresses, raw data files, oversized files, league/user ids that look real, files that name many real NFL
players (possible player-level expert rankings), names of real fantasy teams or leagues from the public archive (they belong to other
people), and phrases that concern only the owner. Three of these checks need lists that must not be public themselves:
    FFCC_DATA     raw data with the list of real player names
    FFCC_MFL      the public archive with real team and league names
    FFCC_PRIVATE  a text file outside the repository, one pattern a line: what concerns only the owner
A missing list stops the scan. --without-lists goes on without them and says so; then a person has to read the changes."""
import argparse, csv, glob, os, pathlib, re, subprocess, sys
A = argparse.ArgumentParser(); A.add_argument('--root'); A.add_argument('--without-lists', action='store_true'); ARG = A.parse_args()
ROOT = pathlib.Path(ARG.root).resolve() if ARG.root else pathlib.Path(__file__).resolve().parents[1]
def first(var, *places): return next((p for p in [os.environ.get(var), *places] if p and pathlib.Path(p).exists()), None)
DATA = first('FFCC_DATA', '/home/claude/data', '/home/user/ffcc-data'); MFL = first('FFCC_MFL', '/home/user/dynastyprocess/data-mfl_public'); PRIVATE = first('FFCC_PRIVATE', '/home/user/ffcc-private-phrases.txt')
SECRET = re.compile(r'(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9-]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|xox[baprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.|(?i:password|api[_-]?key|token)\s*[:=]\s*["\'](?!synthetic-|fake-|example-)[^"\'\s]{12,}["\'])')
EMAIL = re.compile(r'[A-Za-z0-9._%+-]+@(?!example\.)[A-Za-z0-9-]+\.(?:com|net|org|io|dev)\b')
LEAGUE_ID = re.compile(r'(?<![\d.])(?!11000000000000000)\d{18}(?![\d.])')
RAW = {'.parquet', '.csv', '.gz', '.feather', '.rds', '.sqlite', '.db', '.zip', '.pkl', '.npy', '.npz'}
stop, warn = [], []
def missing(what): (warn if ARG.without_lists else stop).append(f'{what}: not checked, the list is missing on this machine')

names = set(); f = pathlib.Path(DATA or '/nonexistent') / 'dp' / 'db_playerids.csv'
if f.exists():
    with open(f, newline='', encoding='utf8') as h:
        for r in csv.DictReader(h):
            if r['position'] in ('QB', 'RB', 'WR', 'TE') and (r.get('draft_year') or '0') >= '2008' and ' ' in r['name'] and len(r['name']) > 8: names.add(r['name'])
if len(names) < 1000: missing(f'real player names (found {len(names)})')
name_re = re.compile(r"[A-Z][A-Za-z.'’-]+ [A-Z][A-Za-z.'’-]+(?: (?:Jr\.|Sr\.|II|III|IV))?")

COMMON = {'Practice Squad'}  # ordinary football words that some real team also uses as its name
people = set()  # franchise and league names of real managers: must never appear here
try:
    import pyarrow.parquet as pq
    for kind, col in (('standings', 'franchise_name'), ('draft', 'franchise_name'), ('transactions', 'franchise_name'), ('league', 'league_name')):
        for x in glob.glob(f'{MFL}/safeleagues/{kind}/year=*/*.parquet'):
            if col in pq.read_schema(x).names: people |= {n.strip() for n in pq.read_table(x, columns=[col]).column(0).unique().to_pylist() if n}
    people = {n for n in people if len(n) >= 12 and ' ' in n} - COMMON
except ImportError: pass
if len(people) < 500: missing(f'real team and league names (found {len(people)})')

private = [re.compile(x.strip(), re.I) for x in open(PRIVATE, encoding='utf8') if x.strip() and not x.startswith('#')] if PRIVATE else []
if not private: missing('phrases that concern only the owner')

if ARG.root: tracked = [str(p.relative_to(ROOT)) for p in ROOT.rglob('*') if p.is_file()]
else: tracked = [x for x in subprocess.run(['git', '-C', str(ROOT), 'ls-files', '-co', '--exclude-standard', '.'], capture_output=True, text=True).stdout.split('\n') if x]
if not tracked: stop.append('no files found: wrong folder?')
for rel in tracked:
    p = ROOT / rel
    if not p.is_file() or p.name == 'public_safety_scan.py': continue
    size = p.stat().st_size
    if p.suffix.lower() in RAW: stop.append(f'raw data file: {rel} ({size // 1024} KB)')
    if size > (2_200_000 if str(rel).startswith('k-ux/gallery/') and p.suffix == '.mp4' else 1_500_000): stop.append(f'too large: {rel} ({size // 1024} KB)')
    if p.suffix.lower() in {'.png', '.jpg', '.woff2', '.mp4', '.webm', '.webp'}: continue
    t = p.read_text(encoding='utf8', errors='ignore')
    t2 = re.sub(r'data:[a-z]+/[a-z0-9+-]+;base64,[A-Za-z0-9+/=]+', '', t)
    for m in SECRET.finditer(t2): stop.append(f'possible secret in {rel}: {m.group(0)[:6]}...')
    for m in set(EMAIL.findall(t2)): stop.append(f'e-mail address in {rel}: {m[:3]}...')
    for m in set(LEAGUE_ID.findall(t2)): warn.append(f'18-digit id in {rel} ({m[:4]}...)')
    for i, x in enumerate(private):
        if m := x.search(t2): stop.append(f'only for the owner: {rel}:{t2.count(chr(10), 0, m.start()) + 1} (pattern {i + 1})')
    hits = [n for n in people if n in t2] if people else []
    if hits: stop.append(f'{len(hits)} real fantasy team or league names in {rel}: {hits[0][:5]}...')
    found = {n for n in set(name_re.findall(t2)) if n in names}
    if len(found) > 12: stop.append(f'{len(found)} real player names in {rel}')
    elif len(found) > 3: warn.append(f'{len(found)} real player names in {rel}: check they are box-score examples, not rankings')
print('\n'.join(['STOP ' + s for s in stop] + ['warn ' + w for w in warn]) or 'clean'); print(f'{len(tracked)} files, name list {len(names)}, real team names {len(people)}, private phrases {len(private)}')
sys.exit(1 if stop else 0)
