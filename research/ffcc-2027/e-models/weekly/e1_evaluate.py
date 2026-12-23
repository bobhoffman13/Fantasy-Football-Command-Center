"""E1 step 2 (REAL): do home-built models beat, or add to, free expert consensus on weekly decisions?

Baseline: Sunday-morning consensus positional rank. Test seasons 2021-2026 (week 15), each fitted on earlier seasons only.
Test rows: players consensus calls startable (harness.STARTABLE), whose game starts at or after the week's main slate.
Inactives: the main table keeps players who played, because a manager sees the inactive list 90 minutes before kickoff.
The *_dnp0 results instead lock the choice on Sunday morning and give 0 points to a player who did not play.
"""
import sys, time
import numpy as np
import pandas as pd
import lightgbm as lgb
import build_panel as b
import harness as H

SLOTS = dict(QB=1, RB=2, WR=3, TE=1, FLEX=2, SF=1)
ROSTER = dict(QB=2, RB=5, WR=6, TE=2)


def fit_weight(q, model, cons):
    """points - consensus = a + w * (model - consensus): w is the share the model deserves next to consensus."""
    x, y = (q[model] - q[cons]).to_numpy(), (q.pts - q[cons]).to_numpy()
    A = np.c_[np.ones(len(x)), x]
    R = np.diag([0.0, 100.0])                       # light pull toward "consensus only"
    return np.linalg.solve(A.T @ A + R, A.T @ y)


def add_blends(d):
    """Stack weights per position, from earlier seasons' out-of-sample predictions only."""
    d['c_fit'] = d.cons_s.where(d.season > 2020, d.cons_t)
    d['rk_fit'] = d.prank_s.where(d.season > 2020, d.prank_t)
    W = {}
    spec = {'blend_all': ('ens_all', 'cons_s'), 'blend_inj': ('ens_inj', 'cons_s'), 'blend_core': ('ens_core', 'cons_s'), 'blend_xfp': ('xfp', 'cons_s'),
            'blend_t_core': ('ens_core', 'cons_t'), 'blend_t_all': ('ens_all', 'cons_t')}
    ok = d.played & (d.season >= 2020) & (d.rk_fit <= d.pos.map(H.RANK_FIT))
    for nm, (m, c) in spec.items():
        d[nm] = np.nan
        for s in H.TEST:
            for p in H.POS:
                tr = d[ok & (d.season < s) & (d.pos == p) & d[m].notna()]
                cf = 'c_fit' if c == 'cons_s' else 'cons_t'
                tr = tr[tr[cf].notna()]
                a, w = fit_weight(tr, m, cf)
                i = d.index[(d.season == s) & (d.pos == p) & d[c].notna()]
                d.loc[i, nm] = d.loc[i, c] + a + w * (d.loc[i, m] - d.loc[i, c])
                W.setdefault(nm, {}).setdefault(p, {})[s] = float(w)
    return W


RES_F = ['c_fit', 'mdiff', 'xdiff', 'esd', 'prior', 'std_n', 'week', 'implied', 'spread', 'total', 'home', 'opp_allow', 'opp_allow_x', 'ew4_xfp', 'ew8_fpoe', 'ew4_snap', 'trend_snap',
         'inj_q', 'prac_dnp', 'prac_lim', 'vac_same', 'ret_same', 'qb1_out', 'age', 'exp', 'gap_weeks']


def add_residual_gbm(d):
    """LightGBM trained directly on what consensus missed (2020 onward only)."""
    d['mdiff'], d['xdiff'] = d.ens_all - d.c_fit, d.xfp - d.c_fit
    d['esd'] = d.esd_s.where(d.season > 2020, d.esd_t) / np.sqrt(d.rk_fit)
    d['gbm_resid'] = np.nan
    P = dict(objective='regression', learning_rate=.02, num_leaves=6, min_data_in_leaf=150, feature_fraction=.5, bagging_fraction=.7, bagging_freq=1, lambda_l2=50,
             num_threads=1, verbosity=-1, seed=3, deterministic=True, force_row_wise=True)
    ok = d.played & (d.season >= 2020) & (d.rk_fit <= d.pos.map(H.RANK_FIT)) & d.ens_all.notna()
    for s in H.TEST:
        for p in H.POS:
            tr = d[ok & (d.season < s) & (d.pos == p)]
            te = d.index[(d.season == s) & (d.pos == p) & d.cons_s.notna()]
            m = lgb.train(P, lgb.Dataset(tr[RES_F].astype(float), (tr.pts - tr.c_fit)), num_boost_round=120)
            d.loc[te, 'gbm_resid'] = d.loc[te, 'cons_s'] + m.predict(d.loc[te, RES_F].astype(float), num_threads=1)


def lineup_points(P, Y, pos):
    """Points of the lineup that maximizes predictions P. Slots nest (FLEX inside SF), so greedy is exact."""
    o = np.argsort(-P, kind='stable')
    left, tot, qb, chosen = {'QB': 1, 'RB': 2, 'WR': 3, 'TE': 1}, 0.0, [], []
    rest = []
    for i in o:
        p = pos[i]
        if left[p] > 0:
            left[p] -= 1; tot += Y[i]
        else:
            rest.append(i)
    flex = 2
    sf = None
    for i in rest:                                     # best remaining first
        if pos[i] != 'QB' and flex > 0:
            flex -= 1; tot += Y[i]
        elif sf is None:
            sf = i; tot += Y[i]
        if flex == 0 and sf is not None:
            break
    return tot


def lineup_sim(d, preds, reps=12, teams=12, seed=17, zero=False):
    """Weekly 12-team Superflex rosters drawn by a noisy snake draft on season-long strength; real points."""
    rng = np.random.default_rng(seed)
    rows, sds = [], []
    d = d[d.xfp.notna() & d.cons_s.notna()]
    for (s, w), g in d.groupby(['season', 'week']):
        pools = {p: g[g.pos == p] for p in H.POS}
        if any(len(pools[p]) < teams * ROSTER[p] for p in H.POS):
            pools = {p: q for p, q in pools.items()}
        arr = {p: (q[preds].to_numpy(float), (q.pts.fillna(0) if zero else q.pts).to_numpy(float), q.xfp.to_numpy(float)) for p, q in pools.items()}
        for _ in range(reps):
            rost = [[] for _ in range(teams)]
            for p in H.POS:
                X, Y, S = arr[p]
                o = np.argsort(-(S + rng.normal(0, 1.5, len(S))))[:teams * ROSTER[p]]
                order = rng.permutation(teams)
                for r in range(ROSTER[p]):
                    t = order if r % 2 == 0 else order[::-1]
                    for j, k in enumerate(t):
                        ix = r * teams + j
                        if ix < len(o):
                            rost[k].append((p, o[ix]))
            for t in rost:
                pos = [p for p, _ in t]
                PX = np.array([arr[p][0][i] for p, i in t]); Yv = np.array([arr[p][1][i] for p, i in t])
                rows.append((s, w, *[lineup_points(np.nan_to_num(PX[:, k], nan=-99), Yv, pos) for k in range(len(preds))], lineup_points(Yv, Yv, pos)))
    return pd.DataFrame(rows, columns=['season', 'week', *preds, 'hindsight'])


def main():
    t0 = time.time()
    d = pd.read_parquet(f'{H.WORK}/preds.parquet')
    d = d[d.season >= 2020].reset_index(drop=True)
    W = add_blends(d)
    add_residual_gbm(d)
    d['c_rank'], d['t_rank'] = -d.prank_s, -d.prank_t.fillna(999)
    d.to_parquet(f'{H.WORK}/e1.parquet')
    st = d[(d.season >= 2021) & d.after_main & (d.prank_s <= d.pos.map(H.STARTABLE)) & d.cons_s.notna()].reset_index(drop=True)
    pl = st[st.played].reset_index(drop=True)
    # thin history (rookies early on) can leave a model without a prediction: fall back to consensus so nobody is dropped
    models = ['std', 'ewm', 'xfp', 'ridge_core', 'gbm_core', 'ens_core', 'ens_inj', 'ens_veg', 'ridge_all', 'gbm_all', 'ens_all', 'cons_t', 'cons_s', 'blend_xfp', 'blend_core', 'blend_inj', 'blend_all', 'gbm_resid']
    miss = {m: float(pl[m].isna().mean()) for m in models}
    for q in (st, pl):
        for m in models:
            q[m] = q[m].fillna(q.cons_s)
    R = {'missing_filled_with_consensus': miss, 'n_startable_rows': int(len(st)), 'n_played': int(len(pl)), 'blend_weight_on_model': W}
    R['point_accuracy'] = {m: H.point_metrics(pl, m) for m in models}
    R['point_accuracy_by_pos'] = {p: {m: {k: round(H.point_metrics(q.reset_index(drop=True), m)[k]['mean'], 3) for k in ('mae', 'rmse', 'spearman')} for m in ('std', 'xfp', 'ens_core', 'ens_all', 'cons_t', 'cons_s', 'blend_all')} for p, q in pl.groupby('pos')}
    # paired error differences against Sunday consensus
    R['rmse_change_vs_consensus'] = {}
    for m in models:
        v = pl.assign(a=(pl.pts - pl[m]) ** 2, c=(pl.pts - pl.cons_s) ** 2).groupby('season')[['a', 'c']].mean()
        R['rmse_change_vs_consensus'][m] = H.season_ci(np.sqrt(v.a) - np.sqrt(v.c))
    g2, g3, gf = H.close_groups(pl), H.close_groups(pl, size=3), H.flex_groups(pl)
    print('pairs', len(g2), 'trios', len(g3), 'flex', len(gf), round(time.time() - t0))
    R['close_pairs'] = {m: H.decision_summary(pl, g2, m, 'c_rank') for m in models if m != 'cons_s'}
    R['close_trios'] = {m: {k: v for k, v in H.decision_summary(pl, g3, m, 'c_rank').items() if k != 'by_pos'} for m in ('xfp', 'ens_core', 'ens_all', 'blend_core', 'blend_all', 'gbm_resid', 'cons_t')}
    R['flex_pairs'] = {m: {k: v for k, v in H.decision_summary(pl, gf, m, 'cons_s').items() if k != 'by_pos'} for m in ('xfp', 'ens_core', 'ens_all', 'blend_core', 'blend_all', 'gbm_resid')}
    # does the model know something consensus does not? slope of the consensus error on the disagreement
    R['encompassing_weight'] = {}
    for m in ('std', 'xfp', 'ens_core', 'ens_inj', 'ens_veg', 'ens_all'):
        s = {int(k): float(np.polyfit(q[m] - q.cons_s, q.pts - q.cons_s, 1)[0]) for k, q in pl.groupby('season')}
        R['encompassing_weight'][m] = {**H.season_ci(list(s.values())), 'by_season': s,
                                       'by_pos': {p: H.season_ci([np.polyfit(z[m] - z.cons_s, z.pts - z.cons_s, 1)[0] for _, z in q.groupby('season')]) for p, q in pl.groupby('pos')}}
    # locked on Sunday morning, inactive = 0
    z = st.copy(); z['pts'] = z.pts.where(z.played, 0.0)
    gz = H.close_groups(z)
    R['close_pairs_dnp0'] = {m: H.decision_summary(z, gz, m, 'c_rank') for m in ('ens_all', 'blend_all', 'cons_t')}
    # Thursday view: decisions that look close on Thursday night, does waiting for Sunday consensus help?
    th = d[(d.season >= 2021) & d.after_main & (d.prank_t <= d.pos.map(H.STARTABLE)) & d.cons_t.notna()].reset_index(drop=True)
    th['s_rank'] = -th.prank_s.fillna(999); th['tr'] = -th.prank_t
    for m in ('ens_core', 'ens_all', 'blend_t_core', 'blend_t_all'):
        th[m] = th[m].fillna(th.cons_t)
    tp = th[th.played].reset_index(drop=True); tz = th.copy(); tz['pts'] = tz.pts.where(tz.played, 0.0)
    R['thursday_decisions'] = {'played_only': {m: H.decision_summary(tp, H.close_groups(tp, 'prank_t'), m, 'tr') for m in ('s_rank', 'ens_core', 'blend_t_core', 'ens_all', 'blend_t_all')},
                               'dnp_counts_zero': {m: H.decision_summary(tz, H.close_groups(tz, 'prank_t'), m, 'tr') for m in ('s_rank', 'blend_t_core', 'blend_t_all')}}
    H.save('e1_decisions', R, {'label': 'REAL', 'test_seasons': '2021-2026 week 15, one at a time, fitted on earlier seasons', 'baseline': 'Sunday-morning FantasyPros consensus positional rank',
                               'scoring': 'half-PPR (consensus pages are full PPR)', 'intervals': 'lo/hi: 95% t interval over seasons; week_lo/week_hi: bootstrap over weeks',
                               'startable': H.STARTABLE, 'close': H.WINDOW, 'gain': 'points of the model choice minus points of the consensus choice, per decision'})
    f3 = lambda c: f"{c['mean']:+.3f} [{c['lo']:+.3f},{c['hi']:+.3f}]"
    print('\nPOINT ACCURACY'); [print(f"{m:11s} MAE {R['point_accuracy'][m]['mae']['mean']:.3f} RMSE {R['point_accuracy'][m]['rmse']['mean']:.3f} rho {R['point_accuracy'][m]['spearman']['mean']:.3f} bias {R['point_accuracy'][m]['bias']['mean']:+.2f} dRMSE {f3(R['rmse_change_vs_consensus'][m])}") for m in models]
    for nm in ('close_pairs', 'close_trios', 'flex_pairs', 'close_pairs_dnp0'):
        print('\n' + nm); [print(f"{m:11s} gain {f3(v['gain_per_decision'])} wk[{v['gain_per_decision']['week_lo']:+.3f},{v['gain_per_decision']['week_hi']:+.3f}] acc {v['accuracy']['mean']:.4f} base {v['accuracy_base']['mean']:.4f} differs {v['share_different']:.2f} gain|diff {f3(v['gain_when_different']) if 'gain_when_different' in v else ''} n {v['n_decisions']}") for m, v in R[nm].items()]
    x = R['close_pairs']['ens_all']; print('coin', f3(x['coin_flip_vs_base']), 'hindsight', f3(x['left_on_bench_base']))
    for k, v in R['thursday_decisions'].items():
        print('\nthursday', k); [print(f"{m:11s} gain {f3(c['gain_per_decision'])} acc {c['accuracy']['mean']:.4f} base {c['accuracy_base']['mean']:.4f}") for m, c in v.items()]
    print('\nencompassing'); [print(m, f3(v), {p: f3(c) for p, c in v['by_pos'].items()}) for m, v in R['encompassing_weight'].items()]
    print('W', {k: {p: list(v.values())[-1] for p, v in q.items()} for k, q in W.items()}, round(time.time() - t0))


if __name__ == '__main__':
    main()
