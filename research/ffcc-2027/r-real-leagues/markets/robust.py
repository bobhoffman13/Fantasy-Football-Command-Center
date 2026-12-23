"""Step 7. Attempts to break the main results. -> results/robustness.json

1  the balanced curve on trades it never saw: steepness from trades before 2021, balance and partner test on 2021 and on held-out leagues
2  pick prices from trades before 2021 against the lab's older pick table on real pick trades of 2021
3  the yearly cycle of next year's picks, month by month and cycle by cycle
4  who wins with which kind of pick, on two value scales, leaving out one rookie class at a time
5  influence of single quarters, players and leagues; orientation check
"""
import json
import numpy as np, pandas as pd
from scipy.optimize import brentq
import common as c, balance as bl, winners as wn
from pairing import Sides, make_folds, fit_eval, score, Model

SPLIT = pd.Timestamp('2021-01-01'); SH = {(1, 2), (1, 3), (2, 3)}; curve = lambda s: (lambda r: ((np.asarray(r, float) + 12) / 13) ** -s); DP = lambda r: bl.dp(r)


def few_many(a, w, sel, fn):
    k = w[sel & w.kind.eq('players only') & w.snap.notna() & ~w.best_ball]; k = k[[(min(x, y), max(x, y)) in SH for x, y in zip(k.n0, k.n1)]]; z = a[a.trade_id.isin(k.trade_id)].sort_values('r'); v = pd.Series(fn(z.r), z.index).groupby([z.trade_id, z.side]).sum().unstack().loc[k.trade_id]
    f0 = (k.n0 < k.n1).to_numpy(); top = z.drop_duplicates(['trade_id', 'side']).set_index(['trade_id', 'side']).pid.unstack().loc[k.trade_id]; return np.log(np.where(f0, v[1] / v[0], v[0] / v[1])), k.assign(star=np.where(f0, top[0], top[1]))


def curve_check(a, w):
    out = {}
    for nm, sf in (('superflex', True), ('oneqb', False)):
        before, after = w.sf.eq(sf) & (w.day < SPLIT), w.sf.eq(sf) & (w.day >= SPLIT); s = brentq(lambda q: np.median(few_many(a, w, before, curve(q))[0]), .3, 4, xtol=1e-3); o = out[nm] = {'steepnessFromBefore2021': s, 'nBefore': len(few_many(a, w, before, curve(s))[0])}
        for lab, fn in (('balancedCurve', curve(s)), ('dynastyProcess', DP)):
            l, k = few_many(a, w, after, fn); ci = c.multiway_ci(lambda W: c.wquantile(l, .5, W)[0], [k.star, k.league_id], 400); o[f'manyOverFew2021_{lab}'] = {'median': float(np.exp(np.median(l))), 'ci': np.exp(ci).tolist(), 'n': len(l)}
        ok = w.kind.eq('players only') & w.snap.notna() & ~w.best_ball & (w.n0 <= 6) & (w.n1 <= 6) & w.sf.eq(sf); S = Sides(a, w[ok]); r = S.a.r.to_numpy(); late = np.repeat((S.w.day >= SPLIT).to_numpy(), 2); fx = lambda g: Model(lambda t: (g, np.zeros((len(r), 0))))
        for lab, F in (('heldOutLeagues', make_folds(S)), ('testOn2021', [(S.candidates(~late), S.candidates(late))])): d = fit_eval(S, fx(np.log(DP(r))), F)[0]; e = fit_eval(S, fx(np.log(curve(s)(r))), F)[0]; z, q = score(e, S, base=d), score(d, S, base=d); o[lab] = {'n': z['n'], 'pairwise': z['pairwise'], 'top1of20': z['top1'], 'dpPairwise': q['pairwise'], 'dpTop1of20': q['top1'], 'bitsVsDp': z['bitsVsBase'], 'ci': z['bitsVsBaseCi']}
        print(nm, json.dumps(o))
    return out


def pick_check(a, w, names, X, b, t, side, n, steep):
    mid = json.loads((c.RESULTS / 'balance.json').read_text())['averageLabelOfAPlayer']; tr = (w.day < SPLIT).to_numpy().astype(float); th = bl.fit(b, X, t, side, n, tr); P = json.loads((c.LAB / 'shared/params/picks.json').read_text()); pk = ~a.cls.eq('player').to_numpy(); lp = X @ th; sysd = {'thisWork_trainedBefore2021': np.where(pk, lp, 0)}; fu = a.cls.eq('future').to_numpy(); sf = a.sf.to_numpy()
    for lab, col, disc in (('picksJson_marketPrice', 'marketPrice', P['discount']['perYear']), ('picksJson_expectedValue', 'expectedValue', P['discount']['perYear']), ('consensusAtDraft_and_0.8_a_year', 'consensusAtDraft', .8)):
        v = np.zeros(len(a))
        for f_, key in ((True, 'superflex'), (False, 'oneQb')):
            T = {x['slot']: x[col] for x in P[key]}; mx = max(T); val = np.array([T.get(i, T[mx]) for i in range(1, 73)], float); k = pk & (sf == f_); rd = a.pick_round.fillna(1).to_numpy().astype(int); ov = a.ov.fillna(1).clip(1, 72).to_numpy().astype(int); v[k] = np.where(fu[k], disc * np.array([val[(q - 1) * 12:q * 12].mean() for q in range(1, 7)])[rd[k] - 1], val[ov[k] - 1])
        rk = np.log(10376 / np.maximum(v, 1)) / .02343; sysd[lab] = np.where(pk, np.where(sf, mid['superflex'], mid['oneqb']) - np.where(sf, steep['superflex'], steep['oneqb']) * np.log((np.maximum(rk, 0) + 12) / 13), 0)
    lg = pd.factorize(w.league_id)[0]; has = np.bincount(t, pk, n) > 0; kind = np.stack([np.bincount(t[side == s], pk[side == s], n) for s in (0, 1)], 1); cnt = w[['n0', 'n1']].to_numpy(); clean = ((kind[:, 0] == cnt[:, 0]) & (kind[:, 1] == 0)) | ((kind[:, 1] == cnt[:, 1]) & (kind[:, 0] == 0)); test = (w.day >= SPLIT).to_numpy() & has; out = {'tradesWithPicks2021': int(test.sum())}; err = {}
    for lab, s in sysd.items():
        e = np.exp(b + np.where(pk, s, lp)); V = np.bincount(2 * t + side, e, 2 * n); r = np.log(V[0::2] / V[1::2]); err[lab] = np.abs(r); q = test & clean; sg = np.where(kind[q, 0] > 0, 1, -1); L, rs = lg[q], r[q] * sg; ci = c.multiway_ci(lambda W, rs=rs: c.wquantile(rs, .5, W)[0], [L], 300)
        d = err[lab][test] - err['thisWork_trainedBefore2021'][test]; out[lab] = {'medianAbsLog': float(np.median(err[lab][test])), 'meanAbsLog': float(err[lab][test].mean()), 'meanWorseThanThisWork': float(d.mean()), 'ci': c.multiway_ci(lambda W, d=d: float((W * d).sum() / W.sum()), [lg[test]], 300).tolist(), 'pickSideOverPlayerSide_median': float(np.exp(np.median(rs))), 'pickSideCi': np.exp(ci).tolist(), 'nPicksForPlayers': int(q.sum())}; print(lab, json.dumps(out[lab]))
    early, late = th, bl.fit(b, X, t, side, n, 1 - tr); keep = bl.PLAYER; out['labelEffects_before2021_and_2021'] = {k: [float(early[names.index(k)]), float(late[names.index(k)])] for k in keep}; print(out['labelEffects_before2021_and_2021']); return out


def cycle(a, w, names, X, b, t, side, n, B=40):
    """The price path of next year's first-round picks, separately for the drafts of 2020 and 2021 (the only two complete cycles)."""
    mo = a.out.to_numpy() * 12; r1 = (a.cls.eq('future') & a.pick_round.eq(1)).to_numpy(); s = a.pick_season.to_numpy(); keep = [i for i, x in enumerate(names) if not x.startswith('next year round 1, ')]; lg = pd.factorize(w.league_id)[0]; rng = np.random.default_rng(9)
    A = np.column_stack([X[:, keep], (r1 & (s == 2020)).astype(float), (r1 & (s == 2022)).astype(float), *[(r1 & (s == y) & (mo >= lo) & (mo < hi)).astype(float) for y in (2020, 2021) for lo, hi, _ in bl.BINS]]); th = bl.fit(b, A, t, side, n); bo = np.array([bl.fit(b, A, t, side, n, rng.poisson(1., lg.max() + 1)[lg].astype(float), th) for _ in range(B)]); lo, hi = np.percentile(bo, [2.5, 97.5], axis=0); m = len(keep) + 2; out = {'reference': bl.REF, 'unit': 'price of a first-round pick of the next draft divided by its price in the reference period'}
    for i, y in enumerate((2020, 2021)):
        out[f'draft {y}'] = {bl.BINS[j][2]: {'index': float(np.exp(th[m + 5 * i + j])), 'ci': [float(np.exp(lo[m + 5 * i + j])), float(np.exp(hi[m + 5 * i + j]))], 'assets': int(A[:, m + 5 * i + j].sum())} for j in range(5)}; g = bo[:, m + 5 * i] - (bo[:, m + 5 * i + 2] + bo[:, m + 5 * i + 3]) / 2; out[f'draft {y}']['January-February over June-October'] = {'factor': float(np.exp(th[m + 5 * i] - (th[m + 5 * i + 2] + th[m + 5 * i + 3]) / 2)), 'ci': np.exp(np.percentile(g, [2.5, 97.5])).tolist()}
    print(json.dumps(out)); return out


def pick_winners():
    a = pd.read_parquet(c.TMP / 'outcomes.parquet'); S = wn.side_table(); real, fake = wn.real_and_lookalikes(S); good = (~S.nan & (S.v0 > 0)).to_numpy().reshape(-1, 2).all(1); ids = np.flatnonzero(good); sid = a.t * 2 + a.side; ro, fu, r1 = a.cls.eq('rookie'), a.cls.eq('future'), a.pick_round.eq(1); mk = np.where(a.v0 > .6, ((-np.log(np.maximum(a.v0, .55) / 10376) / .02343 + 12) / 13).clip(.3) ** -wn.STEEP, 0.)
    K = {'known slot, round 1': ro & r1, 'known slot, later rounds': ro & ~r1, "next year's round 1": fu & r1, "next year's later rounds": fu & ~r1}; use = (~real.bb & (real.big >= 500)).to_numpy(); d = real[use]; clu = [d.ta, d.tb, d.q]; oth = d[wn.FEAT[1:]].to_numpy(float); out = {}; cls_ = {y: np.bincount(a.t[(ro | fu) & a.pick_season.eq(y)], minlength=len(good))[ids][use] > 0 for y in (2019, 2020, 2021, 2022)}
    def share(m, v): x = np.bincount(sid, v * m, 2 * len(good)) / np.maximum(np.bincount(sid, v, 2 * len(good)), 1e-9); return (x[0::2] - x[1::2])[ids][use]
    for sc, v, pre in (('consensusScale', a.v0.fillna(0).to_numpy(), 'y'), ('marketCurveScale', mk, 'my')):
        F = np.column_stack([share(m.to_numpy(), v) for m in K.values()]); allp = share((ro | fu).to_numpy(), v); o = out[sc] = {}
        for h in (6, 12, 24):
            y = d[f'{pre}{h}'].to_numpy(); X = np.column_stack([F, oth]); bb = wn.ols(X, y, np.ones(len(y))); ci = c.multiway_ci(lambda W: wn.ols(X, y, W), clu, 200, 3); o[f'{h} months'] = {k: {'effect': bb[i], 'ci': ci[:, i].tolist()} for i, k in enumerate(K)}
            X = np.column_stack([allp, oth]); o[f'{h} months']['all picks'] = {'effect': wn.ols(X, y, np.ones(len(y)))[0], 'ci': c.multiway_ci(lambda W: wn.ols(X, y, W)[:1], clu, 200, 3)[:, 0].tolist(), 'withoutDraftOf': {str(q): wn.ols(X[~z], y[~z], np.ones((~z).sum()))[0] for q, z in cls_.items()}}
            print(sc, h, {k: f"{z['effect']:+.2f} [{z['ci'][0]:+.2f},{z['ci'][1]:+.2f}]" for k, z in o[f'{h} months'].items()}, {k: round(z, 2) for k, z in o[f'{h} months']['all picks']['withoutDraftOf'].items()})
    s = lambda z, h: wn.slope(z.x.to_numpy(), z[f'y{h}'].to_numpy(), np.ones(len(z))); top = pd.concat([d.ta, d.tb]); top = top[~top.str.startswith('pick')].value_counts().index[:15]; big = d.lg.value_counts().index[:20]
    out['influence'] = {f'survives{h}': {'all': s(d, h), 'withoutOneQuarter': [min(q := [s(d[d.q != k], h) for k in d.q.unique()]), max(q)], 'withoutOneOf15MostTradedStars': [min(q := [s(d[(d.ta != k) & (d.tb != k)], h) for k in top]), max(q)], 'withoutOneOf20BusiestLeagues': [min(q := [s(d[d.lg != k], h) for k in big]), max(q)]} for h in (6, 12, 24)}
    out['orientation'] = {k: {'mean': float(d[k].mean()), 'se': float(d[k].std() / np.sqrt(len(d)))} for k in ('x', 'y12', 'y24')}; print(json.dumps(out['influence']), out['orientation']); return out


if __name__ == '__main__':
    A = pd.read_parquet(c.TMP / 'assets.parquet'); w0 = pd.read_parquet(c.TMP / 'trades.parquet'); R = {'_meta': {'label': 'REAL'}, 'curve': curve_check(A, w0)}; steep = json.loads((c.RESULTS / 'balance.json').read_text())['_meta']['steepness']; a, w = bl.load(); names, X = bl.design(a); b = bl.base_log(a, steep); z = (a, w, names, X, b, a.t.to_numpy(), a.side.to_numpy(), len(w))
    R['pickPricesOn2021'] = pick_check(*z, steep); R['nextYearPicksCycle'] = cycle(*z); R['whoWinsWithPicks'] = pick_winners(); c.save('robustness.json', R)
