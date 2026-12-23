"""Step 6. How much of a paper gain survives, and who wins real trades. -> results/shrinkage.json, results/who_wins.json

One trade = one row. Team A received the assets of side 0, team B those of side 1; the sides were fixed by a hash, so nothing about values enters the orientation.
  x   = (A - B) / (A + B) on the day before the trade (consensus; picks at their market price)
  y_h = (A - B) h months later / (A + B) on the trade day: how many of the points traded on day 0 separate the two sides later
Intervals: multiway bootstrap over the best asset of each side and the calendar quarter, because the same star sits in dozens of trades and every
outcome window overlaps its neighbours. LOOK-ALIKES: the same side A against another side B' of the same shape, format, month and value (within 15%) that
was NOT traded for it: what the consensus alone would have done.
"""
import json
import numpy as np, pandas as pd
import common as c
from balance import dp

HZ = (1, 6, 12, 24); STEEP = 1.333
FEAT = ['picks', 'first or second NFL year', 'other, 24 or less', 'old (29 or more)', 'QB', 'RB', 'TE', 'rising (8 weeks)', 'falling (8 weeks)', 'injured (in season)', 'has the best single asset']


def side_table():
    a = pd.read_parquet(c.TMP / 'outcomes.parquet'); w = pd.read_parquet(c.TMP / 'trades.parquet').set_index('trade_id'); a['sid'] = a.t * 2 + a.side; v = a.v0; pl = a.cls.eq('player')
    g = c.f.player_weeks(2019, 2020)[['gsis_id', 'game_id', 'season', 'week']].merge(c.f.games()[['game_id', 'gameday']], on='game_id').sort_values('gameday').astype({'gameday': 'datetime64[ns]'}); a['day'] = a.day.astype('datetime64[ns]'); q = a.loc[pl, ['gsis_id', 'day']].reset_index().dropna(subset=['gsis_id']).sort_values('day')
    last = pd.merge_asof(q, g[['gsis_id', 'gameday']], left_on='day', right_on='gameday', by='gsis_id', direction='backward', allow_exact_matches=False).set_index('index').gameday; a['idle'] = (a.day - last.reindex(a.index)).dt.days
    season = a.day.dt.month.isin([10, 11]) | (a.day.dt.month.eq(9) & (a.day.dt.day >= 25)); up = np.log((a.v0 + 100) / (a.vprev + 100)); m = lambda x: np.where(x > .6, ((-np.log(np.maximum(x, .55) / 10376) / .02343 + 12) / 13).clip(.3) ** -STEEP, 0.)
    fresh = (a.day.dt.year - pd.to_numeric(a.draft_year, errors='coerce')).le(1)
    F = {'picks': ~pl, 'first or second NFL year': pl & fresh, 'other, 24 or less': pl & ~fresh & (a.age <= 24.999), 'old (29 or more)': pl & (a.age >= 29), 'QB': pl & a.pos.eq('QB'), 'RB': pl & a.pos.eq('RB'), 'TE': pl & a.pos.eq('TE'), 'rising (8 weeks)': pl & (up > .15), 'falling (8 weeks)': pl & (up < -.15), 'injured (in season)': pl & season & (a.idle > 17) & (a.idle < 250)}
    S = pd.DataFrame({'n': np.ones(len(a)), 'np': (~pl).astype(int), 'v0': v, **{f'v{h}': a[f'v{h}'] for h in HZ}, **{k: a[k] for k in ('own12', 'own24', 'half12', 'half24')}, **{f'm{h}': m(a[f'v{h}'].to_numpy()) for h in (0, *HZ)}, **{f'F{i}': v * f_.astype(float) for i, f_ in enumerate(F.values())}}).groupby(a.sid).sum(min_count=1)
    S['nan'] = a[['v0', 'v1', 'v6', 'v12', 'v24']].isna().any(axis=1).groupby(a.sid).any(); b = a.sort_values('r0').drop_duplicates('sid').set_index('sid'); S['top'] = np.where(b.cls.eq('player'), b.pid, 'pick' + b.pick_season.fillna(0).astype(int).astype(str) + '.' + b.pick_round.fillna(0).astype(int).astype(str)); S['rtop'] = b.r0
    k = a.drop_duplicates('sid').set_index('sid'); S = S.join(k[['trade_id', 'day', 'sf', 'tep', 'best_ball', 'league_id']]); S.index.name = 'sid'; return S.reset_index()


def pairs(L, R):
    """Trade rows from two aligned side tables (A received L, B received R)."""
    T = (L.v0 + R.v0).to_numpy(); d = pd.DataFrame({'day': L.day.to_numpy(), 'sf': L.sf.to_numpy(), 'tep': L.tep.to_numpy(), 'bb': L.best_ball.to_numpy(), 'lg': L.league_id.to_numpy(), 'ta': L.top.to_numpy(), 'tb': R.top.to_numpy(), 'T': T, 'x': (L.v0 - R.v0).to_numpy() / T, 'big': np.maximum(L.v0, R.v0).to_numpy()})
    for h in HZ: d[f'y{h}'] = (L[f'v{h}'] - R[f'v{h}']).to_numpy() / T
    TM = (L.m0 + R.m0).to_numpy(); d['mx'] = (L.m0 - R.m0).to_numpy() / TM
    for h in HZ: d[f'my{h}'] = (L[f'm{h}'] - R[f'm{h}']).to_numpy() / TM
    for h in HZ: d[f'lr{h}'] = np.log((L[f'v{h}'] + 30) / (R[f'v{h}'] + 30)).to_numpy()
    d['lr0'] = np.log((L.v0 + 30) / (R.v0 + 30)).to_numpy()
    for i, f_ in enumerate(FEAT[:-1]): d[f_] = (L[f'F{i}'] / L.v0.clip(lower=1)).to_numpy() - (R[f'F{i}'] / R.v0.clip(lower=1)).to_numpy()
    d[FEAT[-1]] = np.sign(R.rtop.to_numpy() - L.rtop.to_numpy()); d['more assets'] = (L.n.to_numpy() - R.n.to_numpy()).clip(-3, 3)
    for k in ('own12', 'own24', 'half12', 'half24'): s = (L[k] + R[k]).to_numpy(); d[k] = np.where(s > 0, (L[k] - R[k]).to_numpy() / np.maximum(s, 1e-9), np.where(np.isnan(s), np.nan, 0.))
    d['q'] = pd.to_datetime(d.day).dt.to_period('Q').astype(str); d['month'] = pd.to_datetime(d.day).dt.to_period('M').astype(str); return d


def real_and_lookalikes(S, seed=c.SEED, tol=.15):
    ok = ~S.nan & (S.v0 > 0); S = S.set_index('sid'); good = ok.to_numpy().reshape(-1, 2).all(1) if len(S) % 2 == 0 else None; ids = np.flatnonzero(good); L, R = S.loc[ids * 2].reset_index(drop=True), S.loc[ids * 2 + 1].reset_index(drop=True); rng = np.random.default_rng(seed); real = pairs(L, R)
    fl = pd.concat([L, R], ignore_index=True); fl['m'] = pd.to_datetime(fl.day).dt.to_period('M').astype(str); fl['lv'] = np.log(fl.v0); n = len(L); pick = np.full(n, -1); pool = {k: g.sort_values('lv') for k, g in fl.groupby(['sf', 'm', 'n', 'np'])}; keys = list(zip(R.sf, pd.to_datetime(R.day).dt.to_period('M').astype(str), R.n, R.np))
    for i, k in enumerate(keys):
        g = pool[k]; lv = g.lv.to_numpy(); z = np.log(R.v0[i]); lo, hi = np.searchsorted(lv, z - tol), np.searchsorted(lv, z + tol, side='right'); j = g.index.to_numpy()[lo:hi]; tp = g.top.to_numpy()[lo:hi]; j = j[(j % n != i) & (tp != L.top[i]) & (tp != R.top[i])]
        if len(j): pick[i] = rng.choice(j)
    has = pick >= 0; fake = pairs(L[has].reset_index(drop=True), fl.loc[pick[has]].reset_index(drop=True)); fake['q'] = real.q[has].to_numpy(); fake['i'] = np.flatnonzero(has); real['i'] = np.arange(n); return real, fake


slope = lambda x, y, w: float((w * x * y).sum() / (w * x * x).sum())
clu = lambda d: [d.ta, d.tb, d.q]
def boot(d, stat, B=200, seed=11): return c.multiway_ci(stat, clu(d), B, seed)


def shrink(real, fake):
    out = {}; BINS = [(0, .1), (.1, .2), (.2, .35), (.35, .6), (.6, 1.01)]
    def block(d, f_):
        o = {'n': len(d), 'effectiveAssets': c.n_eff(pd.concat([d.ta, d.tb])), 'quarters': int(d.q.nunique()), 'byMonths': {}}; r2 = d.set_index('i'); f2 = f_.set_index('i'); common = r2.index.intersection(f2.index); r2, f2 = r2.loc[common], f2.loc[common]
        for h in HZ:
            x, y = d.x.to_numpy(), d[f'y{h}'].to_numpy(); s = lambda W: slope(x, y, W); one = np.ones(len(d)); ci = boot(d, s); fx, fy = f_.x.to_numpy(), f_[f'y{h}'].to_numpy(); sf = slope(fx, fy, np.ones(len(f_)))
            dd = lambda W: slope(r2.x.to_numpy(), r2[f'y{h}'].to_numpy(), W) - slope(f2.x.to_numpy(), f2[f'y{h}'].to_numpy(), W); dci = c.multiway_ci(dd, [r2.ta, r2.tb, r2.q], 150, 12); mx, my = d.mx.to_numpy(), d[f'my{h}'].to_numpy(); lx, ly = d.lr0.to_numpy(), d[f'lr{h}'].to_numpy()
            o['byMonths'][h] = {'survives': s(one), 'ci': ci.tolist(), 'lookAlikes': sf, 'realMinusLookAlikes': dd(np.ones(len(r2))), 'realMinusLookAlikesCi': dci.tolist(), 'marketCurveScale': slope(mx, my, one), 'logRatioSlope': slope(lx, ly, one),
                                 'leaderStillAhead': float((np.sign(x) == np.sign(y))[np.abs(x) > .02].mean()), 'leaderStillAheadLookAlikes': float((np.sign(fx) == np.sign(fy))[np.abs(fx) > .02].mean()), 'sdLater': float(np.std(y - s(one) * x))}
        o['bySize'] = {}
        for lo, hi in BINS:
            k = d.x.abs().between(lo, hi - 1e-9); z = d[k]; kf = f_.x.abs().between(lo, hi - 1e-9); zf = f_[kf]
            o['bySize'][f'{lo:.2f}-{min(hi, 1):.2f}'] = {'n': int(k.sum()), 'meanPaperGain': float(z.x.abs().mean()), **{f'survives{h}': float((np.sign(z.x) * z[f'y{h}']).sum() / z.x.abs().sum()) for h in HZ}, **{f'ci{h}': boot(z, lambda W, z=z, h=h: float((W * np.sign(z.x) * z[f'y{h}']).sum() / (W * z.x.abs()).sum()), 200).tolist() for h in (12, 24)}, **{f'lookAlikes{h}': float((np.sign(zf.x) * zf[f'y{h}']).sum() / zf.x.abs().sum()) for h in (12, 24)}}
        return o
    main = lambda d: ~d.bb & (d.big >= 500)
    for nm, k in (('all', lambda d: main(d)), ('superflex', lambda d: main(d) & d.sf), ('oneqb', lambda d: main(d) & ~d.sf), ('playersOnly', lambda d: main(d) & d.picks.eq(0) & d['any'].eq(0)), ('before March 2020', lambda d: main(d) & (d.day < '2020-03-01')), ('from March 2020', lambda d: main(d) & (d.day >= '2020-03-01')), ('bestBall', lambda d: d.bb & (d.big >= 500))): out[nm] = block(real[k(real)], fake[k(fake)])
    return out


def ols(X, y, w): A = X * w[:, None]; return np.linalg.solve(X.T @ A + 1e-9 * np.eye(X.shape[1]), A.T @ y)


def who(real, fake):
    out = {}; main = lambda d: ~d.bb & (d.big >= 500); cuts = {'all': lambda d: main(d), 'superflex': lambda d: main(d) & d.sf, 'oneqb': lambda d: main(d) & ~d.sf, 'before March 2020': lambda d: main(d) & (d.day < '2020-03-01'), 'from March 2020': lambda d: main(d) & (d.day >= '2020-03-01')}
    for nm, k in cuts.items():
        d = real[k(real)]; f_ = fake[k(fake)]; X, Xf = d[FEAT].to_numpy(float), f_[FEAT].to_numpy(float); o = out[nm] = {'n': len(d)}
        for y in ('y12', 'y24', 'own12', 'own24', 'half24'):
            z = d[y].notna().to_numpy(); zf = f_[y].notna().to_numpy(); b = ols(X[z], d[y].to_numpy()[z], np.ones(z.sum())); B = 250 if nm == 'all' else 100; ci = c.multiway_ci(lambda W: ols(X[z], d[y].to_numpy()[z], W), [q[z] for q in clu(d)], B, 5); bf = ols(Xf[zf], f_[y].to_numpy()[zf], np.ones(zf.sum()))
            XC = np.column_stack([X, d.x]); bc = ols(XC[z], d[y].to_numpy()[z], np.ones(z.sum())); o[y] = {t: {'effect': b[i], 'ci': ci[:, i].tolist(), 'lookAlikes': bf[i], 'atEqualConsensusPrice': bc[i]} for i, t in enumerate(FEAT)}
        o['plain'] = {}
        for t in FEAT + ['more assets', 'x']:
            s = np.sign(np.where(np.abs(d[t]) > (.3 if t in FEAT[:-1] else .05), d[t], 0)); u = s != 0; dz = d[u]; sg = s[u]; o['plain'][t] = {'trades': int(u.sum()), 'effectiveAssets': c.n_eff(np.where(sg > 0, dz.ta, dz.tb)), **{f'ahead{h}': float((sg * dz[f'y{h}'] > 0).mean()) for h in (12, 24)}, 'ahead24Ci': boot(dz, lambda W: float((W * (sg * dz.y24 > 0)).sum() / W.sum()), 200).tolist(), 'pointsAhead24': float((sg * dz.own24 > 0)[dz.own24.notna()].mean() + .5 * (dz.own24 == 0)[dz.own24.notna()].mean()), 'paperGain': float((sg * dz.x).mean()), 'gain12': float((sg * dz.y12).mean()), 'gain24': float((sg * dz.y24).mean()), 'gain24Ci': boot(dz, lambda W: float((W * sg * dz.y24).sum() / W.sum()), 200).tolist()}
    return out


if __name__ == '__main__':
    S = side_table(); real, fake = real_and_lookalikes(S)
    for d in (real, fake): d['any'] = 0
    real['any'] = (S.set_index('sid').np.to_numpy().reshape(-1, 2).sum(1))[(~S.nan & (S.v0 > 0)).to_numpy().reshape(-1, 2).all(1)]; fake['any'] = real['any'].to_numpy()[fake.i]; real.to_parquet(c.TMP / 'real.parquet'); fake.to_parquet(c.TMP / 'fake.parquet')
    sh = shrink(real, fake); meta = {'label': 'REAL', 'intervals': 'multiway bootstrap over best asset of side A, best asset of side B and calendar quarter', 'sample': 'no best-ball leagues; larger side worth at least 500 consensus points (about rank 130)', 'unit': 'share of the consensus value traded on day 0'}
    c.save('shrinkage.json', {'_meta': meta, **sh}); f3 = lambda v: '[' + ', '.join(f'{z:+.2f}' for z in v) + ']'
    for nm, o in sh.items(): print(f"{nm:20s} n={o['n']} effAssets={o['effectiveAssets']:.0f}", {h: f"{z['survives']:.2f} {f3(z['ci'])} fake {z['lookAlikes']:.2f} diff {f3(z['realMinusLookAlikesCi'])} mkt {z['marketCurveScale']:.2f} log {z['logRatioSlope']:.2f} ahead {z['leaderStillAhead']:.2f}/{z['leaderStillAheadLookAlikes']:.2f}" for h, z in o['byMonths'].items()})
    print({k: {a_: round(b_, 2) if isinstance(b_, float) else b_ for a_, b_ in v.items() if 'ci' not in a_} for k, v in sh['all']['bySize'].items()})
    W = who(real, fake); c.save('who_wins.json', {'_meta': {**meta, 'effect': 'later lead (share of the value traded) of the side whose package consists entirely of this kind of asset, against a side with none; other kinds held equal. Not adjusted for the price paid', 'atEqualConsensusPrice': 'same, but at an equal consensus price on the trade day', 'lookAlikes': 'same regression on re-paired sides', 'plain': 'trades where the two sides differ by more than 0.3 in the share of value'}, **W})
    for y in ('y12', 'y24', 'own24'): print(y); [print(f"   {t:28s} {z['effect']:+.3f} {f3(z['ci'])} fake {z['lookAlikes']:+.3f} equalprice {z['atEqualConsensusPrice']:+.3f} | " + ' '.join(f"{nm[:9]} {W[nm][y][t]['effect']:+.2f}{f3(W[nm][y][t]['ci'])}" for nm in list(W)[1:])) for t, z in W['all'][y].items()]
    print('plain'); [print(f"   {t:28s}", {k: (round(v, 2) if isinstance(v, float) else [round(q, 2) for q in v] if isinstance(v, list) else v) for k, v in z.items()}) for t, z in W['all']['plain'].items()]
