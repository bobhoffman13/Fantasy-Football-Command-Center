"""Extra public, dated inputs that the shared loaders do not cover. Everything is written OUTSIDE the repository.

Source: the public DynastyProcess/data git repository (already cloned by shared/py/fetch_data.sh).
  files/archives/fantasypros/rookies-YYYYMMDD.csv, dynasty-overall-YYYYMMDD.csv
        weekly FantasyPros 1QB consensus, Nov 2018 to Apr 2020. Adds the 2019 class before and after its draft.
  files/database.csv @ 5f53964 (9 May 2019), columns draft_rookieadp / draft_2QBrookieadp
        rookie draft position in dynasty rookie drafts ("Mizelle/DLF ADP" 1QB, "TwoQBs.com" 2QB per the repo's own
        dictionary). The file lists only players still tracked in 2019, so 2013-2015 are survivor lists and are dropped.
        2016-2018 are complete enough through about slot 24 to use.
  files/archives/workbooks/adp-collector.xlsx, tabs 'ADP - 1QB_O' and 'ADP - 2QB_O' ONLY
        average position in real 2019 rookie drafts (13 one-QB, 21 two-QB). Other tabs hold personal contact data of the
        people who submitted leagues; they are never read or stored.

Run: python3 -W ignore research/ffcc-2027/c-picks/02_fetch_archive.py
"""
import io, re, subprocess, tempfile, os
import pandas as pd
import lib as L

REPO = f'{L.f.DATA}/repos/dpdata'


def git(*a, text=True):
    r = subprocess.run(['git', '-C', REPO, *a], capture_output=True, text=text, check=True)
    return r.stdout


def split_name(s):
    """'A.J. BrownA. Brown TEN' -> ('A.J. Brown', 'TEN'). FantasyPros concatenates long and short name."""
    s = str(s).strip()
    m = re.match(rf'^(.*)({re.escape(s[0])}\. .*)$', s) if s else None   # greedy: 'J.J. Arcega-WhitesideJ. Arcega...'
    if not m:
        return s, None
    full, rest = m.group(1).strip(), m.group(2)
    last = re.sub(r'\s+(Jr\.?|Sr\.?|II|III|IV|V)$', '', full).split(' ', 1)[-1]
    tm = rest.split(last, 1)[-1].strip() if last in rest else rest.split(' ')[-1]
    return full, tm or None


def rankings():
    names = git('ls-tree', '-r', '--name-only', 'HEAD', 'files/archives/fantasypros/').splitlines()
    out = []
    for n in names:
        m = re.search(r'/(rookies|dynasty-overall)-(\d{8})\.csv$', n)
        if not m:
            continue
        d = pd.read_csv(io.StringIO(git('show', f'HEAD:{n}')), dtype=str)
        d.columns = [c.strip() for c in d.columns]
        who = d.columns[2]
        d = d[d['Avg'].notna()]
        nm = d[who].map(split_name)
        out.append(pd.DataFrame(dict(page=m.group(1), date=pd.Timestamp(m.group(2)), player=[x[0] for x in nm],
                                     team=[x[1] for x in nm], pos=d['Pos'].str.extract(r'^([A-Z]+)')[0].values,
                                     ecr=pd.to_numeric(d['Avg'], errors='coerce').values, sd=pd.to_numeric(d['Std Dev'], errors='coerce').values,
                                     best=pd.to_numeric(d['Best'], errors='coerce').values, worst=pd.to_numeric(d['Worst'], errors='coerce').values)))
    r = pd.concat(out, ignore_index=True).dropna(subset=['ecr'])
    r.to_parquet(L.CACHE / 'fp_archive_2018_2020.parquet')
    return r


def adp():
    d = pd.read_csv(io.StringIO(git('show', '5f53964:files/database.csv')), dtype=str)
    d = d[d.draft_rookieadp.notna() | d.draft_2QBrookieadp.notna()]
    num = lambda c: pd.to_numeric(d[c], errors='coerce')
    a = pd.DataFrame(dict(cls=num('draft_year'), player=d.mergename, pos=d.pos, gsis_id=d.gsis_id, round=num('draft_round'),
                          pick_in_round=num('draft_pick'), adp_1qb=num('draft_rookieadp'), adp_sf=num('draft_2QBrookieadp')))
    a['source'] = 'DLF/TwoQBs ADP via DynastyProcess'
    # 2019: real rookie drafts, aggregated tabs only
    import openpyxl
    with tempfile.TemporaryDirectory() as t:
        p = os.path.join(t, 'adp.xlsx')
        open(p, 'wb').write(git('show', 'HEAD:files/archives/workbooks/adp-collector.xlsx', text=False))
        wb = openpyxl.load_workbook(p, read_only=True, data_only=True)
        got = {}
        for tab, col in (('ADP - 1QB_O', 'adp_1qb'), ('ADP - 2QB_O', 'adp_sf')):
            rows = list(wb[tab].iter_rows(values_only=True))
            x = pd.DataFrame(rows[1:], columns=rows[0])[['name', 'pos', 'ADP', 'Count']]
            x['Count'] = pd.to_numeric(x.Count); x = x[x.Count >= x.Count.max() * 0.5]
            got[col] = x.rename(columns={'name': 'player', 'ADP': col})[['player', 'pos', col]]
    b = got['adp_1qb'].merge(got['adp_sf'], on=['player', 'pos'], how='outer')
    b['cls'] = 2019; b['source'] = 'r/DynastyFF 2019 rookie drafts via DynastyProcess'
    a = pd.concat([a, b], ignore_index=True)
    for c in ('adp_1qb', 'adp_sf'):
        a[c] = pd.to_numeric(a[c], errors='coerce')
    a = a[a.cls >= 2016]
    a.to_parquet(L.CACHE / 'rookie_adp_2016_2019.parquet')
    return a


if __name__ == '__main__':
    r = rankings()
    print('archive', r.shape, r.groupby('page').date.agg(['min', 'max', 'nunique']).to_string())
    a = adp()
    print('adp', a.groupby('cls')[['adp_1qb', 'adp_sf']].count().to_string())
