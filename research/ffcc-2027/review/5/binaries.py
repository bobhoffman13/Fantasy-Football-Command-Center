"""Chair 5: every picture and font in the public branch and in its history, plus the fonts and pictures embedded in pages: hidden texts
(EXIF, XMP, PNG text, comments), who made it, licence fields inside fonts. Writes all pictures to <folder> as contact sheets to look at.
  python -I review/5/binaries.py <folder outside the repository>"""
import base64, collections, io, os, re, subprocess, sys
from PIL import Image
REPO = subprocess.run(['git', '-C', os.path.dirname(os.path.abspath(__file__)), 'rev-parse', '--show-toplevel'], capture_output=True, text=True).stdout.strip()
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
git = lambda *a: subprocess.run(['git', '-C', REPO, *a], capture_output=True).stdout
seen = {}
for l in git('rev-list', '--objects', '--all').decode().splitlines():
    if ' ' in l:
        h, p = l.split(' ', 1)
        if re.search(r'\.(png|jpe?g|webp|gif|mp4|webm|mov|woff2?|ttf|otf|ico|pdf)$', p, re.I): seen.setdefault(h, p)
        elif p.endswith('.html') and p.startswith('research'): seen.setdefault(h, p)
today = {l.split()[2] for l in git('ls-tree', '-r', 'HEAD').decode().splitlines()}
items = []
for h, p in seen.items():
    raw = git('cat-file', 'blob', h)
    if p.endswith('.html'):
        for i, m in enumerate(re.finditer(rb'data:(image|font|video|application)/([a-z0-9+.-]+);base64,([A-Za-z0-9+/=]+)', raw)): items.append((f'{p}#embedded{i}', h, base64.b64decode(m.group(3)), m.group(2).decode()))
    else: items.append((p, h, raw, p.rsplit('.', 1)[1].lower()))
kinds = collections.Counter((k, 'today' if h in today else 'only in history') for _, h, _, k in items); print(dict(kinds))
pics = []
for p, h, raw, k in items:
    if raw[:4] in (b'wOF2', b'wOFF') or k in ('ttf', 'otf'):
        try:
            from fontTools.ttLib import TTFont
            f = TTFont(io.BytesIO(raw)); n = {i: (f['name'].getDebugName(i) or '')[:110] for i in (0, 1, 13, 14)}; print('FONT', p, len(raw) // 1024, 'KB', n)
        except Exception as e: print('FONT', p, len(raw) // 1024, 'KB', 'not readable here:', type(e).__name__)
        continue
    try: im = Image.open(io.BytesIO(raw)); im.load()
    except Exception as e: print('?', p, k, type(e).__name__); continue
    info = {a: (v if isinstance(v, (int, float, str, tuple)) else f'{len(v)} bytes') for a, v in im.info.items() if a not in ('dpi', 'gamma', 'jfif', 'jfif_version', 'jfif_unit', 'jfif_density', 'progressive', 'progression', 'background', 'loop', 'timestamp', 'duration')}
    exif = dict(im.getexif()); tail = len(raw) - raw.rfind(b'IEND') - 8 if raw[:4] == b'\x89PNG' else 0
    strings = [s for s in re.findall(rb'[\x20-\x7e]{12,}', raw) if re.search(rb'(?i)http|@|/home/|/Users/|author|copyright|gps|iphone|photoshop|software', s)]
    if info or exif or strings or tail > 0: print('PIC', p, 'today' if h in today else 'ONLY IN HISTORY', im.size, info, 'exif', exif, 'texts', [s[:60] for s in strings][:4], 'tail', tail)
    pics.append((p, h, im.convert('RGB')))
print(len(pics), 'pictures')
def sheet(rows, name, w=360, cols=8):
    th = [(p, im.resize((w, max(1, im.height * w // im.width)))) for p, _, im in rows]; H = max(t.height for _, t in th); r = -(-len(th) // cols)
    s = Image.new('RGB', (cols * w, r * H), 'white'); [s.paste(t, ((i % cols) * w, (i // cols) * H)) for i, (_, t) in enumerate(th)]; s.save(f'{out}/{name}.jpg', quality=80); print(name, [p for p, _ in th][:60])
web = [x for x in pics if x[0].endswith('.webp')]
for d in ('broadcast', 'desk', 'war-room'):
    g = [x for x in web if f'/{d}-' in x[0]]; 
    if g: sheet(g, d)
for i, (p, h, im) in enumerate([x for x in pics if not x[0].endswith('.webp')]): im.save(f'{out}/other{i}.png'); print(f'other{i}', p, 'today' if h in today else 'ONLY IN HISTORY', im.size)
