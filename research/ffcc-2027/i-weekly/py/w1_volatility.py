"""W1 support (REAL): is a player's own volatility ("boom or bust") predictable? If not, a win-probability lineup has almost nothing to work with.

Surprise = (points - projection) / usual spread for his position and projection. We ask whether earlier squared surprises, or experts
disagreeing about him, tell us anything about the size of the next surprise.
  python3 -W ignore research/ffcc-2027/i-weekly/py/w1_volatility.py
"""
from common import *

LIM = {'QB': 28, 'RB': 48, 'WR': 70, 'TE': 24}
d = add_projections(panel())
P = PARAMS['pos']
sd = d.pos.map(lambda p: P[p]['sd']['intercept']) + d.pos.map(lambda p: P[p]['sd']['slope']) * d.proj
d['z'] = (d.pts - d.proj) / sd
d['raw'], d['shrunk'] = own_volatility(d, 2), own_volatility(d, 12)
esd = d.esd_s.where(d.season > 2020, d.esd_t).clip(.2)
q = d[d.played & d.proj.notna() & (d.rk_s <= d.pos.map(LIM))].copy()
q['lr'], q['ls'] = np.log(q.rk_s), np.log(esd[q.index])
for p in POS:                                   # expert disagreement relative to what is normal at that rank
    i = q.index[(q.pos == p) & q.ls.notna()]
    q.loc[i, 'experts'] = q.loc[i, 'ls'] - np.polyval(np.polyfit(q.loc[i, 'lr'], q.loc[i, 'ls'], 2), q.loc[i, 'lr'])
q['prior_games'] = q.sort_values(['gsis_id', 'season', 'week']).groupby('gsis_id').cumcount()
r = q[(q.season >= 2021) & (q.prior_games >= 6)].copy(); r['z2'] = r.z ** 2
out = {'_meta': {'label': 'REAL', 'seasons': '2021 to 2026 week 15', 'n': len(r), 'interval': '95% t interval over 6 seasons',
                 'question': 'Does past volatility or expert disagreement predict the size of the next surprise?'}}
for c, name in (('raw', 'own past volatility, barely shrunk (what popular boom/bust tags use)'), ('shrunk', 'own past volatility, shrunk with 12 games'), ('experts', 'experts disagree more than usual at this rank')):
    x = r.dropna(subset=[c]).copy()
    cor = season_ci([g[c].corr(g.z2) for _, g in x.groupby('season')])
    x['q'] = x.groupby('pos')[c].transform(lambda v: pd.qcut(v, 5, labels=False, duplicates='drop'))
    t = x.groupby('q').agg(predicted=(c, 'mean'), realised=('z2', lambda v: float(np.sqrt(v.mean()))), n=('z2', 'size'))
    out[c] = {'what': name, 'correlationWithNextSquaredSurprise': cor, 'quintiles': [{'predictedSpreadMultiplier' if c != 'experts' else 'logDisagreement': a.predicted, 'realisedSpreadMultiplier': a.realised, 'n': int(a.n)} for a in t.itertuples()]}
    print(name, rnd(cor, 3)); print(t.round(3).to_string())
h = r.groupby('gsis_id').z2.agg(['mean', 'size', 'var']); h = h[h['size'] >= 20]
true_var = max(0.0, float(h['mean'].var() - (h['var'] / h['size']).mean()))
out['trueSpreadBetweenPlayers'] = {'players': len(h), 'sdOfVarianceMultiplier': float(np.sqrt(true_var)), 'meaning': 'real differences between players in variance after removing sampling noise; half of it is the difference in spread'}
print('true sd of the variance multiplier between players', np.sqrt(true_var), 'players', len(h))
save('w1_volatility', out)
