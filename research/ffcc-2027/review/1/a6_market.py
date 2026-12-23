"""Claim 4: shrinkage of paper gains, two for one, next year's first by season, the pick edge. Own parsing (a5_trades.py), own valuation.
Players: 1QB page; in Superflex leagues the dated Superflex page from 2021 on, before that only trades WITHOUT quarterbacks."""
from a5_trades import *
import sys
T = pd.read_pickle(f'{TMP}/T.pkl'); R = {}
es, _, _ = dyn('sf'); es['key'] = es.nm0; ds_ = np.array(sorted(es.day.unique())); Vs = es.drop_duplicates(['day', 'key']).pivot(index='day', columns='key', values='ecr').reindex(ds_); Cs = {k: j for j, k in enumerate(Vs.columns)}; Es = Vs.to_numpy(); Xs = np.nan_to_num(value(Es), nan=0.)
def at_sf(ts, key, how):
    global days, C; d0, c0 = days, C; globals()['days'], globals()['C'] = ds_, Cs; import a5_trades as m; a, b = m.days, m.C; m.days, m.C = ds_, Cs
    try: return m.at(ts, key, how, Xs)
    finally: m.days, m.C = a, b; globals()['days'], globals()['C'] = d0, c0
z = T[(T.fr == 2)].copy(); z['side'] = z.groupby('tid').franchise_id.rank(method='dense').astype(int) - 1; pl = z[z.isp].copy()
for c, h in (('v0', 'before'), ('v1', 30), ('v6', 182), ('v12', 365), ('v24', 730)):
    pl[c] = at(pl.ts, pl.nm, h)
    if c != 'v0': k = (pl.sf & (pl.ts >= '2021-01-08')).to_numpy(); pl.loc[k, c] = at_sf(pl.ts[k], pl.nm[k], h)
    else: k = (pl.sf & (pl.ts >= '2021-01-08')).to_numpy(); pl.loc[k, c] = at_sf(pl.ts[k], pl.nm[k], h)
ok = (~pl.sf) | (pl.ts >= '2021-01-08') | ~pl.qb; pl = pl[ok & pl.pos.isin(SK)]
# ---- players only
o = pl[pl.pl == pl.n]; full = o.groupby('tid').tid.transform('size') == o.n; o = o[full]; top = o.sort_values('v0', ascending=False).drop_duplicates(['tid', 'side']).set_index(['tid', 'side']).nm.unstack(); s = o.groupby(['tid', 'side'])[['v0', 'v1', 'v6', 'v12', 'v24']].sum(min_count=1).unstack(); s = s[(s.v0.max(axis=1) >= 500) & s.v0.notna().all(axis=1)]; q = o.drop_duplicates('tid').set_index('tid').ts.dt.to_period('Q').astype(str).reindex(s.index); t0, t1 = top[0].reindex(s.index), top[1].reindex(s.index)
x = (s.v0[0] - s.v0[1]).to_numpy(); tot = (s.v0[0] + s.v0[1]).to_numpy(); out = {'n': len(s), 'stars (effective)': float(1 / (pd.concat([t0, t1]).value_counts(normalize=True) ** 2).sum())}
for h in ('v1', 'v6', 'v12', 'v24'):
    yv = (s[h][0] - s[h][1]).to_numpy(); m = np.isfinite(yv); a_, b_ = (x / tot)[m], (yv / tot)[m]; ab = np.abs(a_) > .02
    out[h] = {'slope': boot(lambda w: (w * a_ * b_).sum() / (w * a_ * a_).sum(), (t0[m], t1[m], q[m])), 'plain ratio of sums': boot(lambda w: (w * np.sign(a_) * b_ * tot[m]).sum() / (w * np.abs(a_) * tot[m]).sum(), (t0[m], t1[m], q[m])), 'winner still ahead': float((np.sign(a_) == np.sign(b_))[ab].mean()), 'all assets kept': float((s[h][0] + s[h][1])[m].sum() / tot[m].sum())}
R['players only: left of a paper gain'] = out
# ---- all trades, authors' asset values but own statistic and own clusters (their cache; picks need their price table)
try:
    r = pd.read_parquet('/tmp/r1-markets/real.parquet'); r = r[~r.bb & (r.big >= 500)]; k = lambda h, c: boot(lambda w: (w * r.x.to_numpy() * r[h].to_numpy()).sum() / (w * r.x.to_numpy() ** 2).sum(), c, 400); R['all trades (their table)'] = {'n': len(r), '12': k('y12', (r.ta, r.tb, r.q)), '24': k('y24', (r.ta, r.tb, r.q)), 'by half year': {v: float((g.x * g.y12).sum() / (g.x ** 2).sum()) for v, g in r.groupby(r.day.dt.year.astype(str) + np.where(r.day.dt.month < 7, 'a', 'b'))}}
except FileNotFoundError as err: R['all trades (their table)'] = str(err)
# ---- two for one, players only: orientation by head count
c = o.groupby(['tid', 'side']).size().unstack(); two = c.index[(c.min(axis=1) == 1) & (c.max(axis=1) == 2)]; w = s.reindex(two).dropna(subset=[('v0', 0), ('v0', 1)]); one = np.where(c.loc[w.index, 0] == 1, 0, 1); star = np.where(one == 0, w.v0[0], w.v0[1]); pair = np.where(one == 0, w.v0[1], w.v0[0]); nm = np.where(one == 0, top[0].reindex(w.index), top[1].reindex(w.index)); sf = o.drop_duplicates('tid').set_index('tid').sf.reindex(w.index).to_numpy(); qq = q.reindex(w.index).to_numpy(); k = star > 0; lr = np.log((pair[k] + 1) / star[k])
def med(v, wt): i = np.argsort(v); return np.interp(.5 * wt.sum(), np.cumsum(wt[i]), v[i])
for f, j in (('Superflex', sf[k]), ('1QB', ~sf[k])):
    big = star[k] >= 500; j = j & big; R[f'two for one, {f}'] = {'n': int(j.sum()), 'median ratio': [float(np.exp(v)) for v in boot(lambda wt: med(lr[j], wt), (nm[k][j], qq[k][j]))]}
    rk = lambda v: -np.log(np.clip(v, 1, None) / 10376) / .02343; q_ = o[o.tid.isin(w.index[k][j])].copy(); q_['mk'] = np.where(q_.v0 > 0, market(rk(q_.v0), 1.33 if f[0] == 'S' else 1.5), 0); s2 = q_.groupby(['tid', 'side']).mk.sum().unstack().reindex(w.index[k][j]); o1 = one[k][j]; a_ = np.where(o1 == 0, s2[0], s2[1]); b_ = np.where(o1 == 0, s2[1], s2[0]); l2 = np.log((b_ + 1) / (a_ + 1)); R[f'two for one, {f}']['same trades on the flatter curve'] = [float(np.exp(v)) for v in boot(lambda wt: med(l2, wt), (nm[k][j], qq[k][j]))]
# ---- next year's first for one player: rank of the player by time of year (same pick, two cycles)
g = T[(T.n == 2) & (T.fr == 2) & (T.pl == 1)]; tid = g.tid[(g.f_r == 1) & (g.f_y == g.ts.dt.year + (g.ts.dt.month > 2))]; u = pl[pl.tid.isin(tid) & (pl.v0 > 0)].copy(); u['draft'] = u.ts.dt.year + (u.ts.dt.month > 2); u['per'] = np.select([u.ts.dt.month.isin([1, 2]), (u.ts.dt.month.between(6, 9)) | ((u.ts.dt.month == 10) & (u.ts.dt.day < 10)), u.ts.dt.month.isin([10, 11])], ['Jan-Feb', 'June-9 Oct', '10 Oct-Nov'], 'other'); u['r'] = -np.log(u.v0.clip(lower=1) / 10376) / .02343
R['next first for one player'] = {f'{d_}': {p_: {'n': len(v), 'median rank': float(v.r.median()), 'mean value': float(v.v0.mean()), 'median value': float(v.v0.median()), 'value ci (players)': boot(lambda wt, v=v: (wt * v.v0.to_numpy()).sum() / wt.sum(), (v.nm,), 500)[1:], 'market curve': float(market(v.r.clip(lower=1), 1.33).mean())} for p_, v in q_.groupby('per') if len(v) >= 8} for d_, q_ in u.groupby('draft')}
save('a6_market', R)
