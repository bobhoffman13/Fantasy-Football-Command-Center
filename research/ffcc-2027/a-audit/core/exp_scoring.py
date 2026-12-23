"""REAL history, synthetic rosters: the app feeds one half-PPR weekly file to every league. What does that cost
in full-PPR, zero-PPR and 6-point-passing-touchdown leagues, and does the app's TE-premium estimate help?

Projection stand-in (point in time, no leakage): half-PPR points = mean actual points at that weekly positional
consensus rank in the OTHER seasons; receptions and passing TDs per game = the player's last 10 games before the
week, shrunk 4 games toward the mean of his position and rank group in the other seasons.
Step 1 writes /tmp/a-core/scoring/<season>.json (never committed); step 2 is exp-scoring.mjs.
"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../../shared/py'))
import numpy as np, pandas as pd, ffdata as f
OUT = '/tmp/a-core/scoring'; os.makedirs(OUT, exist_ok=True)
e = f.weekly_ecr(2020, 2026); e = e[e.gsis_id.notna() & (e.week <= 17)].copy()
e['r'] = e.groupby(['season', 'week', 'pos']).ecr.rank(method='first').astype(int)
last = {'QB': 36, 'RB': 72, 'WR': 96, 'TE': 40}
e = e[e.r <= e.pos.map(last)]
pw = f.player_weeks(2018, 2026)
pw = pw.groupby(['gsis_id', 'season', 'week'], as_index=False)[['pts', 'receptions', 'passing_tds']].sum()
d = e.merge(pw, on=['gsis_id', 'season', 'week'], how='left')
played = d.pts.notna(); d[['pts', 'receptions', 'passing_tds']] = d[['pts', 'receptions', 'passing_tds']].fillna(0.0)
hist = {k: x.sort_values(['season', 'week']) for k, x in pw.groupby('gsis_id')}
d['grp'] = np.minimum((d.r - 1) // 12, 5)
rows = []
for season in range(2020, 2027):
    tr, te = d[d.season != season], d[d.season == season].copy()
    curve = {p: x.groupby('r').pts.mean().rolling(9, center=True, min_periods=1).mean() for p, x in tr.groupby('pos')}
    te['proj'] = [curve[p].get(r, np.nan) for p, r in zip(te.pos, te.r)]
    base = tr.groupby(['pos', 'grp'])[['receptions', 'passing_tds']].mean()
    er, et = [], []
    for x in te.itertuples():
        h = hist.get(x.gsis_id)
        h = h[(h.season < season) | ((h.season == season) & (h.week < x.week))].tail(10) if h is not None else pw.iloc[0:0]
        b = base.loc[(x.pos, x.grp)]
        er.append((h.receptions.sum() + 4 * b.receptions) / (len(h) + 4)); et.append((h.passing_tds.sum() + 4 * b.passing_tds) / (len(h) + 4))
    te['erec'], te['eptd'] = er, et
    ps = sorted(te.gsis_id.unique()); ix = {k: i for i, k in enumerate(ps)}
    pre = te.groupby('gsis_id').proj.sum()  # draft key only
    json.dump({'season': season, 'pos': te.drop_duplicates('gsis_id').set_index('gsis_id').pos.reindex(ps).tolist(), 'key': pre.reindex(ps).round(2).tolist(),
               'weeks': [{'week': int(w), 'rows': [[ix[x.gsis_id], round(x.proj, 2), round(x.erec, 2), round(x.eptd, 2), round(x.pts, 2), int(x.receptions), int(x.passing_tds)] for x in y.itertuples()]} for w, y in te.groupby('week')]},
              open(f'{OUT}/{season}.json', 'w'))
    rows.append((season, len(te), te.week.nunique()))
print(rows)
t = d[d.pos == 'TE']; print('actual receptions per half-PPR point, TE:', round(t.receptions.sum() / t.pts.sum(), 3))
