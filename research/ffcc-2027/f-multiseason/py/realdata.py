"""REAL panels for the multi-season simulator: one row per player and season with the projection (M), the dynasty price (rank R, value V)
and what happened next. Player-level tables stay in /tmp/f-multiseason; only aggregates are written to the repository.

Reuses workstream B's helpers (identity repair, Superflex page, weekly panel with point-in-time forecasts). Run from the repository root.
M  expected half-PPR points per game before the season: preseason positional consensus rank mapped to the base.json curve
R  overall rank (QB, RB, WR, TE only) on the dynasty consensus at the end of August; V = 10376 * exp(-0.02343 * R)
"""
import pathlib, sys
MINE = pathlib.Path(__file__).resolve().parents[1]      # f-multiseason/ ("from common import *" brings its own HERE, so do not reuse that name)
sys.path.insert(0, str(MINE.parent / 'b-valuation' / 'py'))
from common import *          # noqa: E402,F403  (POS, births, sf_asof, add_pid, f, LAB, json, np, pd)
from panel import load, preseason_ranks, curve, UNRANKED  # noqa: E402

TMP = pathlib.Path('/tmp/f-multiseason'); TMP.mkdir(exist_ok=True)
OUT = MINE / 'results'; OUT.mkdir(exist_ok=True)
AGING = json.loads((LAB / 'shared/params/aging.json').read_text())['pos']
AGE_RANGE = {'QB': (21, 40), 'RB': (21, 32), 'WR': (21, 35), 'TE': (21, 35)}
VALUE = lambda r: 10376.0 * np.exp(-0.02343 * np.asarray(r, float))


def age_factor(pos, age):
    """Production multiplier from the season just played to the next one (shared/params/aging.json)."""
    lo, hi = AGE_RANGE[pos]
    return AGING[pos]['production'][str(int(min(max(age, lo), hi)))] if age == age else 1.0


def prices(fmt):
    """Dynasty consensus at the end of August, ranked over the four skill positions. sf: 2021-2026, oneqb: 2020-2026."""
    out = []
    if fmt == 'sf':
        for y in range(2021, 2027):
            g = sf_asof(pd.Timestamp(f'{y}-08-31')); out.append(g.assign(season=y)[['season', 'pid', 'gsis_id', 'pos', 'value']])
    else:
        v = f.dp_values(); v = add_pid(v[(v.player != 'Player Name') & v.pos.isin(POS)])
        for y in range(2020, 2027):
            d = v[(v.commit_date <= f'{y}-08-31') & (v.commit_date > f'{y}-07-31')]; d = d[d.commit_date == d.commit_date.max()]
            d = d.sort_values('value_1qb', ascending=False).drop_duplicates('pid'); out.append(d.assign(season=y, value=d.value_1qb)[['season', 'pid', 'gsis_id', 'pos', 'value']])
    p = pd.concat(out, ignore_index=True); p['R'] = p.groupby('season').value.rank(method='first', ascending=False); return p


def results():
    """Points, receptions and available games per player-season inside the fantasy season (weeks 1-16 or 1-17)."""
    d = load(); d = d[d.available]
    return d.groupby(['gsis_id', 'season']).agg(pts=('pts', 'sum'), rec=('rec', 'sum'), g=('pts', 'size'), wvar=('pts', 'var')).reset_index()


def panel(fmt, limit=340):
    """One row per ranked player and season, with next season's projection, price and residuals attached by fit_world.py."""
    p = prices(fmt); p = p[p.R <= limit].copy(); info = births().reindex(p.gsis_id)
    p['age'] = ((pd.to_datetime(p.season.astype(str) + '-09-01').to_numpy() - info.birth_date.to_numpy()) / np.timedelta64(1, 'D')) / 365.25
    p['exp'] = p.season.to_numpy() - info.rookie_season.to_numpy(); p['age'] = p.age.fillna(p.groupby('pos').age.transform('median')); p['exp'] = p.exp.fillna(3).clip(lower=0)
    pr = preseason_ranks()[['season', 'gsis_id', 'prank']]; p = p.merge(pr, on=['season', 'gsis_id'], how='left'); p['M'] = np.nan
    for q in POS:
        k = p.pos == q; p.loc[k, 'M'] = np.where(p[k].prank.notna(), curve(q, p[k].prank.fillna(999)), UNRANKED[q])
    p = p.merge(results(), on=['gsis_id', 'season'], how='left')
    for c in ('pts', 'rec', 'g'): p[c] = p[c].fillna(0)
    p['ppg'] = p.pts / p.g.where(p.g > 0); p['G'] = np.where(p.season < 2021, 15, 16); p['L'] = np.log(p.R + 12)
    return p


if __name__ == '__main__':
    for fmt in ('sf', 'oneqb'):
        x = panel(fmt); x.to_parquet(TMP / f'panel_{fmt}.parquet'); print(fmt, x.shape, x.groupby('season').size().to_dict())
