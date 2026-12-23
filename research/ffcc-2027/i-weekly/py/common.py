"""Shared base table for every experiment in this folder (REAL data, kept outside the repository).

One row per (season, week, player) for QB/RB/WR/TE, 2020 to 2026 week 15, with what a manager could know before kickoff:
expert consensus of the week, the points it implies (curve fitted on OTHER, earlier seasons), its spread, kickoff time,
injury report; and what happened: points, receptions, played or not.

Input: the point-in-time panel of e-models/weekly/build_panel.py ($FFCC_WORK/panel.parquet, default /tmp/weekly).
Output: $I_WORK/base.parquet (default /tmp/i-weekly). It holds player-level expert rankings: never copy it into the repository.

Two snapshots are used, each only for the players for whom it is the last look before kickoff:
  * Sunday morning (2021 on) for players whose game starts with the main slate or later
  * Thursday evening for everybody else (Thursday, Friday, Saturday and morning games), and for all of 2020
"""
from __future__ import annotations
import json, os, pathlib, sys
import numpy as np
import pandas as pd
from scipy import stats

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
RESULTS = ROOT / 'results'
sys.path[:0] = [str(HERE), str(ROOT.parent / 'shared' / 'py')]
import ffdata as f  # noqa: E402

E_WORK = os.environ.get('FFCC_WORK', '/tmp/weekly')
WORK = os.environ.get('I_WORK', '/tmp/i-weekly')
POS = ['QB', 'RB', 'WR', 'TE']
RANK_FIT = {'QB': 32, 'RB': 60, 'WR': 80, 'TE': 36}
STARTABLE = {'QB': 24, 'RB': 36, 'WR': 54, 'TE': 18}
SEASONS = [2020, 2021, 2022, 2023, 2024, 2025, 2026]


def rank_curve(rank, y, grid_max=200):
    """Decreasing smooth curve, quadratic in sqrt(rank) (same shape as e-models/weekly/harness.py)."""
    x = np.sqrt(np.asarray(rank, float))
    A = np.c_[np.ones_like(x), x, x ** 2]
    b, *_ = np.linalg.lstsq(A, np.asarray(y, float), rcond=None)
    g = np.arange(1, grid_max + 1)
    s = np.sqrt(g)
    v = np.maximum(np.minimum.accumulate(b[0] + b[1] * s + b[2] * s ** 2), 0.0)
    hi = int(np.max(rank))
    # beyond the fitted range keep falling gently instead of staying flat, so ranks still order players
    tail = v[hi - 1] * np.exp(-(g - hi) / 40.0)
    v = np.where(g > hi, tail, v)
    return lambda r: np.interp(np.asarray(r, float), g, v)


def train_seasons(s):
    """Seasons used to fit the curves for test season s: all earlier ones; 2020 has none, so it borrows 2021 to 2023."""
    return [2021, 2022, 2023] if s == 2020 else [x for x in SEASONS if x < s]


def sd_fit(mu, r):
    """sd = a + b * projection from root mean squares in equal-count bins."""
    q = pd.qcut(pd.Series(mu).rank(method='first'), 10, labels=False).to_numpy()
    m = np.array([mu[q == i].mean() for i in range(10)])
    s = np.array([np.sqrt(np.mean(r[q == i] ** 2)) for i in range(10)])
    b, a = np.polyfit(m, s, 1)
    return float(a), float(b)


def attach_projection(d, y='pts', name='proj'):
    """Points implied by the rank of the last look before kickoff, given that he plays, and the weekly spread around it."""
    d[name], d[f'{name}_sd'] = np.nan, np.nan
    for s in sorted(d.season.unique()):
        tr0 = d[d.season.isin(train_seasons(s)) & d.played & d['rank'].notna()]
        for p in POS:
            tr = tr0[(tr0.pos == p) & (tr0['rank'] <= RANK_FIT[p])]
            c = rank_curve(tr['rank'], tr[y])
            te = (d.season == s) & (d.pos == p) & d['rank'].notna()
            mu = c(tr['rank'])
            a, b = sd_fit(mu, tr[y].to_numpy() - mu)
            d.loc[te, name] = c(d.loc[te, 'rank'])
            d.loc[te, f'{name}_sd'] = np.maximum(a + b * d.loc[te, name], 1.5)
    return d


FIX = {'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS', 'OAK': 'LV', 'SD': 'LAC', 'STL': 'LA'}


def missing_2020() -> pd.DataFrame:
    """Weekly and rest-of-season positional ranks for 2020 weeks 1 to 5 and 13, which the panel lacks (other page names, moved game)."""
    day = {1: '2020-09-10', 2: '2020-09-17', 3: '2020-09-24', 4: '2020-10-01', 5: '2020-10-08', 13: '2020-12-03'}
    w = f.ecr(['weekly-offense', 'weekly-qb', 'weekly-rb', 'weekly-wr', 'weekly-te'], '2020-09-01', '2020-12-31')
    r = f.ecr(['redraft-offense', 'redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te'], '2020-09-01', '2020-12-31')
    out = []
    for wk, dt in day.items():
        a = w[(w.scrape_date == dt) & (w.ecr_type == 'wp') & w.pos.isin(POS)].dropna(subset=['gsis_id']).sort_values('ecr').drop_duplicates('gsis_id')
        a = a.assign(week=wk, prank_t=a.groupby('pos').ecr.rank(method='first'))
        b = r[(r.scrape_date == dt) & (r.ecr_type == 'rp') & r.pos.isin(POS)].dropna(subset=['gsis_id']).sort_values('ecr').drop_duplicates('gsis_id')
        b = b.assign(ros_rank=b.groupby('pos').ecr.rank(method='first'))
        a = a.merge(b[['gsis_id', 'ros_rank', 'sd']].rename(columns={'sd': 'ros_sd'}), how='left', on='gsis_id')
        out.append(a)
    x = pd.concat(out, ignore_index=True)
    x['team'] = x.team.replace(FIX)
    return x.rename(columns={'ecr': 'ecr_t', 'sd': 'esd_t', 'best': 'best_t', 'worst': 'worst_t'})[['week', 'gsis_id', 'pos', 'team', 'ecr_t', 'esd_t', 'best_t', 'worst_t', 'prank_t', 'ros_rank', 'ros_sd']]


def build() -> pd.DataFrame:
    p = pd.read_parquet(f'{E_WORK}/panel.parquet')
    d = p[p.season >= 2020].copy()
    m = missing_2020()
    x = d[d.season == 2020].reset_index().merge(m.drop(columns=['pos', 'team']), on=['week', 'gsis_id'], suffixes=('', '_m')).set_index('index')
    for c in ('ecr_t', 'esd_t', 'best_t', 'worst_t', 'prank_t', 'ros_rank', 'ros_sd'):
        d.loc[x.index, c] = x[f'{c}_m']
    game = d[d.season == 2020].drop_duplicates(['week', 'team'])[['season', 'week', 'team', 'opp', 'home', 'kick', 'main_kick', 'after_main', 'spread', 'total', 'implied']]
    have = set(zip(d[d.season == 2020].week, d[d.season == 2020].gsis_id))
    new = m[[(w, g) not in have for w, g in zip(m.week, m.gsis_id)]].merge(game, on=['week', 'team'])   # ranked, not on any report, did not play
    d = pd.concat([d, new.assign(played=False)], ignore_index=True)
    for c in ('prac_full', 'prac_lim', 'prac_dnp'):
        d[c] = d[c].fillna(0)
    d['after_main'] = d.after_main.astype(bool)
    sunday = d.after_main & (d.season >= 2021)
    d['played'] = d.played.fillna(False).astype(bool)
    d['snap'] = np.where(sunday, 'sun', 'thu')
    d['rank'] = np.where(sunday, d.prank_s, d.prank_t)
    d['ecr'] = np.where(sunday, d.ecr_s, d.ecr_t)
    d['ecr_sd'] = np.where(sunday, d.esd_s, d.esd_t)
    d['best'] = np.where(sunday, d.best_s, d.best_t)
    d['worst'] = np.where(sunday, d.worst_s, d.worst_t)
    for c in ('pts', 'pts_ppr', 'rec'):
        d[c] = d[c].fillna(0.0).where(d.played, 0.0)
    d['pts_tep'] = d.pts + np.where(d.pos == 'TE', 0.5 * d.rec, 0.0)
    d['ina'] = d.rstatus.eq('INA')
    st = d.report_status.fillna('')
    d['status'] = np.select([st.eq('Questionable'), st.eq('Doubtful'), st.eq('Out')], ['Q', 'D', 'O'], '')
    d['practice'] = np.select([d.prac_full == 1, d.prac_lim == 1, d.prac_dnp == 1], ['Full', 'Limited', 'DNP'], '')
    d['kick_min'] = (d.kick - d.main_kick).dt.total_seconds() / 60.0     # minutes after the main slate
    d = attach_projection(d, 'pts', 'proj')
    d = attach_projection(d, 'pts_ppr', 'projp')
    d = attach_projection(d, 'pts_tep', 'projt')
    keep = ['season', 'week', 'gsis_id', 'pos', 'team', 'opp', 'home', 'kick_min', 'after_main', 'snap', 'rank', 'ecr', 'ecr_sd', 'best', 'worst',
            'prank_s', 'prank_t', 'proj', 'proj_sd', 'projp', 'projp_sd', 'projt', 'projt_sd', 'ros_rank', 'ros_sd', 'owned_s', 'played', 'ina', 'status',
            'practice', 'rstatus', 'pts', 'pts_ppr', 'pts_tep', 'rec', 'ew4_ashare', 'ew4_tshare', 'ew4_tgt', 'ew8_pts', 'ew4_pts', 'ew4_xfp', 'ew8_xfp', 'std_var', 'std_n', 'std_pts', 'spread', 'total', 'implied', 'opp_allow', 'opp_allow_x', 'age', 'exp', 'draft_pick', 'xfp_now', 'offense_snaps', 'snap_now', 'ew4_snap', 'career_g', 'prior']
    d = d[keep].sort_values(['season', 'week', 'pos', 'rank', 'gsis_id']).reset_index(drop=True)
    d.to_parquet(f'{WORK}/base.parquet')
    return d


def load() -> pd.DataFrame:
    fn = f'{WORK}/base.parquet'
    return pd.read_parquet(fn) if os.path.exists(fn) else build()


# ------------------------------------------------------------------ intervals and output
def season_t(v, level=.95) -> dict:
    """Mean of per-season values with a t interval (n = number of seasons)."""
    v = np.asarray([x for x in v if np.isfinite(x)], float)
    n = len(v)
    if n < 2:
        return {'mean': float(v.mean()) if n else None, 'lo': None, 'hi': None, 'seasons': n}
    m, se = v.mean(), v.std(ddof=1) / np.sqrt(n)
    t = stats.t.ppf(.5 + level / 2, n - 1)
    return {'mean': float(m), 'lo': float(m - t * se), 'hi': float(m + t * se), 'seasons': n, 'positive_seasons': int((v > 0).sum())}


def boot(groups, stat, n=2000, seed=7):
    """Percentile interval that resamples whole groups (list of per-group arrays or sums). stat takes the list of picked rows."""
    rng = np.random.default_rng(seed)
    g = np.asarray(groups, float)
    b = np.array([stat(g[rng.integers(0, len(g), len(g))]) for _ in range(n)])
    return float(np.nanpercentile(b, 2.5)), float(np.nanpercentile(b, 97.5))


def rnd(o, k=4):
    if isinstance(o, dict):
        return {str(a): rnd(b, k) for a, b in o.items()}
    if isinstance(o, (list, tuple)):
        return [rnd(b, k) for b in o]
    if isinstance(o, (float, np.floating)):
        return None if not np.isfinite(o) else round(float(o), k)
    if isinstance(o, np.integer):
        return int(o)
    if isinstance(o, np.bool_):
        return bool(o)
    return o


def save(name, obj, meta):
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / f'{name}.json').write_text(json.dumps(rnd({'_meta': meta, **obj}), indent=1) + '\n')


if __name__ == '__main__':
    d = build()
    x = d[d['rank'].notna() & d.played & (d['rank'] <= d.pos.map(STARTABLE))]
    print(d.shape, 'rows with a rank', int(d['rank'].notna().sum()))
    print(x.groupby(['season', 'pos']).apply(lambda g: pd.Series({'n': len(g), 'proj': g.proj.mean(), 'pts': g.pts.mean(), 'sd_pred': np.sqrt((g.proj_sd ** 2).mean()), 'sd_real': np.sqrt(((g.pts - g.proj) ** 2).mean())})).round(2).to_string())
