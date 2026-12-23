"""Adds one more year of consensus: the 2019 files in DynastyProcess's own archive folder.

db_fpecr starts in Dec 2019 and values-players.csv in Apr 2020. The same public repository (already cloned by the
lab) also holds weekly CSV copies of the FantasyPros dynasty (1QB) and redraft (PPR) pages, Nov 2018 to Apr 2020,
under files/archives/fantasypros/. They give (a) a 2019 preseason, so a 2020 forecast has a season to train on, and
(b) 14 more months of 1QB dynasty values.
Weaker proof than the rest: the dates come from the file names (all files were committed together on 2020-06-10).
Output stays outside the repository: $FFCC_SEASON_TMP/archive2019.parquet (default /tmp/season).
"""
import io, os, re, subprocess, sys
import numpy as np, pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'shared', 'py'))
import ffdata as f

TMP = os.environ.get('FFCC_SEASON_TMP', '/tmp/season')
REPO = f'{f.DATA}/repos/dpdata'
DIR = 'files/archives/fantasypros/'
WANT = [('dynasty-overall', None), ('ppr-cheatsheets', None), ('qb-cheatsheets', ('20190827', '20190903')),
        ('ppr-rb-cheatsheets', ('20190827', '20190903')), ('ppr-wr-cheatsheets', ('20190827', '20190903')),
        ('ppr-te-cheatsheets', ('20190827', '20190903'))]
NAME = re.compile(r'^(?P<name>.+?)(?P<abbr>[A-Z]\. .+?)(?: (?P<team>[A-Z]{2,3}))?$')


def split_name(cell):
    """'Saquon BarkleyS. Barkley NYG' -> ('Saquon Barkley', 'NYG'). The short form starts at the LAST 'X. '."""
    s = str(cell).strip()
    hits = [m.start() for m in re.finditer(r'[A-Z]\. ', s)]
    if not hits:
        return s, None
    cut = hits[-1]
    m = re.match(r'^[A-Z]\. (.+?)(?: ([A-Z]{2,3}))?$', s[cut:])
    return s[:cut].strip(), (m.group(2) if m else None)


def norm(name):
    s = re.sub(r"[^a-z ]", '', str(name).lower().replace('-', ' '))
    return re.sub(r'\b(jr|sr|ii|iii|iv|v)\b', '', s).replace(' ', '')


def parse(txt, page):
    raw = pd.read_csv(io.StringIO(txt), dtype=str, engine='python', on_bad_lines='skip', index_col=False)
    namecol = [c for c in raw.columns if '(Team)' in c][0]
    d = raw[pd.to_numeric(raw['Rank'], errors='coerce').notna()].copy()
    nm = d[namecol].map(split_name)
    out = pd.DataFrame({'player': [a for a, _ in nm], 'team': [b for _, b in nm]})
    pos_page = {'qb-cheatsheets': 'QB', 'ppr-rb-cheatsheets': 'RB', 'ppr-wr-cheatsheets': 'WR', 'ppr-te-cheatsheets': 'TE'}
    out['pos'] = pos_page.get(page) or d['Pos'].str.extract(r'([A-Z]+)')[0].to_numpy()
    for a, b in [('ecr', 'Avg'), ('sd', 'Std Dev'), ('best', 'Best'), ('worst', 'Worst')]:
        out[a] = pd.to_numeric(d[b], errors='coerce').to_numpy()
    out['rank'] = pd.to_numeric(d['Rank']).to_numpy()
    return out


def main():
    os.makedirs(TMP, exist_ok=True)
    names = subprocess.run(['git', '-C', REPO, 'ls-tree', '-r', '--name-only', 'HEAD', DIR],
                           capture_output=True, text=True, check=True).stdout.split('\n')
    ids = f.ids()
    ids = ids[ids.position.isin(['QB', 'RB', 'WR', 'TE', 'FB']) & ids.gsis_id.notna()].copy()
    ids['pos'] = ids.position.replace({'FB': 'RB'})
    ids['key'] = ids.name.map(norm)
    ids['dy'] = pd.to_numeric(ids.draft_year, errors='coerce')
    ids = ids[(ids.dy.isna()) | (ids.dy <= 2020)].sort_values('dy', ascending=False)
    m1 = ids.drop_duplicates(['key', 'pos']).set_index(['key', 'pos']).gsis_id.to_dict()
    uniq = ids.drop_duplicates(['key', 'gsis_id']).groupby('key').filter(lambda g: len(g) == 1)
    m2 = uniq.set_index('key').gsis_id.to_dict()          # same name, position changed later (e.g. WR now listed as TE)
    alias = {'robbyanderson': 'robbiechosen', 'mitchtrubisky': 'mitchelltrubisky'}
    gid = lambda p, q: m1.get((norm(p), q)) or m2.get(norm(p)) or m2.get(alias.get(norm(p)))
    out = []
    for page, dates in WANT:
        for n in names:
            m = re.match(re.escape(DIR + page) + r'-(\d{8})\.csv$', n)
            if not m or (dates and m.group(1) not in dates):
                continue
            txt = subprocess.run(['git', '-C', REPO, 'show', f'HEAD:{n}'], capture_output=True, text=True, check=True).stdout
            d = parse(txt, page)
            d['page'], d['date'] = page, pd.Timestamp(m.group(1))
            out.append(d)
    d = pd.concat(out, ignore_index=True)
    d = d[d.pos.isin(f.SKILL)]
    d['gsis_id'] = [gid(p, q) for p, q in zip(d.player, d.pos)]
    top = d[d['rank'] <= 200]
    print(d.groupby('page').date.agg(['nunique', 'min', 'max']))
    print('unmapped among rank<=200: %.3f' % top.gsis_id.isna().mean())
    print(top[top.gsis_id.isna()].groupby(['player', 'pos']).size().sort_values(ascending=False).head(25))
    d.to_parquet(f'{TMP}/archive2019.parquet')


if __name__ == '__main__':
    main()
