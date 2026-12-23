"""Shared loaders and interval helpers for the weekly-management experiments.

Inputs   the point-in-time weekly panel built by e-models/weekly/build_panel.py (player-level, never committed).
         A frozen copy is kept in $FFCC_IWEEKLY (default /tmp/i-weekly) so a rebuild elsewhere cannot change results mid-way.
Labels   REAL unless a script says otherwise. Projection = points implied by the weekly consensus positional rank, with the
         rank-to-points curve fitted on EARLIER seasons only (2020 seeds the first curve and is therefore in-sample).
"""
from __future__ import annotations
import functools, json, os, pathlib, shutil, sys
import numpy as np
import pandas as pd
from scipy import stats

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / 'shared' / 'py'))
import ffdata as f  # noqa: E402

WORK = os.environ.get('FFCC_IWEEKLY', '/tmp/i-weekly')
SRC = os.environ.get('FFCC_WORK', '/tmp/weekly')
RESULTS = HERE.parent / 'results'
POS = ['QB', 'RB', 'WR', 'TE']
FIT = {'QB': 32, 'RB': 60, 'WR': 80, 'TE': 36}            # ranks used to fit the rank-to-points curve
TEAM = {'OAK': 'LV', 'SD': 'LAC', 'STL': 'LA', 'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS', 'ARZ': 'ARI', 'BLT': 'BAL', 'CLV': 'CLE', 'HST': 'HOU', 'SL': 'LA'}
PARAMS = json.loads((ROOT / 'shared' / 'params' / 'weekly_dist.json').read_text())
os.makedirs(WORK, exist_ok=True)


def frozen(name):
    p = f'{WORK}/{name}'
    if not os.path.exists(p):
        shutil.copy(f'{SRC}/{name}', p)
    return p


def panel(first=2020) -> pd.DataFrame:
    d = pd.read_parquet(frozen('panel.parquet'))
    return d[(d.season >= first) & (d.week <= 17)].reset_index(drop=True)


# ------------------------------------------------------------------ rank -> points (walk-forward)
def rank_curve(rank, y, grid_max=220):
    """Non-increasing quadratic in sqrt(rank); flat beyond the last fitted rank."""
    x = np.sqrt(np.asarray(rank, float))
    b, *_ = np.linalg.lstsq(np.c_[np.ones_like(x), x, x ** 2], np.asarray(y, float), rcond=None)
    g = np.arange(1, grid_max + 1); s = np.sqrt(g)
    v = np.maximum(np.minimum.accumulate(b[0] + b[1] * s + b[2] * s ** 2), 0.0)
    hi = int(np.max(rank)); v[g > hi] = v[g == hi]
    return lambda r: np.interp(np.asarray(r, float), g, v)


def add_projections(d) -> pd.DataFrame:
    """proj/projrec: points and receptions implied by the last snapshot before the main slate (2020 and early games: Thursday).
    projT/projrecT: the same from the Thursday snapshot, i.e. what was known before the first game of the week."""
    d = d.copy()
    d['early'] = d.kick < d.main_kick
    d['rk_s'] = d.prank_s.where((d.season > 2020) & ~d.early, d.prank_t)
    d['rk_t'] = d.prank_t
    fit_rk = d.prank_s.where(d.season > 2020, d.prank_t)
    for c in ('proj', 'projrec', 'projT', 'projrecT'):
        d[c] = np.nan
    for s in sorted(d.season.unique()):
        if s < 2020:
            continue
        for p in POS:
            past = (d.season < s) & (d.season >= 2020) if s > 2020 else d.season == 2020
            tr = past & (d.pos == p) & d.played & fit_rk.le(FIT[p]) & (~d.early | (d.season == 2020))
            te = (d.season == s) & (d.pos == p)
            cp, cr = rank_curve(fit_rk[tr], d.pts[tr]), rank_curve(fit_rk[tr], d.rec[tr])
            for a, b, r in (('proj', 'projrec', 'rk_s'), ('projT', 'projrecT', 'rk_t')):
                ok = te & d[r].notna()
                d.loc[ok, a], d.loc[ok, b] = cp(d.loc[ok, r]), cr(d.loc[ok, r])
    return d


def own_volatility(d, k=6) -> pd.Series:
    """The popular "boom or bust" number: how wild a player's EARLIER games were around his projections, as a multiplier on the usual
    spread, shrunk toward 1 with k games. Uses strictly earlier weeks only. (w1_volatility.py shows that it predicts nothing.)"""
    a = d.pos.map(lambda p: PARAMS['pos'][p]['sd']['intercept']); b = d.pos.map(lambda p: PARAMS['pos'][p]['sd']['slope'])
    q = d.assign(z2=((d.pts - d.proj) / (a + b * d.proj)) ** 2).sort_values(['gsis_id', 'season', 'week'])
    q['ok'] = (q.played & q.z2.notna()).astype(float); q['z2'] = q.z2.where(q.ok == 1, 0)
    g = q.groupby('gsis_id')
    n, s = g.ok.cumsum() - q.ok, g.z2.cumsum() - q.z2
    return np.sqrt((k + s) / (k + n)).reindex(d.index)


# ------------------------------------------------------------------ rest-of-season ranks, dated
@functools.lru_cache(maxsize=1)
def ros() -> pd.DataFrame:
    """Rest-of-season positional consensus attached to each week: last weekly archive snapshot before that week's Saturday.
    Before mid October 2020 the archive has the combined redraft page instead."""
    e = f.ecr([f'redraft-{p.lower()}' for p in POS] + ['redraft-offense'], '2020-08-01')
    e = e[(e.ecr_type == 'rp') & e.gsis_id.notna() & e.pos.isin(POS)]
    g = f.games(); g = g[(g.game_type == 'REG') & (g.season >= 2020) & (g.week <= 17)]
    out = []
    for (s, w), x in g.groupby(['season', 'week']):
        lim = x.gameday.min() + pd.Timedelta(days=2)
        c = e[(e.scrape_date <= lim) & (e.scrape_date > lim - pd.Timedelta(days=16))]
        if c.empty:
            continue
        c = c[c.scrape_date == c.scrape_date.max()].sort_values('ecr').drop_duplicates(['pos', 'gsis_id'])
        c = c.assign(season=s, week=w, ros_rank=c.groupby('pos').cumcount() + 1)
        out.append(c[['season', 'week', 'pos', 'gsis_id', 'ros_rank', 'ecr', 'sd', 'scrape_date']])
    return pd.concat(out, ignore_index=True).drop_duplicates(['season', 'week', 'gsis_id'])


@functools.lru_cache(maxsize=1)
def team_games() -> pd.DataFrame:
    """One row per team and game: opponent, kickoff (New York), implied totals from the CLOSING line, points allowed."""
    g = f.games(); g = g[g.game_type == 'REG'].copy()
    for c in ('home_team', 'away_team'):
        g[c] = g[c].replace(TEAM)
    g['kick'] = pd.to_datetime(g.gameday.dt.strftime('%Y-%m-%d') + ' ' + g.gametime.fillna('13:00'))
    a = g[['season', 'week', 'kick', 'home_team', 'away_team', 'home_score', 'away_score', 'spread_line', 'total_line']]
    h = a.set_axis(['season', 'week', 'kick', 'team', 'opp', 'pf', 'pa', 'spread', 'total'], axis=1).assign(home=1)
    v = a.set_axis(['season', 'week', 'kick', 'opp', 'team', 'pa', 'pf', 'spread', 'total'], axis=1).assign(home=0)
    v['spread'] = -v.spread
    t = pd.concat([h, v], ignore_index=True)
    t['implied'], t['opp_implied'] = (t.total + t.spread) / 2, (t.total - t.spread) / 2
    return t.sort_values(['season', 'week', 'kick', 'team']).reset_index(drop=True)


# ------------------------------------------------------------------ intervals
def season_ci(values) -> dict:
    """Mean of per-season values with a 95% t interval over seasons. Honest and wide with 5 to 7 seasons."""
    v = np.asarray([x for x in values if np.isfinite(x)], float); n = len(v)
    if n < 2:
        return {'mean': float(v.mean()) if n else None, 'lo': None, 'hi': None, 'seasons': n}
    m, h = v.mean(), stats.t.ppf(.975, n - 1) * v.std(ddof=1) / np.sqrt(n)
    return {'mean': float(m), 'lo': float(m - h), 'hi': float(m + h), 'seasons': n, 'seasonsPositive': int((v > 0).sum())}


def ratio_ci(num, den, season) -> dict:
    """Pooled ratio sum(num)/sum(den) with a delete-one-season jackknife t interval."""
    q = pd.DataFrame({'a': np.asarray(num, float), 'b': np.asarray(den, float), 's': np.asarray(season)}).groupby('s').sum()
    A, B, n = q.a.sum(), q.b.sum(), len(q)
    if B == 0:
        return {'mean': None, 'lo': None, 'hi': None, 'seasons': 0, 'n': 0}
    est = A / B
    if n < 2:
        return {'mean': float(est), 'lo': None, 'hi': None, 'seasons': n, 'n': int(B)}
    jk = (A - q.a) / (B - q.b)
    se = np.sqrt((n - 1) / n * ((jk - jk.mean()) ** 2).sum()); h = stats.t.ppf(.975, n - 1) * se
    return {'mean': float(est), 'lo': float(est - h), 'hi': float(est + h), 'seasons': n, 'n': int(B)}


def rnd(o, k=4):
    if isinstance(o, dict):
        return {str(a): rnd(b, k) for a, b in o.items()}
    if isinstance(o, (list, tuple)):
        return [rnd(b, k) for b in o]
    if isinstance(o, (bool, np.bool_)):
        return bool(o)
    if isinstance(o, (float, np.floating)):
        return None if not np.isfinite(o) else round(float(o), k)
    return int(o) if isinstance(o, np.integer) else o


def save(name, obj):
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / f'{name}.json').write_text(json.dumps(rnd(obj), indent=1) + '\n')
    print('wrote', RESULTS / f'{name}.json')
