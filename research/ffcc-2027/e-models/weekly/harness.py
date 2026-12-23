"""Evaluation harness for weekly fantasy predictions (REAL data, walk-forward, season-clustered intervals).

What it gives you
  load()                       the point-in-time panel (built by build_panel.py, kept outside the repository)
  walk_forward()               season splits: fit on earlier seasons, test on the next one
  point_metrics()              MAE, RMSE, rank correlation within week and position
  close_groups(), decide()     start/sit accuracy and points gained on realistic close decisions
  season_ci()                  95% interval that treats whole seasons as the independent unit
  pit_check()                  proves features do not change when the future is deleted
  read_source() + CLI          one command to test a new source against consensus

Test a new source (for example the owner's own PlayerProfiler files, once a season of them exists)
  python3 research/ffcc-2027/e-models/weekly/harness.py eval --name pp --path /private/folder/weekly
Input A, a folder of dated files as the app's PC job writes them:
  <path>/<YYYY-MM-DD>/{qb,flex}.csv   header must contain: Full Name (or Player), Position, Week, Projected Points
                                      optional: Team Abbrev. The folder date is the as-of date (New York time).
Input B, one long CSV: season,week,pos,proj[,as_of],and one id column out of sleeper_id|gsis_id|fantasypros_id|name
  as_of is an ISO timestamp with time zone. Rows without as_of are refused unless --trust-dates is given.
Rules: only rows made BEFORE the player's kickoff count; the last one before the week's main slate is used.
Files stay where they are. Nothing player-level is written into the repository; only aggregates are printed or saved.
"""
from __future__ import annotations
import argparse, glob, json, os, pathlib, re, sys, unicodedata
import numpy as np
import pandas as pd
from scipy import stats

HERE = pathlib.Path(__file__).resolve().parent
WORK = os.environ.get('FFCC_WORK', '/tmp/weekly')
RESULTS = HERE / 'results'
POS = ['QB', 'RB', 'WR', 'TE']
FLEX = ['RB', 'WR', 'TE']
TEST = [2021, 2022, 2023, 2024, 2025, 2026]
# "Startable": roughly the starters of a 12-team Superflex league with 2 RB, 3 WR, 1 TE and 2 flex.
STARTABLE = {'QB': 24, 'RB': 36, 'WR': 54, 'TE': 18}
# A close decision: consensus positional ranks at most this far apart.
WINDOW = {'QB': 4, 'RB': 6, 'WR': 8, 'TE': 4}
FLEX_TOL = 1.0      # flex decision: consensus-implied points at most this far apart


def load(path=None) -> pd.DataFrame:
    return pd.read_parquet(path or f'{WORK}/panel.parquet')


def walk_forward(first_test=2021, last_test=2026):
    """Yields (test_season, function that masks training rows, function that masks test rows)."""
    for s in range(first_test, last_test + 1):
        yield s, (lambda d, s=s: d.season < s), (lambda d, s=s: d.season == s)


# ------------------------------------------------------------------ rank -> points
def rank_curve(rank, y, w=None, grid_max=200):
    """Decreasing smooth curve: quadratic in sqrt(rank), least squares. Chosen walk-forward over six other shapes."""
    x = np.sqrt(np.asarray(rank, float))
    A = np.c_[np.ones_like(x), x, x ** 2]
    w = np.ones_like(x) if w is None else np.sqrt(np.asarray(w, float))
    b, *_ = np.linalg.lstsq(A * w[:, None], np.asarray(y, float) * w, rcond=None)
    g = np.arange(1, grid_max + 1)
    s = np.sqrt(g)
    v = np.maximum(np.minimum.accumulate(b[0] + b[1] * s + b[2] * s ** 2), 0.0)
    hi = int(np.max(rank))
    v[g > hi] = v[g == hi]
    return lambda r: np.interp(np.asarray(r, float), g, v)


RANK_FIT = {'QB': 32, 'RB': 60, 'WR': 80, 'TE': 36}


def consensus_points(d: pd.DataFrame, snap='s', target='pts', played_only=True) -> pd.Series:
    """Points implied by weekly consensus positional rank, curve fitted on EARLIER seasons only.
    snap 't' = Thursday-night archive, 's' = Sunday morning. 2020 has only 't'; it seeds the first curve."""
    out = pd.Series(np.nan, index=d.index)
    rk = d[f'prank_{snap}']
    rk_fit = rk if snap == 't' else rk.where(d.season > 2020, d.prank_t)
    ok = d.played if played_only else pd.Series(True, index=d.index)
    y = d[target] if played_only else d[target].where(d.played, 0.0)
    for s in sorted(d.season.unique()):
        if s < 2020:
            continue
        for p in POS:
            tr = (d.season < s) & (d.season >= 2020) & (d.pos == p) & ok & rk_fit.le(RANK_FIT[p])
            if s == 2020:      # no earlier consensus exists: 2020 itself is only ever used for training
                tr = (d.season == 2020) & (d.pos == p) & ok & rk_fit.le(RANK_FIT[p])
            te = (d.season == s) & (d.pos == p) & rk_fit.notna()
            if tr.sum() < 50 or not te.any():
                continue
            out[te] = rank_curve(rk_fit[tr], y[tr])(rk_fit[te])
    return out


def expert_points(d: pd.DataFrame) -> pd.Series:
    """The strongest FREE baseline: the points figure that ships with the Sunday-morning consensus (r2p_s, full PPR),
    turned into half-PPR points. Fitted per position on earlier seasons: points = a + b * r2p + c * expected catches.
    2021 has no earlier season with this column, so there the plain rule r2p - 0.5 * expected catches is used.
    Players without the figure fall back to the rank curve. Needed for choices ACROSS positions; within a position
    it orders players like the rank does."""
    er = consensus_points(d, 's', target='rec')
    er = (0.5 * er + 0.5 * d.ew8_rec.fillna(er)).where(d.pos != 'QB', 0.0)
    plain = d.r2p_s - 0.5 * er
    out = plain.copy()
    ok = d.played & d.r2p_s.notna() & er.notna() & (d.prank_s <= d.pos.map(RANK_FIT))
    X = lambda i: np.c_[np.ones(len(i)), d.loc[i, 'r2p_s'], er[i]]
    for s in sorted(d.season[d.r2p_s.notna()].unique())[1:]:
        for p in POS:
            tr, te = d.index[ok & (d.season < s) & (d.pos == p)], d.index[(d.season == s) & (d.pos == p) & d.r2p_s.notna() & er.notna()]
            k = 2 if p == 'QB' else 3
            out[te] = X(te)[:, :k] @ np.linalg.lstsq(X(tr)[:, :k], d.pts[tr], rcond=None)[0]
    return out.fillna(consensus_points(d, 's')).clip(lower=0)


# ------------------------------------------------------------------ intervals
def season_ci(values, level=.95) -> dict:
    """Mean of per-season values with a t interval (n = number of seasons). Honest but wide with 5-6 seasons."""
    v = np.asarray([x for x in values if np.isfinite(x)], float)
    n = len(v)
    if n < 2:
        return {'mean': float(v.mean()) if n else None, 'lo': None, 'hi': None, 'seasons': n}
    m, se = v.mean(), v.std(ddof=1) / np.sqrt(n)
    t = stats.t.ppf(.5 + level / 2, n - 1)
    return {'mean': float(m), 'lo': float(m - t * se), 'hi': float(m + t * se), 'seasons': n, 'positive_seasons': int((v > 0).sum())}


def week_boot(week_values: pd.Series, n=2000, seed=11) -> tuple:
    """Percentile interval resampling whole weeks. Narrower: ignores season-to-season drift."""
    rng = np.random.default_rng(seed)
    v = week_values.dropna().to_numpy()
    b = v[rng.integers(0, len(v), (n, len(v)))].mean(1)
    return float(np.percentile(b, 2.5)), float(np.percentile(b, 97.5))


def cluster_ci(df, value, season='season', week='week') -> dict:
    """Average within week, then within season; interval over seasons (t) and over weeks (bootstrap)."""
    w = df.groupby([season, week])[value].mean()
    s = w.groupby(level=0).mean()
    r = season_ci(s)
    r['week_lo'], r['week_hi'] = week_boot(w)
    r['by_season'] = {int(k): round(float(v), 4) for k, v in s.items()}
    r['n'] = int(len(df))
    return r


# ------------------------------------------------------------------ metrics
def point_metrics(d, pred, y='pts') -> dict:
    e = d[y] - d[pred]
    rho = d.groupby(['season', 'week', 'pos']).apply(lambda g: stats.spearmanr(g[y], g[pred])[0] if len(g) > 4 else np.nan)
    by = d.assign(a=e.abs(), s=e ** 2, b=e).groupby('season')[['a', 's', 'b']].mean()
    return {'mae': season_ci(by.a), 'rmse': season_ci(np.sqrt(by.s)), 'bias': season_ci(by.b),
            'spearman': season_ci(rho.groupby(level=0).mean()), 'n': int(len(d))}


def close_groups(d, rank='prank_s', size=2, window=WINDOW, startable=STARTABLE) -> np.ndarray:
    """Every set of `size` same-position players in one week whose consensus ranks lie within the window.
    Returns row positions, best consensus rank first."""
    out = []
    r = d[rank].to_numpy(float)
    for (_, _, p), g in d.groupby(['season', 'week', 'pos']).indices.items():
        g = g[r[g] <= startable[p]]
        g = g[np.argsort(r[g], kind='stable')]
        w = window[p]
        for a in range(len(g)):
            for b in range(a + 1, len(g)):
                if r[g[b]] - r[g[a]] > w:
                    break
                if size == 2:
                    out.append((g[a], g[b]))
                else:
                    for c in range(b + 1, len(g)):
                        if r[g[c]] - r[g[a]] > w:
                            break
                        out.append((g[a], g[b], g[c]))
    return np.array(out, dtype=int).reshape(-1, size)


def flex_groups(d, cons='cons_s', rank='prank_s', tol=FLEX_TOL, startable=STARTABLE, pos=FLEX) -> np.ndarray:
    """Pairs of players at DIFFERENT positions whose consensus-implied points are within `tol`."""
    out = []
    r, c, P = d[rank].to_numpy(float), d[cons].to_numpy(float), d.pos.to_numpy()
    lim = np.array([startable.get(p, 0) for p in P])
    use = np.isin(P, pos) & (r <= lim) & np.isfinite(c)
    for _, g in d.groupby(['season', 'week']).indices.items():
        g = g[use[g]]
        g = g[np.argsort(-c[g], kind='stable')]
        for a in range(len(g)):
            for b in range(a + 1, len(g)):
                if c[g[a]] - c[g[b]] > tol:
                    break
                if P[g[a]] != P[g[b]]:
                    out.append((g[a], g[b]))
    return np.array(out, dtype=int).reshape(-1, 2)


def pick(pred, groups):
    """Row chosen in each group: highest prediction (ties: the earlier member, i.e. the consensus choice)."""
    v = pred[groups]
    v = np.where(np.isfinite(v), v, -np.inf)
    return groups[np.arange(len(groups)), v.argmax(1)]


def decide(d, groups, pred, base, y='pts') -> pd.DataFrame:
    """One row per decision: did `pred` and `base` pick the best player, and points of pred minus base."""
    Y, a, b = d[y].to_numpy(float), pick(d[pred].to_numpy(float), groups), pick(d[base].to_numpy(float), groups)
    best = Y[groups].max(1)
    top = (Y[groups] == best[:, None]).sum(1)          # ties share the credit
    out = pd.DataFrame({'season': d.season.to_numpy()[groups[:, 0]], 'week': d.week.to_numpy()[groups[:, 0]], 'pos': d.pos.to_numpy()[groups[:, 0]],
                        'gain': Y[a] - Y[b], 'hit': (Y[a] == best) / top, 'hit_base': (Y[b] == best) / top,
                        'differs': a != b, 'regret': best - Y[a], 'regret_base': best - Y[b], 'coin': Y[groups].mean(1) - Y[b]})
    return out


def decision_summary(d, groups, pred, base, y='pts') -> dict:
    t = decide(d, groups, pred, base, y)
    diff = t[t.differs]
    s = {'n_decisions': int(len(t)), 'gain_per_decision': cluster_ci(t, 'gain'), 'accuracy': cluster_ci(t, 'hit'),
         'accuracy_base': cluster_ci(t, 'hit_base'), 'share_different': float(t.differs.mean()),
         'coin_flip_vs_base': cluster_ci(t, 'coin'), 'left_on_bench_base': cluster_ci(t, 'regret_base')}
    if len(diff) > 100:
        s['gain_when_different'] = cluster_ci(diff, 'gain')
    s['by_pos'] = {p: {k: v for k, v in cluster_ci(g, 'gain').items() if k != 'by_season'} for p, g in t.groupby('pos') if len(g) > 100}
    return s


# ------------------------------------------------------------------ point-in-time check
def pit_check(build, raw, cutoffs, cols, full=None, tol=1e-9) -> pd.DataFrame:
    """Rebuild features with every outcome from the cutoff week onward deleted; they must equal the full build."""
    full = build(raw) if full is None else full
    rows = []
    for c in cutoffs:
        part = build(raw, cutoff=c)
        a = full[full.k == c].set_index('gsis_id')[cols]
        b = part[part.k == c].drop_duplicates('gsis_id').set_index('gsis_id')
        miss = a.index.difference(b.index)
        a = a.drop(miss)
        b = b.loc[a.index, cols]
        diff = ((a.astype(float) - b.astype(float)).abs() > tol) | (a.isna() != b.isna())
        rows.append({'cutoff': c, 'rows': len(a), 'missing': len(miss), 'changed_cells': int(diff.to_numpy().sum()),
                     'changed_cols': list(diff.columns[diff.any()])})
    return pd.DataFrame(rows)


# ------------------------------------------------------------------ new sources
def norm_name(s: str) -> str:
    s = unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()
    s = re.sub(r"[^a-z ]", '', s.replace('-', ' ').replace('.', ''))
    return re.sub(r'\s+(jr|sr|ii|iii|iv|v)$', '', re.sub(r'\s+', ' ', s).strip())


ALIAS = {'name': ['full name', 'player', 'name', 'player name'], 'pos': ['position', 'pos'], 'team': ['team abbrev', 'team', 'tm'],
         'proj': ['projected points', 'proj', 'projection', 'fpts', 'points'], 'week': ['week', 'wk'], 'season': ['season'], 'as_of': ['as of', 'as_of'],
         'sleeper_id': ['sleeper id', 'sleeper_id'], 'gsis_id': ['gsis id', 'gsis_id'], 'fantasypros_id': ['fantasypros id', 'fantasypros_id']}


def _cols(df):
    low = {re.sub(r'[^a-z0-9]+', ' ', c.lower()).strip(): c for c in df.columns}
    ren = {}
    for k, names in ALIAS.items():
        for n in names:
            n = re.sub(r'[^a-z0-9]+', ' ', n).strip()
            if n in low:
                ren[low[n]] = k
                break
    return df.rename(columns=ren)


def read_source(path, trust_dates=False) -> pd.DataFrame:
    """Returns season, week, pos, proj, as_of and an id or name column. Raises on anything ambiguous."""
    if os.path.isdir(path):
        out = []
        for fn in sorted(glob.glob(f'{path}/*/*.csv')):
            day = pathlib.Path(fn).parent.name
            if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', day) or pathlib.Path(fn).stem not in ('qb', 'flex', 'rb', 'wr', 'te'):
                continue
            x = _cols(pd.read_csv(fn, dtype=str))
            # end of that day would be optimistic; assume the earliest moment the job runs
            x['as_of'] = pd.Timestamp(f'{day} 07:15', tz='America/New_York')
            x['season'] = int(day[:4]) - (1 if int(day[5:7]) < 3 else 0)
            out.append(x)
        if not out:
            raise ValueError('no <YYYY-MM-DD>/{qb,flex}.csv files found')
        d = pd.concat(out, ignore_index=True)
    else:
        d = _cols(pd.read_csv(path, dtype=str))
        if 'as_of' in d:
            d['as_of'] = pd.to_datetime(d.as_of, utc=True).dt.tz_convert('America/New_York')
        elif trust_dates:
            d['as_of'] = pd.NaT
        else:
            raise ValueError('no as_of column: without it nobody can prove the numbers were made before kickoff')
    need = {'season', 'week', 'pos', 'proj'} - set(d.columns)
    if need:
        raise ValueError(f'missing columns: {sorted(need)}')
    for c in ('season', 'week'):
        d[c] = pd.to_numeric(d[c], errors='coerce')
    d['proj'] = pd.to_numeric(d.proj, errors='coerce')
    d = d.dropna(subset=['season', 'week', 'proj'])
    d['season'], d['week'], d['pos'] = d.season.astype(int), d.week.astype(int), d.pos.str.upper().str.strip()
    if not {'gsis_id', 'sleeper_id', 'fantasypros_id', 'name'} & set(d.columns):
        raise ValueError('need one of gsis_id, sleeper_id, fantasypros_id, name')
    return d[d.pos.isin(POS)]


def attach_source(panel, src) -> tuple:
    """Adds column `new` (last value made before the main slate and before the player's own kickoff)."""
    sys.path.insert(0, str(HERE.parents[1] / 'shared' / 'py'))
    import ffdata as f
    s = src.copy()
    if 'gsis_id' not in s:
        i = f.ids()
        if 'sleeper_id' in s:
            s['gsis_id'] = s.sleeper_id.map(dict(i.dropna(subset=['sleeper_id', 'gsis_id'])[['sleeper_id', 'gsis_id']].values))
        elif 'fantasypros_id' in s:
            s['gsis_id'] = s.fantasypros_id.map(f.fp_to_gsis())
        else:
            i = i.dropna(subset=['gsis_id', 'name']).assign(nn=lambda x: x.name.map(norm_name))
            i['pos'] = i.position.replace({'FB': 'RB'})
            seen = set(panel.gsis_id)
            i = i[i.gsis_id.isin(seen)].drop_duplicates(['nn', 'pos'], keep=False)
            s = s.assign(nn=s.name.map(norm_name)).merge(i[['nn', 'pos', 'gsis_id']], how='left', on=['nn', 'pos'])
    matched = float(s.gsis_id.notna().mean())
    s = s.dropna(subset=['gsis_id']).merge(panel[['season', 'week', 'gsis_id', 'kick', 'main_kick']], on=['season', 'week', 'gsis_id'])
    if s.as_of.notna().any():
        late = s.as_of >= s[['kick', 'main_kick']].min(axis=1)
        s = s[~late]
    s = s.sort_values('as_of').drop_duplicates(['season', 'week', 'gsis_id'], keep='last')
    d = panel.merge(s[['season', 'week', 'gsis_id', 'proj']].rename(columns={'proj': 'new'}), how='left', on=['season', 'week', 'gsis_id'])
    return d, matched


def evaluate_source(panel, src, name='new', snap='s') -> dict:
    d, matched = attach_source(panel, src)
    d['cons_s'] = consensus_points(d, snap)
    d = d[d.played & d.after_main & d.new.notna() & d.cons_s.notna()].reset_index(drop=True)
    d['neg'] = -d[f'prank_{snap}']
    st = d[d[f'prank_{snap}'] <= d.pos.map(STARTABLE)].reset_index(drop=True)
    g2, gf = close_groups(st, f'prank_{snap}'), flex_groups(st, 'cons_s', f'prank_{snap}')
    # encompassing regression: does (new - consensus) explain what consensus missed?
    enc = {}
    for s, q in st.groupby('season'):
        x, y = (q.new - q.cons_s), (q.pts - q.cons_s)
        enc[int(s)] = float(np.polyfit(x, y, 1)[0])
    return {'source': name, 'matched_share': matched, 'rows': len(st), 'seasons': sorted(map(int, st.season.unique())),
            'points': {'new': point_metrics(st, 'new'), 'consensus': point_metrics(st, 'cons_s')},
            'close_pairs': decision_summary(st, g2, 'new', 'neg'), 'flex_pairs': decision_summary(st, gf, 'new', 'cons_s'),
            'optimal_weight_on_new': season_ci(list(enc.values())),
            'read_me': 'Positive gain_per_decision with lo > 0 means the source beats consensus. With one season there is no interval.'}


def save(name, obj, meta=None):
    RESULTS.mkdir(exist_ok=True)
    def r(o):
        if isinstance(o, dict):
            return {str(k): r(v) for k, v in o.items()}
        if isinstance(o, (list, tuple)):
            return [r(v) for v in o]
        if isinstance(o, (float, np.floating)):
            return None if not np.isfinite(o) else round(float(o), 4)
        if isinstance(o, (np.integer,)):
            return int(o)
        if isinstance(o, (np.bool_,)):
            return bool(o)
        return o
    if meta:
        obj = {'_meta': meta, **obj}
    (RESULTS / f'{name}.json').write_text(json.dumps(r(obj), indent=1))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    e = sub.add_parser('eval', help='compare a new weekly source with consensus')
    e.add_argument('--name', required=True); e.add_argument('--path', required=True)
    e.add_argument('--trust-dates', action='store_true'); e.add_argument('--out', help='write the aggregate JSON here')
    sub.add_parser('check', help='run the point-in-time check on three weeks')
    a = ap.parse_args()
    if a.cmd == 'eval':
        r = evaluate_source(load(), read_source(a.path, a.trust_dates), a.name)
        txt = json.dumps(r, indent=1, default=float)
        print(txt)
        if a.out:
            pathlib.Path(a.out).write_text(txt)
    else:
        sys.path.insert(0, str(HERE))
        import build_panel as b
        raw = pd.read_pickle(f'{WORK}/raw.pkl')
        cols = [c for g in b.GROUPS.values() for c in g]
        print(pit_check(b.build, raw, [201905, 202301, 202514], cols, full=load()).to_string())


if __name__ == '__main__':
    main()
