"""Shared helpers for workstream B. Raw data stays outside the repository (see shared/py/ffdata.py)."""
import functools, json, pathlib, sys
import numpy as np, pandas as pd

HERE = pathlib.Path(__file__).resolve().parent
LAB = HERE.parents[1]
sys.path.insert(0, str(LAB / 'shared' / 'py'))
import ffdata as f  # noqa: E402

RESULTS = HERE.parent / 'results'
RESULTS.mkdir(exist_ok=True)
POS = ('QB', 'RB', 'WR', 'TE')
LAST_FULL = 2025                                   # 2026 stops at week 15
games_in = lambda s: 16 if s < 2021 else 17        # regular-season games per team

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
    (RESULTS / name).write_text(json.dumps(obj, indent=1, default=lambda o: o.item() if hasattr(o, 'item') else str(o)) + '\n')
    print('wrote', RESULTS / name)
