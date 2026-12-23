"""R1 markets: shared code. Identity, dated consensus, cleaned trades, statistics.

Raw rows and every table at league, team or player level stay outside the repository ($FFCC_R1_TMP, default /tmp/r1-markets).
Only aggregates are written to results/. save() refuses anything that looks like a league or franchise id.

Consensus pages used here (the shared loader realleagues.consensus_at(..., '1qb') only starts on 2020-10-16, not in Nov 2018):
  one  1QB overall   Nov 2018 to Dec 2019  weekly CSV copies in the DynastyProcess repository (dates from the file names)
                     Dec 2019 to Oct 2020  page 'dynasty-offense', type 'do'
                     Oct 2020 on           page 'dynasty-overall'
  sf   Superflex     Oct 2020 on           page 'dynasty-op'. Until December 2020 ONE or TWO experts stand behind it (sd = 0), so it is a
                                           consensus only from January 2021 on (SF_GOOD).
"""
from __future__ import annotations
import functools, io, json, os, pathlib, re, subprocess, sys
import numpy as np
import pandas as pd

HERE = pathlib.Path(__file__).resolve().parent
LAB = HERE.parents[1]
sys.path.insert(0, str(LAB / 'shared' / 'py'))
import ffdata as f          # noqa: E402
import realleagues as rl    # noqa: E402

TMP = pathlib.Path(os.environ.get('FFCC_R1_TMP', '/tmp/r1-markets')); TMP.mkdir(parents=True, exist_ok=True)
RESULTS = HERE / 'results'; RESULTS.mkdir(exist_ok=True)
POS = ('QB', 'RB', 'WR', 'TE')
SF_GOOD = pd.Timestamp('2021-01-01')
DRAFT_DAY = {2019: '2019-04-25', 2020: '2020-04-23', 2021: '2021-04-29', 2022: '2022-04-28', 2023: '2023-04-27', 2024: '2024-04-25'}
SEED = 7


# ---------------------------------------------------------------- identity
def name_key(s: pd.Series) -> pd.Series:
    return (s.fillna('').str.normalize('NFKD').str.encode('ascii', 'ignore').str.decode('ascii').str.lower().str.replace(r"[.'\-]", '', regex=True)
            .str.replace(r'\s+(jr|sr|ii|iii|iv|v)$', '', regex=True).str.replace(r'\s+', ' ', regex=True).str.strip())


def split_name(cell):
    """'Saquon BarkleyS. Barkley NYG' -> 'Saquon Barkley': the archive glues long and short name together."""
    s = str(cell).strip(); hits = [m.start() for m in re.finditer(r'[A-Z]\. ', s)]
    return s[:hits[-1]].strip() if hits else s


def union_find(pairs):
    parent = {}

    def find(u):
        while parent.setdefault(u, u) != u:
            parent[u] = parent[parent[u]]; u = parent[u]
        return u
    for a, b in pairs:
        a, b = find(a), find(b)
        if a != b:
            parent[max(a, b)] = min(a, b)            # ids sort before 'n:...', so an id becomes the root
    return find


# ---------------------------------------------------------------- dated consensus
def _archive() -> pd.DataFrame:
    """1QB overall page, 18 Nov 2018 to 21 Apr 2020, from the DynastyProcess repository clone."""
    repo = f'{f.DATA}/repos/dpdata'; git = lambda *a: subprocess.run(['git', '-C', repo, *a], capture_output=True, text=True, check=True).stdout
    out = []
    for n in git('ls-tree', '-r', '--name-only', 'HEAD', 'files/archives/fantasypros/').splitlines():
        m = re.search(r'/dynasty-overall-(\d{8})\.csv$', n)
        if not m: continue
        d = pd.read_csv(io.StringIO(git('show', f'HEAD:{n}')), dtype=str, engine='python', on_bad_lines='skip', index_col=False)
        col = [c for c in d.columns if '(Team)' in c][0]; d = d[pd.to_numeric(d['Avg'], errors='coerce').notna()]
        out.append(pd.DataFrame({'date': pd.Timestamp(m.group(1)), 'player': d[col].map(split_name), 'pos': d['Pos'].str.extract(r'^([A-Z]+)')[0],
                                 'ecr': pd.to_numeric(d['Avg']), 'sd': pd.to_numeric(d['Std Dev'], errors='coerce'), 'fp_id': None}))
    return pd.concat(out, ignore_index=True)


@functools.lru_cache(maxsize=1)
def consensus() -> pd.DataFrame:
    """page, date, pid, fp_id, player, pos, ecr, sd, rk (rank among skill players), prk (rank within position), value (DynastyProcess curve on ecr)."""
    p = TMP / 'consensus.parquet'
    if p.exists(): return pd.read_parquet(p)
    e = pd.read_parquet(f'{f.DATA}/dp/db_fpecr.parquet', filters=[('page_type', 'in', ['dynasty-op', 'dynasty-overall', 'dynasty-offense'])],
                        columns=['page_type', 'ecr_type', 'player', 'id', 'pos', 'ecr', 'sd', 'scrape_date']).rename(columns={'id': 'fp_id', 'scrape_date': 'date'})
    e['date'] = pd.to_datetime(e.date); e = e[e.ecr_type.isin(['do', 'dsf']) & (e.player != 'Player Name')]
    e['page'] = np.where(e.page_type.eq('dynasty-op'), 'sf', 'one')
    a = _archive().assign(page='one'); have = np.sort(e[e.page.eq('one')].date.unique())   # the live page has a 41-day hole in early 2020: archive dates fill it
    gap = {d: np.abs((have - np.datetime64(d)) / np.timedelta64(1, 'D')).min() for d in a.date.unique()}; a = a[a.date.map(gap) > 3]
    x = pd.concat([a, e[['page', 'date', 'player', 'pos', 'ecr', 'sd', 'fp_id']]], ignore_index=True); x['pos'] = x.pos.replace({'FB': 'RB'}); x = x[x.pos.isin(POS)].dropna(subset=['ecr'])
    x['pid'] = _link(x)
    x = x.sort_values(['page', 'date', 'ecr']).drop_duplicates(['page', 'date', 'pid'])
    g = x.groupby(['page', 'date']); x['rk'] = g.cumcount() + 1; x['prk'] = x.groupby(['page', 'date', 'pos']).cumcount() + 1
    x['value'] = f.dp_value_from_ecr(x.ecr); x = x.reset_index(drop=True); x.to_parquet(p)
    return x


def _link(x: pd.DataFrame) -> pd.Series:
    """One id per player across renamed players and changed ids (trap found by workstream C). Namesakes drafted 3+ years apart stay separate."""
    ids = f.ids().dropna(subset=['fp_id']).drop_duplicates('fp_id').set_index('fp_id'); yr = pd.to_numeric(ids.draft_year, errors='coerce')
    nm = name_key(x.player) + '|' + x.pos; y = x.fp_id.map(yr)
    span = pd.DataFrame({'nm': nm, 'y': y}).dropna().drop_duplicates().groupby('nm').y.agg(['min', 'max']); clash = set(span.index[span['max'] - span['min'] >= 3])
    young = nm.isin(clash) & (y > nm.map(span['min']) + 2); nm = 'n:' + nm.where(~young, nm + '|young')
    find = union_find({(a, b) for a, b in zip(x.fp_id, nm) if isinstance(a, str)})
    pid = nm.map({n: find(n) for n in nm.unique()}); link = {'fp': {a: find(a) for a in x.fp_id.dropna().unique()}, 'nm': {n: find(n) for n in nm.unique()}}
    (TMP / 'link.json').write_text(json.dumps(link)); return pid


@functools.lru_cache(maxsize=1)
def _linkmap():
    consensus(); return json.loads((TMP / 'link.json').read_text())


def pid_of(fp_id: pd.Series, name: pd.Series, pos: pd.Series) -> pd.Series:
    """Player id used by consensus(); a player never seen on any page gets 'x:' + name."""
    m = _linkmap(); nm = 'n:' + name_key(name) + '|' + pos.fillna('')
    return fp_id.map(m['fp']).fillna(nm.map(m['nm'])).fillna('x:' + nm)


@functools.lru_cache(maxsize=4)
def snapdates(page: str) -> np.ndarray:
    d = consensus(); return np.sort(d.loc[d.page.eq(page), 'date'].unique()).astype('datetime64[D]')


def snap_known(ts, page='one', max_age=21) -> pd.Series:
    """Latest snapshot dated strictly before the day of ts (UTC): a page scraped on the trade day may be newer than the trade."""
    d = pd.to_datetime(pd.Series(np.asarray(ts))); d = d.dt.tz_localize(None) if d.dt.tz is not None else d
    day = d.values.astype('datetime64[D]'); s = snapdates(page); i = np.searchsorted(s, day, side='left') - 1
    snap = pd.Series(np.where(i >= 0, s[np.clip(i, 0, None)], np.datetime64('NaT'))).astype('datetime64[ns]')
    return snap.where((pd.Series(day).astype('datetime64[ns]') - snap).dt.days <= max_age)


def snap_near(ts, page='one', tol=21) -> pd.Series:
    """Snapshot nearest to a later date (for outcomes), within tol days."""
    d = pd.to_datetime(pd.Series(np.asarray(ts))); d = d.dt.tz_localize(None) if d.dt.tz is not None else d
    day = d.values.astype('datetime64[D]'); s = snapdates(page); i = np.clip(np.searchsorted(s, day), 1, len(s) - 1)
    pick = np.where((day - s[i - 1]) <= (s[i] - day), s[i - 1], s[i]); snap = pd.Series(pick).astype('datetime64[ns]')
    return snap.where((pd.Series(day).astype('datetime64[ns]') - snap).dt.days.abs() <= tol)


def lookup(snap: pd.Series, pid: pd.Series, page='one', cols=('ecr', 'rk', 'prk', 'value', 'sd')) -> pd.DataFrame:
    c = consensus(); c = c[c.page.eq(page)][['date', 'pid', *cols]]
    out = pd.DataFrame({'date': pd.to_datetime(np.asarray(snap)), 'pid': np.asarray(pid)}).merge(c, on=['date', 'pid'], how='left')
    out['ranked'] = out[cols[0]].notna(); out['has_snap'] = out.date.notna(); return out.drop(columns=['date', 'pid'])


# ---------------------------------------------------------------- output
def clean_json(o):
    if isinstance(o, dict): return {str(k): clean_json(v) for k, v in o.items()}
    if isinstance(o, (list, tuple, np.ndarray)): return [clean_json(v) for v in o]
    if isinstance(o, (bool, np.bool_)): return bool(o)
    if isinstance(o, (int, np.integer)): return int(o)
    if isinstance(o, (float, np.floating)):
        return None if not np.isfinite(o) else float(f'{float(o):.4g}') if abs(o) < 1000 else round(float(o))
    return o if o is None or isinstance(o, str) else str(o)


def unsafe_text(txt: str) -> list:
    """Things that must never reach the public repository: league ids, league or franchise names."""
    bad = [w for w in ('SafeLeagues', 'franchise_name', 'league_name', '"league_id"', '"franchise_id"') if w.lower() in txt.lower()]
    ids = set(rl.leagues().league_id.astype(str)); bad += sorted({m for m in re.findall(r'(?<![\d.])\d{5}(?![\d.])', txt) if m in ids})
    return bad


def save(name: str, obj, compact_depth=3):
    """Aggregates only. Innermost objects on one line so that the files stay readable."""
    o = clean_json(obj); flat = lambda v: not isinstance(v, (dict, list)) or all(not isinstance(z, (dict, list)) for z in (v.values() if isinstance(v, dict) else v))

    def dump(v, pad=''):
        if flat(v): return json.dumps(v)
        inner = pad + ' '; items = [f'{inner}{json.dumps(k)}: {dump(z, inner)}' for k, z in v.items()] if isinstance(v, dict) else [inner + dump(z, inner) for z in v]
        a, b = '{}' if isinstance(v, dict) else '[]'; return a + '\n' + ',\n'.join(items) + '\n' + pad + b
    txt = dump(o) + '\n'; numbers = [n for n in unsafe_text(txt) if not n.isdigit()]
    if numbers: raise ValueError(f'refusing to write {name}: {numbers}')
    (RESULTS / name).write_text(txt); print('wrote', name, len(txt), 'bytes')


# ---------------------------------------------------------------- statistics
def wquantile(x, q, w=None):
    """Weighted quantiles (q scalar or list)."""
    x = np.asarray(x, float); w = np.ones(len(x)) if w is None else np.asarray(w, float); i = np.argsort(x); x, w = x[i], w[i]; k = np.cumsum(w) - .5 * w
    return np.interp(np.atleast_1d(q) * w.sum(), k, x) if w.sum() > 0 else np.full(len(np.atleast_1d(q)), np.nan)


def cluster_weights(ids, rng):
    """One Poisson(1) weight per cluster, spread to its rows. The product over several cluster kinds is the multiway bootstrap (Owen and Eckles 2012)."""
    u, i = np.unique(np.asarray(ids).astype(str), return_inverse=True); return rng.poisson(1.0, len(u))[i].astype(float)


def multiway_ci(stat, clusters, B=400, seed=SEED, level=95):
    """stat(weights) -> number or array; clusters = list of id arrays (asset, month, league ...). Percentile interval."""
    rng = np.random.default_rng(seed); out = []
    for _ in range(B):
        w = np.ones(len(clusters[0]))
        for c_ in clusters: w = w * cluster_weights(c_, rng)
        if w.sum() > 0: out.append(stat(w))
    a = np.asarray(out, float); lo = (100 - level) / 2; return np.nanpercentile(a, [lo, 100 - lo], axis=0)


def n_eff(ids):
    """Effective number of clusters (inverse Herfindahl): 100 trades of one player count as one."""
    s = pd.Series(np.asarray(ids).astype(str)).value_counts(normalize=True); return float(1 / (s ** 2).sum())
