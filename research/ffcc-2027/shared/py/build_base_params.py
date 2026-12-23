"""Base calibration used by the synthetic leagues and engines (REAL, aggregated, non-player-identifying).

Ex-ante curves: what a player at preseason positional consensus rank r actually produced (2020-2025),
not the ex-post leaderboard. Ex-post leaderboards overstate what rank 1 is worth (winner's curse).
Output: shared/params/base.json
"""
import json, sys, pathlib
import numpy as np, pandas as pd
from sklearn.isotonic import IsotonicRegression
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import ffdata as f

OUT = pathlib.Path(__file__).parents[1] / 'params' / 'base.json'
SEASONS = range(2020, 2026)
pw = f.player_weeks(2019, 2026, f.HALF)
g = f.games(); kick = g[(g.game_type == 'REG') & (g.week == 1)].groupby('season').gameday.min()
nweeks = {s: (17 if s < 2021 else 18) - 1 for s in range(2019, 2027)}  # games per team: 16 then 17
ngames = {s: (16 if s < 2021 else 17) for s in range(2019, 2027)}

pre = f.ecr(['redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te', 'redraft-offense'])
rows = []
for s in SEASONS:
    d0 = kick[s]
    for pos in f.SKILL:
        x = pre[(pre.pos == pos) & (pre.ecr_type == 'rp') & (pre.scrape_date < d0) & (pre.scrape_date > d0 - pd.Timedelta(days=45))]
        x = x[x.page_type.isin([f'redraft-{pos.lower()}', 'redraft-offense'])]
        x = x[x.scrape_date == x.scrape_date.max()].sort_values('ecr').drop_duplicates('fp_id')
        x['prank'] = np.arange(1, len(x) + 1)
        y = pw[(pw.season == s)].groupby('gsis_id').agg(pts=('pts', 'sum'), gp=('pts', 'size'), rec=('receptions', 'sum'))
        x = x.join(y, on='gsis_id'); x[['pts', 'gp', 'rec']] = x[['pts', 'gp', 'rec']].fillna(0)
        x['season'], x['p'] = s, pos; x['G'] = ngames[s]
        rows.append(x[['season', 'p', 'prank', 'ecr', 'sd', 'pts', 'gp', 'rec', 'G', 'gsis_id']])
d = pd.concat(rows, ignore_index=True)
d['ppg'] = d.pts / d.gp.where(d.gp > 0)
print(d.groupby(['season', 'p']).size().unstack())
params = {'_meta': {'source': 'FantasyPros preseason positional consensus (DynastyProcess archive) joined to nflverse results',
                    'seasons': [2020, 2025], 'scoring': 'half-PPR, 4-pt pass TD, -1 INT, no TE premium',
                    'note': 'Expected PPG is per game played; availability is separate.'}, 'pos': {}}
for pos, n in [('QB', 40), ('RB', 80), ('WR', 100), ('TE', 40)]:
    x = d[(d.p == pos) & (d.prank <= n)]
    a = x[x.gp >= 4]
    iso = IsotonicRegression(increasing=False, out_of_bounds='clip').fit(a.prank, a.ppg, sample_weight=a.gp)
    r = np.arange(1, n + 1); raw = iso.predict(r)
    sm = pd.Series(raw).rolling(7, center=True, min_periods=1).mean().to_numpy()   # smooth the isotonic steps
    sm = np.minimum.accumulate(sm)
    resid = a.ppg - np.interp(a.prank, r, sm)
    avail = (x.gp / x.G)
    params['pos'][pos] = {
        'ppgByPreseasonRank': [round(float(v), 2) for v in sm],
        'seasonPpgSd': round(float(np.sqrt(np.average(resid ** 2, weights=a.gp))), 2),
        'recPerPoint': round(float(a.rec.sum() / a.pts.sum()), 3),
        'gamesPlayedRate': {'top12': round(float(avail[x.prank <= 12].mean()), 3), '13to36': round(float(avail[(x.prank > 12) & (x.prank <= 36)].mean()), 3), 'rest': round(float(avail[x.prank > 36].mean()), 3) if (x.prank > 36).any() else None},
        'n': int(len(a))}
    print(pos, 'rank 1/6/12/24/36:', [round(float(sm[i - 1]), 1) for i in (1, 6, 12, 24, 36)], 'season sd', params['pos'][pos]['seasonPpgSd'], 'avail', params['pos'][pos]['gamesPlayedRate'], 'rec/pt', params['pos'][pos]['recPerPoint'])
# Week-to-week spread around a player's own season mean: sd = a + b*mean, plus shape (skew)
wk = pw[(pw.season.between(2016, 2025))]
m = wk.groupby(['gsis_id', 'season', 'position']).pts.agg(['mean', 'std', 'size', 'skew']).reset_index()
for pos in f.SKILL:
    q = m[(m.position == pos) & (m['size'] >= 10) & (m['mean'] >= 3)]
    b, a = np.polyfit(q['mean'], q['std'], 1, w=np.sqrt(q['size']))
    params['pos'][pos]['weeklySd'] = {'intercept': round(float(a), 2), 'slope': round(float(b), 3)}
    params['pos'][pos]['weeklySkew'] = round(float(q['skew'].median()), 2)
    print(pos, 'weekly sd ~ %.2f + %.3f*mean' % (a, b), 'skew', params['pos'][pos]['weeklySkew'], 'n', len(q))
OUT.write_text(json.dumps(params, indent=1)); print('wrote', OUT)
