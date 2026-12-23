"""E1 step 1: walk-forward predictions for every contender. Output stays in $FFCC_WORK (player level)."""
import sys, time
import pandas as pd
import build_panel as b
import harness as H
import kalman as K
import models as M

SETS = ('core', 'inj', 'veg', 'all')


def base_table(first=2014):
    d = H.load()
    d = d[d.season >= first].reset_index(drop=True)
    d['rel'] = M.relevant(d)
    return d[d.rel | d.prank_s.notna() | d.prank_t.notna()].reset_index(drop=True)


def add_simple(d, first=2018):
    """Baselines that need no fitting, and the Kalman filter."""
    d['last'] = d.last_pts.fillna(d.prior)
    d['l3'] = d.l3_pts.fillna(d.prior)
    d['savg'] = d.std_pts.where(d.std_n > 0).fillna(d.prior)
    h = b.game_history(pd.read_pickle(f'{H.WORK}/raw.pkl'))
    k, par = K.walk_forward(h, d[['gsis_id', 'season', 'prior']].drop_duplicates(['gsis_id', 'season']), first)
    d = d.merge(k[['gsis_id', 'season', 'i', 'hier', 'hier_var']], how='left', left_on=['gsis_id', 'season', 'std_n'], right_on=['gsis_id', 'season', 'i']).drop(columns='i')
    d['hier'] = d.hier.fillna(d.prior.where(d.season >= first))
    return d, par


def main(first=2018):
    t0 = time.time()
    d, par = add_simple(base_table(), first)
    print('kalman', round(time.time() - t0), flush=True)
    P = pd.DataFrame(index=d.index)
    for s in range(first, 2027):
        tr = d[(d.season < s) & d.played & d.rel]
        te = d[d.season == s]
        for k in ('std', 'ewm', 'xfp'):
            P.loc[te.index, k] = M.pred_simple(te, k, M.fit_simple(tr, k))
        for v in SETS:
            cols = M.features(v)
            P.loc[te.index, f'ridge_{v}'] = M.pred_ridge(te, cols, M.fit_ridge(tr, cols))
            P.loc[te.index, f'gbm_{v}'] = M.pred_gbm(te, cols, M.fit_gbm(tr, cols))
            P.loc[te.index, f'ens_{v}'] = (P.loc[te.index, f'ridge_{v}'] + P.loc[te.index, f'gbm_{v}']) / 2
        print(s, len(tr), len(te), round(time.time() - t0), flush=True)
    d['cons_t'] = H.consensus_points(d, 't')
    d['cons_s'] = H.consensus_points(d, 's')
    d = pd.concat([d, P.clip(lower=0)], axis=1)
    d['cp'] = H.expert_points(d)
    d.to_parquet(f'{H.WORK}/preds.parquet')
    H.save('kalman_parameters', {f'{p}': v for (p, s), v in par.items() if s == 2026}, {'label': 'REAL', 'what': 'fitted on 2014-2025; p0 = sd of the preseason expectation, q = drift per game, a+b*level = weekly sd'})
    print(d.shape)


if __name__ == '__main__':
    main()
