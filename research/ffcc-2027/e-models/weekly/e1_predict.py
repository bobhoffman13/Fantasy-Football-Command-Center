"""E1 step 1: walk-forward predictions for every contender. Output stays in $FFCC_WORK (player level)."""
import sys, time
import numpy as np
import pandas as pd
import build_panel as b
import harness as H
import models as M

FEAT = {
    'core': [c for g in ('form', 'prior', 'usage', 'snaps', 'xfp', 'team', 'opp', 'bio') for c in b.GROUPS[g]],
}
FEAT['inj'] = FEAT['core'] + b.G_INJ
FEAT['veg'] = FEAT['core'] + b.G_VEGAS
FEAT['all'] = FEAT['core'] + b.G_INJ + b.G_VEGAS


def main(first=2018):
    t0 = time.time()
    d = H.load()
    d = d[d.season >= 2014].reset_index(drop=True)
    d['rel'] = M.relevant(d)
    keep = d.rel | d.prank_s.notna() | d.prank_t.notna()
    d = d[keep].reset_index(drop=True)
    P = pd.DataFrame(index=d.index)
    for s in range(first, 2027):
        tr = d[(d.season < s) & d.played & d.rel]
        te = d[d.season == s]
        for k in ('std', 'ewm', 'xfp'):
            P.loc[te.index, k] = M.pred_simple(te, k, M.fit_simple(tr, k))
        for v, cols in FEAT.items():
            P.loc[te.index, f'ridge_{v}'] = M.pred_ridge(te, cols, M.fit_ridge(tr, cols))
            P.loc[te.index, f'gbm_{v}'] = M.pred_gbm(te, cols, M.fit_gbm(tr, cols))
            P.loc[te.index, f'ens_{v}'] = (P.loc[te.index, f'ridge_{v}'] + P.loc[te.index, f'gbm_{v}']) / 2
        print(s, len(tr), len(te), round(time.time() - t0), flush=True)
    d['cons_t'] = H.consensus_points(d, 't')
    d['cons_s'] = H.consensus_points(d, 's')
    out = pd.concat([d, P.clip(lower=0)], axis=1)
    out.to_parquet(f'{H.WORK}/preds.parquet')
    print(out.shape)


if __name__ == '__main__':
    main()
