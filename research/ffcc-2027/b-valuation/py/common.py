"""Shared helpers for workstream B. Raw data stays outside the repository (see shared/py/ffdata.py)."""
import functools, json, pathlib, sys
import numpy as np, pandas as pd

HERE = pathlib.Path(__file__).resolve().parent
LAB = HERE.parents[1]
sys.path.insert(0, str(LAB / 'shared' / 'py'))
import ffdata as f  # noqa: E402

RESULTS = HERE.parent / 'results'
RESULTS.mkdir(exist_ok=True)
TMP = pathlib.Path('/tmp/b-valuation'); TMP.mkdir(exist_ok=True)     # intermediate tables, never committed
POS = ('QB', 'RB', 'WR', 'TE')
LAST_FULL = 2025                                   # 2026 stops at week 15
LAST_SEEN = 2026                                   # outcome season used only as a hold-out (weeks 1-15)
games_in = lambda s: 16 if s < 2021 else 17        # regular-season games per team


def ecr(pages, first='2019-01-01', last='2026-12-31'):
    """Same rows as ffdata.ecr(), read with pyarrow: the lab's Python environment has no duckdb."""
    pages = [pages] if isinstance(pages, str) else list(pages)
    d = pd.read_parquet(f'{f.DATA}/dp/db_fpecr.parquet', filters=[('page_type', 'in', pages)],
                        columns=['page_type', 'ecr_type', 'player', 'id', 'pos', 'team', 'ecr', 'sd', 'best', 'worst', 'scrape_date']).rename(columns={'id': 'fp_id'})
    d['scrape_date'] = pd.to_datetime(d.scrape_date); d = d[d.scrape_date.between(first, last)].reset_index(drop=True)
    d['gsis_id'] = d.fp_id.map(f.fp_to_gsis()); return d


f.ecr = ecr                                        # every loader in ffdata now uses this reader


def t_ci(x, level=.975):
    """Mean and t interval over a handful of independent units (seasons). A percentile bootstrap over 4 to 6 units is far too narrow."""
    from scipy.stats import t
    x = np.asarray(x, float); x = x[~np.isnan(x)]; n = len(x)
    if n < 2: return float(x.mean()) if n else np.nan, None
    h = t.ppf(level, n - 1) * x.std(ddof=1) / np.sqrt(n); return float(x.mean()), [float(x.mean() - h), float(x.mean() + h)]

# "Fantasy-relevant" = about 1.5x the league-wide starters of a 12-team Superflex league (see replacement.py):
# a player a manager would really start in a bye or injury week. QB is capped at the 32 real jobs.
RELEVANT_N = {'QB': 32, 'RB': 48, 'WR': 72, 'TE': 24}


@functools.lru_cache(maxsize=1)
def births():
    p = pd.read_parquet(f.DATA + '/nflverse/players.parquet')[['gsis_id', 'birth_date', 'rookie_season', 'draft_pick']]
    p = p.dropna(subset=['gsis_id']).drop_duplicates('gsis_id')
    p['birth_date'] = pd.to_datetime(p.birth_date, errors='coerce')
    return p.set_index('gsis_id')


def age_on(gsis, date):
    """Exact age in years on one date."""
    b = pd.to_datetime(pd.Series(np.asarray(gsis)).map(births().birth_date))
    return ((pd.Timestamp(date) - b).dt.days / 365.25).to_numpy()


def season_table(first=1999, last=LAST_FULL, scoring=f.HALF):
    """One row per player-season: pts, gp (games with a stat line), ppg, positional ranks, relevance, integer age on 1 September."""
    w = f.player_weeks(first, last, scoring)
    s = w.groupby(['gsis_id', 'season', 'position'], as_index=False).agg(name=('name', 'last'), pts=('pts', 'sum'), gp=('pts', 'size'), rec=('receptions', 'sum'))
    s = s.rename(columns={'position': 'pos'})
    s['ppg'] = s.pts / s.gp
    d = pd.to_datetime(s.season.astype(str) + '-09-01')
    s['age_exact'] = (d.to_numpy() - s.gsis_id.map(births().birth_date).to_numpy()) / np.timedelta64(1, 'D') / 365.25
    s['age'] = np.floor(s.age_exact).astype('Int64')
    k = ['season', 'pos']
    s['rk_pts'] = s.groupby(k).pts.rank(ascending=False, method='first')
    s['rk_ppg'] = s[s.gp >= 6].groupby(k).ppg.rank(ascending=False, method='first')
    n = s.pos.map(RELEVANT_N)
    s['relevant'] = (s.rk_pts <= n) | (s.rk_ppg.fillna(9999) <= n)
    # scoring environment: mean ppg of the relevant group, so that rule/era drift is not read as ageing
    env = s[(s.rk_ppg <= n)].groupby(k).ppg.mean().rename('env')
    return s.join(env, on=k)


def save(name, obj):
    """JSON with every innermost object or list on one line, so that a result file stays readable and small."""
    plain = json.loads(json.dumps(obj, default=lambda o: o.item() if hasattr(o, 'item') else str(o)).replace('NaN', 'null'))
    flat = lambda o: not isinstance(o, (dict, list)) or all(not isinstance(v, dict) and (not isinstance(v, list) or all(not isinstance(z, (dict, list)) for z in v)) for v in (o.values() if isinstance(o, dict) else o))

    def dump(o, pad=''):
        if flat(o): return json.dumps(o)
        inner = pad + ' '; items = [f'{inner}{json.dumps(k)}: {dump(v, inner)}' for k, v in o.items()] if isinstance(o, dict) else [inner + dump(v, inner) for v in o]
        a, b = '{}' if isinstance(o, dict) else '[]'; return a + '\n' + ',\n'.join(items) + '\n' + pad + b
    (RESULTS / name).write_text(dump(plain) + '\n')
    print('wrote', RESULTS / name)


# ---- identities and the consistent Superflex series -------------------------------------------------------------
def name_key(s):
    return (s.fillna('').str.normalize('NFKD').str.encode('ascii', 'ignore').str.decode('ascii').str.lower().str.replace(r"[.'\-]", '', regex=True)
            .str.replace(r'\s+(jr|sr|ii|iii|iv|v)$', '', regex=True).str.replace(r'\s+', ' ', regex=True).str.strip())


@functools.lru_cache(maxsize=1)
def identity():
    """fp_id or name+position -> one player id. FantasyPros renames players and changes ids around the NFL Draft, so either key alone
    makes a player 'vanish' later (trap found by workstream C, same union-find idea). Returns (map fp_id -> pid, map name|pos -> pid, map pid -> gsis)."""
    a = f.dp_values()[['fp_id', 'player', 'pos']]; b = f.ecr(['dynasty-op', 'dynasty-overall', 'dynasty-offense'])[['fp_id', 'player', 'pos']]
    x = pd.concat([a, b]).drop_duplicates(); x = x[x.pos.isin(POS) & (x.player != 'Player Name')]; x['nk'] = 'n:' + name_key(x.player) + '|' + x.pos; parent = {}

    def find(u):
        while parent.setdefault(u, u) != u: parent[u] = parent[parent[u]]; u = parent[u]
        return u
    x['fp_id'] = x.fp_id.where(x.fp_id.notna(), x.nk)                       # rows without an id are known by name only
    for u, v in set(zip(x.fp_id, x.nk)):
        u, v = find(u), find(v)
        if u != v: parent[max(u, v)] = min(u, v)
    fp = {u: find(u) for u in x.fp_id.unique()}; nk = {u: find(u) for u in x.nk.unique()}; g = f.fp_to_gsis(); gs = {}
    for u, r in fp.items():
        if u in g: gs.setdefault(r, g[u])
    p = pd.read_parquet(f.DATA + '/nflverse/players.parquet')[['gsis_id', 'display_name', 'position', 'last_season']].dropna(subset=['gsis_id'])   # last resort: unique name+position match
    p = p[p.position.isin(POS) & (p.last_season >= 2020)]; p['nk'] = 'n:' + name_key(p.display_name) + '|' + p.position; one = p.drop_duplicates('nk', keep=False).set_index('nk').gsis_id
    for u, r in nk.items():
        if r not in gs and u in one.index: gs[r] = one[u]
    return fp, nk, gs


def add_pid(d):
    fp, nk, gs = identity(); d = d.copy(); d['pid'] = d.fp_id.map(fp).fillna(('n:' + name_key(d.player) + '|' + d.pos).map(nk)); d['gsis_id'] = d.pid.map(gs); return d


@functools.lru_cache(maxsize=1)
def sf_page():
    """Raw FantasyPros Superflex page (16 Oct 2020 on) on DynastyProcess's value scale: one method for the whole period. dp_values() switches
    method between 23 April and 12 May 2021 (before that its 2QB value is modelled from the 1QB page)."""
    e = f.ecr(['dynasty-op']); e = e[e.pos.isin(POS) & (e.player != 'Player Name')]; e = add_pid(e); e['value'] = f.dp_value_from_ecr(e.ecr)
    return e.sort_values('ecr').drop_duplicates(['scrape_date', 'pid'])[['scrape_date', 'pid', 'gsis_id', 'player', 'pos', 'ecr', 'value']].rename(columns={'scrape_date': 'date'})


def sf_asof(date, scrapes=3, days=28):
    """Superflex consensus as of a date: mean rank over the last few scrapes (single scrapes can rest on a handful of experts:
    7 February 2025 correlates only 0.88 with its neighbours). None before the page exists."""
    r = sf_page(); r = r[(r.date <= date) & (r.date > pd.Timestamp(date) - pd.Timedelta(days=days))]
    if r.empty: return None
    r = r[r.date.isin(sorted(r.date.unique())[-scrapes:])]; last = r[r.date == r.date.max()]
    g = r.groupby('pid').agg(gsis_id=('gsis_id', 'first'), player=('player', 'last'), pos=('pos', 'last'), ecr=('ecr', 'mean'), k=('ecr', 'size')).reset_index()
    g = g[g.pid.isin(last.pid) | (g.k >= 2)].sort_values('ecr').reset_index(drop=True); g['value'] = f.dp_value_from_ecr(np.arange(1, len(g) + 1) * .5 + g.ecr * .5); return g
