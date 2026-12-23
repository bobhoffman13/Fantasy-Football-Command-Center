"""Step 2. Price curve on player-only trades: which curve, how steep, and does the crowd know more than the experts? -> results/price_curve.json"""
import sys, time
import numpy as np, pandas as pd
import common as c
from pairing import *

a = pd.read_parquet(c.TMP / 'assets.parquet'); w = pd.read_parquet(c.TMP / 'trades.parquet')


def pos_model(base: Model, a, cols):
    """curve plus log multipliers for exogenous labels (position, age ...)."""
    X = np.column_stack(cols).astype(float); nb_ = len(base.start)
    def fn(t): g, G = base(t[:nb_]); return g + X @ t[nb_:], np.column_stack([G, X])
    return Model(fn, [*base.start, *np.zeros(X.shape[1])], base.bounds + [(-3, 3)] * X.shape[1])


def study(name, sel, extra=None, split=None):
    t0 = time.time(); S = Sides(a, w[sel]); late = np.repeat((S.w.day >= split).to_numpy(), 2) if split else None; F = [(S.candidates(~late), S.candidates(late))] if split else make_folds(S); A = S.a; res, ev, par = {}, {}, {}; r = A.r.to_numpy()
    C = curves(r)
    for k, m in C.items(): ev[k], par[k] = fit_eval(S, m, F)
    base = ev['DynastyProcess curve']
    if extra:                                              # other rank sources through the same exponential
        for k, col in extra.items():
            rr = A[col].fillna(420).to_numpy(); ev[k], par[k] = fit_eval(S, curves(rr)['stretched exponential'], F)
    st = C['stretched exponential']; lab = [A.pos.eq('QB'), A.pos.eq('TE'), A.pos.eq('RB'), A.age.fillna(26) - 25.5, (~A.ranked).astype(float)]
    ev['stretched + position and age'], par['stretched + position and age'] = fit_eval(S, pos_model(st, A, lab), F)
    q = A.pid + '|' + pd.PeriodIndex(S.w.day.dt.to_period('Q').to_numpy()[S.sid // 2]).astype(str); gi, gu = pd.factorize(q); best = None
    for l2 in (10., 30., 100.):                                    # crowd price: one deviation per player and quarter, learned from OTHER leagues only
        m = pos_model(st, A, lab); m.groups = (gi, len(gu)); e, p = fit_eval(S, m, F, l2=l2, warm=[x for x in par['stretched + position and age']]); k = f'crowd price per player and quarter (ridge {l2:g})'; ev[k], par[k] = e, p
    for k, e in ev.items():
        res[k] = score(e, S, base=base); nt = {'exponential, own steepness': 1, 'power of rank': 2, 'stretched exponential': 2}.get(k, 7 if k.startswith(('stretched +', 'crowd')) else 2 if extra and k in extra else 0); res[k]['theta'] = np.mean([p[:nt] for p in par[k]], 0).tolist() if nt else []; res[k]['noiseExponent'] = float(np.mean([p[len(p) - 2 - (len(gu) if k.startswith('crowd') else 0)] for p in par[k]])); res[k]['shareNotAboutValue'] = float(np.mean([1 / (1 + np.exp(-p[len(p) - 1 - (len(gu) if k.startswith('crowd') else 0)])) for p in par[k]])); res[k]['thetaByFold'] = [p[:nt].tolist() for p in par[k]] if nt and nt < 3 else []
        z = res[k]; print(f"{name:14s} {k:52s} n={z['n']} pairwise {z['pairwise']:.3f} top1 {z['top1']:.3f} bits {z['bits']:.3f} vsDP {z['bitsVsBase']:+.3f} [{z['bitsVsBaseCi'][0]:+.3f},{z['bitsVsBaseCi'][1]:+.3f}] {np.round(z['theta'], 3)} g{z['noiseExponent']:.2f} eps{z['shareNotAboutValue']:.2f}")
    print(name, 'trades', len(S.w), 'seconds', round(time.time() - t0)); return res, S


if __name__ == '__main__':
    ok = w.kind.eq('players only') & w.snap.notna() & ~w.best_ball & (w.n0 <= 6) & (w.n1 <= 6); out = {}
    out['superflex'], _ = study('SF', ok & w.sf, {'1QB page used for Superflex (wrong format)': 'rk1'})
    out['oneqb'], _ = study('1QB', ok & ~w.sf)
    out['superflex2021'], _ = study('SF 2021', ok & w.sf & (w.day >= '2021-01-15'), {'real Superflex page': 'rkS', '1QB page used for Superflex (wrong format)': 'rk1'})
    out['superflexTrain2020Test2021'], _ = study('SF time split', ok & w.sf, split='2021-01-01')
    out['oneqbTrain2020Test2021'], _ = study('1QB time split', ok & ~w.sf, split='2021-01-01')
    c.save('price_curve.json', {'_meta': {'label': 'REAL, held-out leagues (5 folds)', 'test': 'pick the real partner of a side among 19 sides of the same shape, format and month', 'chance': {'pairwise': .5, 'top1': .05, 'bits': 0}, 'intervals': 'leagues resampled', 'note': 'crowd price = deviation per player and quarter learned from other leagues only'}, **out})
