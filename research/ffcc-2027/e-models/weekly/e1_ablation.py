"""E1 step 4 (REAL): which inputs matter, and would more data or features help?

  python3 e1_ablation.py drop|add|curve      each part runs separately and merges into results/e1_ablation.json
The model is the average of ridge and LightGBM. Test: startable players 2021-2026, consensus baseline as in e1_evaluate.py.
"""
import json, sys, time
import numpy as np
import pandas as pd
import build_panel as b
import harness as H
import models as M

ALL = [c for g in b.GROUPS.values() for c in g]


def predict(d, cols, rows=lambda q, s: q, kinds=('ridge', 'gbm')):
    out = pd.Series(np.nan, index=d.index)
    for s in H.TEST:
        tr = d[(d.season < s) & d.played & d.rel]
        tr = rows(tr, s)
        te = d[d.season == s]
        P = []
        if 'ridge' in kinds:
            P.append(M.pred_ridge(te, cols, M.fit_ridge(tr, cols)))
        if 'gbm' in kinds:
            P.append(M.pred_gbm(te, cols, M.fit_gbm(tr, cols)))
        out[te.index] = np.mean(P, axis=0)
    return out.clip(lower=0)


def score(d, col, base=None):
    pl = d[(d.season >= 2021) & d.after_main & d.played & (d.prank_s <= d.pos.map(H.STARTABLE)) & d.cons_s.notna()].reset_index(drop=True)
    pl[col] = pl[col].fillna(pl.cons_s)
    pl['c_rank'] = -pl.prank_s
    r = {'rmse': H.season_ci([np.sqrt(((q.pts - q[col]) ** 2).mean()) for _, q in pl.groupby('season')]),
         'close_pair_gain_vs_consensus': {k: v for k, v in H.decision_summary(pl, H.close_groups(pl), col, 'c_rank')['gain_per_decision'].items() if k not in ('by_season',)}}
    if base is not None:
        pl[base] = pl[base].fillna(pl.cons_s)
        r['rmse_change'] = H.season_ci([np.sqrt(((q.pts - q[col]) ** 2).mean()) - np.sqrt(((q.pts - q[base]) ** 2).mean()) for _, q in pl.groupby('season')])
    # what it adds next to consensus (slope of the consensus error on the disagreement, and the implied best-case RMSE cut)
    sl = [np.polyfit(q[col] - q.cons_s, q.pts - q.cons_s, 1)[0] for _, q in pl.groupby('season')]
    r['weight_next_to_consensus'] = H.season_ci(sl)
    return r


def main(part):
    t0 = time.time()
    d = pd.read_parquet(f'{H.WORK}/preds.parquet')
    d['full'] = d.ens_all
    fn = H.RESULTS / 'e1_ablation.json'
    R = {}
    if part == 'drop':
        R['full_model'] = score(d, 'full')
        R['drop_one_group'] = {}
        for g in b.GROUPS:
            cols = [c for c in ALL if c not in b.GROUPS[g]]
            d['v'] = predict(d, cols)
            R['drop_one_group'][g] = score(d, 'v', 'full')
            r = R['drop_one_group'][g]; print(g, {k: round(v['mean'], 3) for k, v in r.items()}, [round(r['rmse_change'][x], 3) for x in ('lo', 'hi')], round(time.time() - t0), flush=True)
    if part == 'add':
        base = b.G_PRIOR + ['std_n', 'std_pts']
        d['b0'] = predict(d, base)
        R['add_to_prior_and_season_mean'] = {'base': score(d, 'b0')}
        for g in b.GROUPS:
            if g == 'prior':
                continue
            d['v'] = predict(d, list(dict.fromkeys(base + b.GROUPS[g])))
            R['add_to_prior_and_season_mean'][g] = score(d, 'v', 'b0')
            r = R['add_to_prior_and_season_mean'][g]; print(g, {k: round(v['mean'], 3) for k, v in r.items()}, round(time.time() - t0), flush=True)
    if part == 'curve':
        R['learning_curve'] = {}
        for k in (1, 2, 3, 5, 7):
            d['v'] = predict(d, ALL, lambda q, s, k=k: q[q.season >= s - k])
            r = R['learning_curve'][f'last_{k}_seasons'] = score(d, 'v', 'full')
            r['train_rows'] = int(np.mean([((d.season < s) & (d.season >= s - k) & d.played & d.rel).sum() for s in H.TEST]))
            print(k, r['train_rows'], {a: round(v['mean'], 3) for a, v in r.items() if isinstance(v, dict)}, round(time.time() - t0), flush=True)
        full_n = int(np.mean([((d.season < s) & d.played & d.rel).sum() for s in H.TEST]))
        R['learning_curve']['all_seasons'] = {**score(d, 'full'), 'train_rows': full_n}
        # MSE = floor + c / rows  ->  what infinite data of the same kind could still give
        x = np.array([1 / v['train_rows'] for v in R['learning_curve'].values()]); y = np.array([v['rmse']['mean'] ** 2 for v in R['learning_curve'].values()])
        c, a = np.polyfit(x, y, 1)
        R['learning_curve_fit'] = {'rmse_now': float(np.sqrt(y[-1])), 'rmse_with_unlimited_similar_data': float(np.sqrt(a)), 'rmse_with_double_data': float(np.sqrt(a + c / (2 * full_n)))}
        print(R['learning_curve_fit'])
    old = json.loads(fn.read_text()) if fn.exists() else {}      # merge at write time: parts may run in any order
    H.save('e1_ablation', {k: v for k, v in {**old, **R}.items() if k != '_meta'}, {'label': 'REAL', 'model': 'mean of ridge and LightGBM', 'test': 'startable players 2021-2026 that played', 'intervals': '95% t over seasons'})


if __name__ == '__main__':
    main(sys.argv[1])
