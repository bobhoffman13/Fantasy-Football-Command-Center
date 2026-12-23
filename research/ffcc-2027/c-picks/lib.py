"""Shared definitions for the rookie/pick workstream: outcome tiers, season table, draft dates, statistics.

Nothing here writes player-level data into the repository. Intermediate tables go to $FFCC_PICKS_CACHE
(default /tmp/c-picks/cache).
"""
from __future__ import annotations
import json, math, os, sys
from pathlib import Path
import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'shared' / 'py'))
import ffdata as f  # noqa: E402

CACHE = Path(os.environ.get('FFCC_PICKS_CACHE', '/tmp/c-picks/cache'))
CACHE.mkdir(parents=True, exist_ok=True)
RESULTS = HERE / 'results'
RESULTS.mkdir(exist_ok=True)
POS = ('QB', 'RB', 'WR', 'TE')
FORMATS = ('sf', 'oneqb')

# ---------------------------------------------------------------- outcome tiers
# A season counts when the player appeared in at least MIN_GAMES games inside the fantasy season
# (weeks 1-16 through 2020, 1-17 since). Players are then ranked by points per game within position.
# Scoring: half-PPR, 4-point passing TD, +0.5 per TE reception.
# "Starter" is anchored on demand: filling 12 optimal line-ups from real seasons 2010-2025 uses
# 24 QB (Superflex) or 12 QB (1QB), about 34 RB, 45 WR and 17 TE. "Elite" is the top quarter of that.
MIN_GAMES = 8
TIERS = {
    'sf': {'QB': (6, 24, 32), 'RB': (8, 32, 48), 'WR': (12, 44, 66), 'TE': (4, 16, 24)},
    'oneqb': {'QB': (3, 12, 18), 'RB': (8, 32, 48), 'WR': (12, 44, 66), 'TE': (4, 16, 24)},
}
TIER_NAMES = ('bust', 'useful', 'starter', 'elite')  # 0..3

DRAFT_START = {2019: '2019-04-25', 2020: '2020-04-23', 2021: '2021-04-29', 2022: '2022-04-28',
               2023: '2023-04-27', 2024: '2024-04-25', 2025: '2025-04-24', 2026: '2026-04-23'}
LAST_COMPLETE_SEASON = 2025


def ecr(pages) -> pd.DataFrame:
    """Same rows as ffdata.ecr(), read with pyarrow, so duckdb (not in the lab's Python environment) is not needed."""
    pages = [pages] if isinstance(pages, str) else list(pages)
    d = pd.read_parquet(f'{f.DATA}/dp/db_fpecr.parquet', filters=[('page_type', 'in', pages)],
                        columns=['page_type', 'ecr_type', 'player', 'id', 'pos', 'team', 'ecr', 'sd', 'best', 'worst', 'scrape_date'])
    d = d.rename(columns={'id': 'fp_id'})
    d['scrape_date'] = pd.to_datetime(d.scrape_date)
    d['gsis_id'] = d.fp_id.map(f.fp_to_gsis())
    return d


def draft_day(year: int) -> pd.Timestamp:
    """First night of the draft; late April for every class since 1999 is close enough for ages."""
    return pd.Timestamp(DRAFT_START.get(year, f'{year}-04-26'))


def fantasy_last_week(season):
    return np.where(np.asarray(season) < 2021, 16, 17)


def season_table(first=1999, last=2026) -> pd.DataFrame:
    """One row per player-season: games, ppg, positional ppg rank, tier and points above replacement per format."""
    p = CACHE / f'seasons_{first}_{last}.parquet'
    if p.exists():
        return pd.read_parquet(p)
    w = f.player_weeks(first, last, scoring=f.HALF_TEP)
    w = w[w.week <= fantasy_last_week(w.season)]
    s = (w.groupby(['season', 'gsis_id'])
         .agg(pos=('position', lambda x: x.mode().iloc[0]), g=('pts', 'size'), pts=('pts', 'sum')).reset_index())
    s['ppg'] = s.pts / s.g
    need = np.where(s.season > LAST_COMPLETE_SEASON, MIN_GAMES - 1, MIN_GAMES)  # 2026 has 14 usable weeks so far
    s['q'] = s.g >= need
    s['rk'] = s[s.q].groupby(['season', 'pos']).ppg.rank(ascending=False, method='first')
    for fmt in FORMATS:
        tier = np.zeros(len(s), int)
        for pos, (e, st, u) in TIERS[fmt].items():
            m = (s.pos == pos) & s.q
            tier[m & (s.rk <= u)] = 1
            tier[m & (s.rk <= st)] = 2
            tier[m & (s.rk <= e)] = 3
        s[f'tier_{fmt}'] = tier
        # replacement = mean ppg of the five players around the last starter, season by season
        rep = {}
        for pos, (_, st, _) in TIERS[fmt].items():
            x = s[(s.pos == pos) & s.rk.between(st - 2, st + 2)]
            rep.update({(y, pos): v for y, v in x.groupby('season').ppg.mean().items()})
        s[f'repl_{fmt}'] = [rep.get((y, p), np.nan) for y, p in zip(s.season, s.pos)]
        s[f'par_{fmt}'] = s.g * (s.ppg - s[f'repl_{fmt}']).clip(lower=0)
    s.to_parquet(p)
    return s


# ---------------------------------------------------------------- consensus value scale
def value(ecr):
    """DynastyProcess's published exponential on overall consensus rank (see shared/py/ffdata.py)."""
    return f.dp_value_from_ecr(ecr)


def rank_of_value(v):
    return np.log(10376.0 / np.asarray(v, float)) / 0.02343


# ---------------------------------------------------------------- statistics
def wilson(k, n, z=1.96):
    if n == 0:
        return (float('nan'), float('nan'))
    p = k / n
    d = 1 + z * z / n
    c = p + z * z / (2 * n)
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return ((c - h) / d, (c + h) / d)


def class_bootstrap(classes, fn, n=2000, seed=7):
    """Percentile interval from resampling whole draft classes. fn(list_of_classes) -> scalar or array."""
    rng = np.random.default_rng(seed)
    classes = list(classes)
    out = [fn([classes[i] for i in rng.integers(0, len(classes), len(classes))]) for _ in range(n)]
    a = np.asarray(out, float)
    return np.nanpercentile(a, 2.5, axis=0), np.nanpercentile(a, 97.5, axis=0)


def boot_mean_ci(x, n=4000, seed=7):
    """Interval for the mean of a few class-level numbers: resampling classes AND a t interval.
    With 5 to 8 classes the percentile bootstrap is too narrow, so the t interval is the honest one."""
    from scipy import stats
    x = np.asarray(x, float)
    x = x[~np.isnan(x)]
    k = len(x)
    if k < 2:
        return dict(mean=float(x.mean()) if k else None, n=k, boot=[None, None], t=[None, None])
    rng = np.random.default_rng(seed)
    b = rng.choice(x, (n, k)).mean(axis=1)
    h = stats.t.ppf(0.975, k - 1) * x.std(ddof=1) / math.sqrt(k)
    return dict(mean=float(x.mean()), n=k, boot=[float(np.percentile(b, 2.5)), float(np.percentile(b, 97.5))],
                t=[float(x.mean() - h), float(x.mean() + h)])


def log_loss(y, p):
    p = np.clip(np.asarray(p, float), 1e-6, 1 - 1e-6)
    y = np.asarray(y, float)
    return float(-(y * np.log(p) + (1 - y) * np.log(1 - p)).mean())


def brier(y, p):
    return float(((np.asarray(p, float) - np.asarray(y, float)) ** 2).mean())


def auc(y, p):
    from sklearn.metrics import roc_auc_score
    y = np.asarray(y)
    return float(roc_auc_score(y, p)) if 0 < y.sum() < len(y) else float('nan')


def clean(o):
    """JSON-safe rounding of nested results."""
    if isinstance(o, dict):
        return {str(k): clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple, np.ndarray)):
        return [clean(v) for v in o]
    if isinstance(o, (bool, np.bool_)):
        return bool(o)
    if isinstance(o, (np.integer, int)):
        return int(o)
    if isinstance(o, (np.floating, float)):
        if o != o or o in (float('inf'), float('-inf')):
            return None
        return float(f'{float(o):.4g}') if abs(o) < 1000 else round(float(o), 1)
    return o


def save(name, obj):
    p = RESULTS / name
    p.write_text(json.dumps(clean(obj), indent=1) + '\n')
    print('wrote', p.relative_to(HERE.parent), p.stat().st_size, 'bytes')
