"""How far may a trade engine trust the ageing table of workstream B? Leave one season out, on the price scale the desk uses.

REAL: FantasyPros Superflex dynasty page (DynastyProcess archive), first snapshot of every month since October 2020, the same players 12 months later. The table
(position x age, ratio of sums, smoothed as in b-valuation/py/aging.py) is fitted without the season that is judged; "strict" also leaves out the neighbours,
whose 12 months overlap. Every player is compared with the 24 around him in price. trust = slope of the real change on the change in the table: 1 = the table is right.
  desk curve       price = 10000 x ((rank + 12) / 13) ^ -1.333, the scale of the engine
  consensus scale  10376 x exp(-0.0234 x rank), the scale on which the table was fitted
Usage: python -W ignore research/ffcc-2027/d-trades/real_age_trust.py -> results/age_trust.json (1 minute)"""
import json, pathlib, sys
import numpy as np, pandas as pd
HERE = pathlib.Path(__file__).resolve().parent; sys.path.insert(0, str(HERE.parent / 'b-valuation' / 'py'))
from aging import retention, value_pairs                       # noqa: E402
X = value_pairs().copy(); X['season'] = (X.date - pd.DateOffset(months=2)).dt.year; X['month'] = X.date.dt.month; GRID = np.arange(20, 41); BINS = 24
ecr = lambda v: -np.log(np.maximum(v, .55) / 10376) / .02343; curve = lambda v: np.where(v > .6, 10000 * ((np.maximum(ecr(v), 1) + 12) / 13) ** -1.333, 0.)
X['c0'], X['c12'] = curve(X.value.to_numpy()), curve(X.v12.to_numpy()); seasons = sorted(X.season.unique())
def table(train): return {p: retention(g, GRID)[1] for p, g in train.groupby('pos')}
def look(t, d): return np.array([t[p][int(np.clip(a, 20, 40)) - 20] if p in t else np.nan for p, a in zip(d.pos, d.age)])
full = table(X); X['whole'] = look(full, X)
for name, gone in (('left out', lambda y: [y]), ('strict', lambda y: [y - 1, y, y + 1])):
    X[name] = np.nan
    for y in seasons:
        tr = X[~X.season.isin(gone(y))]
        if tr.season.nunique() >= 2: X.loc[X.season == y, name] = look(table(tr), X[X.season == y])
X = X.sort_values(['date', 'value'], ascending=[True, False]); X['bin'] = X.groupby('date').cumcount() // BINS; rng = np.random.default_rng(7)
def slope(d, col, a, b):
    d = d.dropna(subset=[col]); w = d[a]; g = [d.date, d.bin]; s = w.groupby(g).transform('sum'); x = d[col] - (w * d[col]).groupby(g).transform('sum') / s; r = d[b] / d[a]; y = r - (w * r).groupby(g).transform('sum') / s
    q = pd.DataFrame({'season': d.season, 'n': w * x * y, 'd': w * x * x}).groupby('season')[['n', 'd']].sum(); m = [float(q.n.sum() / q.d.sum())]; draws = []
    for _ in range(2000): k = q.iloc[rng.integers(0, len(q), len(q))]; draws.append(k.n.sum() / k.d.sum())
    return {'trust': round(m[0], 2), 'interval': [round(float(np.quantile(draws, z)), 2) for z in (.025, .975)], 'bySeason': {str(i): round(float(v), 2) for i, v in (q.n / q.d).items()}}
out = {'_meta': {'label': 'REAL', 'source': __doc__.split('Usage')[0].strip(), 'interval': '95%, seasons resampled', 'pairs': len(X), 'snapshots': int(X.date.nunique()), 'seasons': [int(s) for s in seasons]}}
for scale, a, b in (('desk curve', 'c0', 'c12'), ('consensus scale', 'value', 'v12')):
    o = out[scale] = {}
    for part, m in (('all months', range(1, 13)), ('May to September', range(5, 10)), ('October to December', range(10, 13)), ('January to April', range(1, 5))):
        d = X[X.month.isin(m)]; o[part] = {c: slope(d, c, a, b) for c in ('whole', 'left out', 'strict')}
    o['by position, all months, left out'] = {p: slope(X[X.pos == p], 'left out', a, b) for p in ('QB', 'RB', 'WR', 'TE')}
(HERE / 'results' / 'age_trust.json').write_text(json.dumps(out, indent=1) + '\n')
for k, o in out.items():
    if k != '_meta':
        for p, v in o.items(): print(k, '|', p, '|', json.dumps(v))
