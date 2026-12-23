"""Chooses model settings on seasons 2018-2020 only (each fitted on earlier seasons). Test seasons 2021+ are never read.
Output: results/tune.json. models.py uses the winners. REAL data."""
import time
import numpy as np
import pandas as pd
import build_panel as b
import harness as H
import models as M
import kalman as K

VAL = (2018, 2019, 2020)


def main():
    t0 = time.time()
    d = H.load()
    d = d[(d.season >= 2014) & (d.season <= 2020)].reset_index(drop=True)
    d['rel'] = M.relevant(d)
    d = d[d.rel & d.played].reset_index(drop=True)
    cols = M.features('inj')
    R = {'validation_seasons': VAL, 'rows': int(d.season.isin(VAL).sum())}
    mse = lambda q, p: float(np.mean((q.pts - p) ** 2))

    def score(fn):
        """Mean squared error per position, averaged over validation seasons."""
        out = {p: [] for p in H.POS}
        for s in VAL:
            tr, te = d[d.season < s], d[d.season == s]
            yh = fn(tr, te)
            for p in H.POS:
                i = (te.pos == p).to_numpy()
                out[p].append(mse(te[i], yh[i]))
        return {p: float(np.sqrt(np.mean(v))) for p, v in out.items()}

    R['simple'] = {k: score(lambda tr, te, k=k: M.pred_simple(te, k, M.fit_simple(tr, k))) for k in ('std', 'ewm', 'xfp')}
    R['ridge_alpha'] = {a: score(lambda tr, te, a=a: M.pred_ridge(te, cols, M.fit_ridge(tr, cols, a))) for a in (30, 100, 300, 1000, 3000)}
    print('ridge', round(time.time() - t0), flush=True)
    G = {}
    for leaves, mind in ((6, 150), (12, 150), (12, 400), (24, 400)):
        import lightgbm as lgb
        best = {}
        for p in H.POS:
            err = np.zeros(8)
            for s in VAL:
                tr, te = d[(d.season < s) & (d.pos == p)], d[(d.season == s) & (d.pos == p)]
                m = lgb.train({**M.GBM, 'num_leaves': leaves, 'min_data_in_leaf': mind}, lgb.Dataset(tr[cols].astype(float), tr.pts), num_boost_round=400)
                for i, r in enumerate(range(50, 401, 50)):
                    err[i] += mse(te, m.predict(te[cols].astype(float), num_iteration=r, num_threads=1)) / len(VAL)
            best[p] = {str(r): float(np.sqrt(e)) for r, e in zip(range(50, 401, 50), err)}
        G[f'leaves={leaves},min_leaf={mind}'] = best
        print('gbm', leaves, mind, round(time.time() - t0), flush=True)
    R['gbm_rounds'] = G
    tot = lambda v: sum(v[p] for p in H.POS)
    R['chosen'] = {'ridge_alpha': min(R['ridge_alpha'], key=lambda a: tot(R['ridge_alpha'][a])),
                   'gbm': {p: min(((v, k, r) for k, g in G.items() for r, v in g[p].items()))[1:] for p in H.POS}}
    H.save('tune', R, {'label': 'REAL', 'what': 'validation RMSE by position, seasons 2018-2020, each fitted on earlier seasons', 'note': 'test seasons 2021-2026 not used'})
    for k in ('simple', 'ridge_alpha'):
        for a, v in R[k].items():
            print(k, a, {p: round(x, 4) for p, x in v.items()})
    for k, g in G.items():
        print(k, {p: (min(v, key=v.get), round(min(v.values()), 4), 'r200', round(v['200'], 4)) for p, v in g.items()})
    print(R['chosen'], round(time.time() - t0))


if __name__ == '__main__':
    main()
