"""Run before every push of this PUBLIC repository. Exit code 1 = do not push.
Checks research/ffcc-2027 for secrets, e-mail addresses, raw data files, oversized files, league/user ids that look
real, and files that name many real NFL players (possible player-level expert rankings)."""
import csv, os, pathlib, re, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]
DATA = os.environ.get('FFCC_DATA', '/home/claude/data')
SECRET = re.compile(r'(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9-]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|xox[baprs]-[A-Za-z0-9-]{10,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.|(?i:password|api[_-]?key|token)\s*[:=]\s*["\'][^"\'\s]{12,}["\'])')
EMAIL = re.compile(r'[A-Za-z0-9._%+-]+@(?!example\.)[A-Za-z0-9-]+\.(?:com|net|org|io|dev)\b')
LEAGUE_ID = re.compile(r'(?<![\d.])(?!11000000000000000)\d{18}(?![\d.])')
RAW = {'.parquet', '.csv', '.gz', '.feather', '.rds', '.sqlite', '.db', '.zip', '.pkl', '.npy', '.npz'}
names = set()
f = pathlib.Path(DATA) / 'dp' / 'db_playerids.csv'
if f.exists():
    with open(f, newline='', encoding='utf8') as h:
        for r in csv.DictReader(h):
            if r['position'] in ('QB', 'RB', 'WR', 'TE') and (r.get('draft_year') or '0') >= '2008' and ' ' in r['name'] and len(r['name']) > 8: names.add(r['name'])
name_re = re.compile(r"[A-Z][A-Za-z.'’-]+ [A-Z][A-Za-z.'’-]+(?: (?:Jr\.|Sr\.|II|III|IV))?")
tracked = subprocess.run(['git', '-C', str(ROOT), 'ls-files', '-co', '--exclude-standard', '.'], capture_output=True, text=True).stdout.split('\n')
stop, warn = [], []
for rel in filter(None, tracked):
    p = ROOT / rel
    if not p.is_file() or p.name == 'public_safety_scan.py': continue
    size = p.stat().st_size
    if p.suffix.lower() in RAW: stop.append(f'raw data file: {rel} ({size // 1024} KB)')
    if size > 1_500_000: stop.append(f'too large: {rel} ({size // 1024} KB)')
    if p.suffix.lower() in {'.png', '.jpg', '.woff2', '.mp4', '.webm', '.webp'}: continue
    t = p.read_text(encoding='utf8', errors='ignore')
    t2 = re.sub(r'data:[a-z]+/[a-z0-9+-]+;base64,[A-Za-z0-9+/=]+', '', t)
    for m in SECRET.finditer(t2): stop.append(f'possible secret in {rel}: {m.group(0)[:6]}...')
    for m in set(EMAIL.findall(t2)): stop.append(f'e-mail address in {rel}: {m[:3]}...')
    for m in set(LEAGUE_ID.findall(t2)): warn.append(f'18-digit id in {rel} ({m[:4]}...)')
    found = {n for n in set(name_re.findall(t2)) if n in names}
    if len(found) > 12: stop.append(f'{len(found)} real player names in {rel}')
    elif len(found) > 3: warn.append(f'{len(found)} real player names in {rel}: check they are box-score examples, not rankings')
print('\n'.join(['STOP ' + s for s in stop] + ['warn ' + w for w in warn]) or 'clean'); print(f'{len([x for x in tracked if x])} files, name list {len(names)}')
sys.exit(1 if stop else 0)
