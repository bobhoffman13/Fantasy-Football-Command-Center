"""E1 step 2 (REAL): does any model beat, or add to, free expert consensus in weekly decisions?

Baseline     Sunday-morning consensus: rank order within a position, calibrated points (harness.expert_points, `cp`) across positions.
             The first version of this file compared flex choices with a bare rank curve. That baseline was too weak: turning the
             published points figure into half-PPR closes the whole gap that had looked like a model's edge.
Test         seasons 2021-2026 (week 15), one at a time, everything fitted on earlier seasons.
Decisions    (1) close pairs at one position, (2) close flex pairs, (3) whole lineups on drawn 12-team rosters (lineups.py).
Inactives    main tables keep players who played (the inactive list comes 90 minutes before kickoff);
             *_locked tables fix the choice earlier and pay 0 for a player who did not play.
Primary test blend_inj against the baseline on superflex lineups. Everything else is exploratory.
"""
import time
import numpy as np
import pandas as pd
import lightgbm as lgb
import harness as H
import lineups as L

BLENDS = {'blend_xfp': 'xfp', 'blend_hier': 'hier', 'blend_core': 'ens_core', 'blend_inj': 'ens_inj', 'blend_all': 'ens_all'}
OWN = ['last', 'l3', 'savg', 'std', 'ewm', 'xfp', 'hier', 'ridge_core', 'gbm_core', 'ens_core', 'ridge_inj', 'gbm_inj', 'ens_inj', 'ens_all']
FIXES = {'cp_q': (['inj_q', 'q_dnp'], False), 'cp_line': (['implied'], True), 'cp_line_q': (['implied', 'inj_q', 'q_dnp'], True)}
NEED_LINE = {'ens_all', 'blend_all', 'cp_line', 'cp_line_q'}        # use the closing betting line: not known on Sunday morning


def fit_weight(q, model, cons, pull=100.0):
    """points - consensus = a + w * (model - consensus): w is the share the model deserves next to consensus."""
    x, y = (q[model] - q[cons]).to_numpy(), (q.pts - q[cons]).to_numpy()
    A = np.c_[np.ones(len(x)), x]
    return np.linalg.solve(A.T @ A + np.diag([0.0, pull]), A.T @ y)


def add_blends(d, spec=BLENDS):
    """Stack weights per position from earlier seasons' out-of-sample predictions only. 2020 (Thursday rank curve) seeds 2021."""
    d['c_fit'] = d.cp.where(d.season > 2020, d.cons_t)
    d['rk_fit'] = d.prank_s.where(d.season > 2020, d.prank_t)
    W = {}
    ok = d.played & (d.season >= 2020) & (d.rk_fit <= d.pos.map(H.RANK_FIT)) & d.c_fit.notna()
    for nm, m in spec.items():
        d[nm] = np.nan
        for s in H.TEST:
            for p in H.POS:
                tr = d[ok & (d.season < s) & (d.pos == p) & d[m].notna()]
                a, w = fit_weight(tr, m, 'c_fit')
                i = d.index[(d.season == s) & (d.pos == p) & d.cp.notna()]
                d.loc[i, nm] = d.loc[i, 'cp'] + a + w * (d.loc[i, m] - d.loc[i, 'cp'])
                W.setdefault(nm, {}).setdefault(p, {})[s] = float(w)
        d[nm] = d[nm].fillna(d.cp)
    return W


RES_F = ['c_fit', 'mdiff', 'xdiff', 'esd', 'prior', 'std_n', 'week', 'home', 'opp_allow', 'opp_allow_x', 'ew4_xfp', 'ew8_fpoe', 'ew4_snap', 'trend_snap', 'ew8_rec',
         'inj_q', 'prac_dnp', 'prac_lim', 'vac_same', 'ret_same', 'qb1_out', 'age', 'exp', 'gap_weeks']


def add_residual_gbm(d):
    """LightGBM trained directly on what consensus missed (2020 onward only). No betting line."""
    d['mdiff'], d['xdiff'] = d.ens_inj - d.c_fit, d.xfp - d.c_fit
    d['esd'] = d.esd_s.where(d.season > 2020, d.esd_t) / np.sqrt(d.rk_fit)
    d['gbm_resid'] = np.nan
    P = dict(objective='regression', learning_rate=.02, num_leaves=6, min_data_in_leaf=150, feature_fraction=.5, bagging_fraction=.7, bagging_freq=1, lambda_l2=50,
             num_threads=1, verbosity=-1, seed=3, deterministic=True, force_row_wise=True)
    ok = d.played & (d.season >= 2020) & (d.rk_fit <= d.pos.map(H.RANK_FIT)) & d.ens_inj.notna() & d.c_fit.notna()
    for s in H.TEST:
        for p in H.POS:
            tr = d[ok & (d.season < s) & (d.pos == p)]
            te = d.index[(d.season == s) & (d.pos == p) & d.cp.notna()]
            m = lgb.train(P, lgb.Dataset(tr[RES_F].astype(float), (tr.pts - tr.c_fit)), num_boost_round=120)
            d.loc[te, 'gbm_resid'] = d.loc[te, 'cp'] + m.predict(d.loc[te, RES_F].astype(float), num_threads=1)
    d['gbm_resid'] = d.gbm_resid.fillna(d.cp)


def add_corrections(d):
    """Consensus plus one or two plain corrections (no model of the player at all). Slopes come from earlier seasons:
    the questionable tag is one number for all positions, the team's implied points one slope per position."""
    d['q_dnp'] = d.inj_q * d.prac_dnp
    ok = d.played & (d.season >= 2020) & (d.rk_fit <= d.pos.map(H.RANK_FIT)) & d.c_fit.notna() & d.implied.notna()
    par = {}
    for nm, (cols, line) in FIXES.items():
        d[nm] = d.cp
        for s in H.TEST:
            tr = d[ok & (d.season < s)]
            y = (tr.pts - tr.c_fit) - (tr.pts - tr.c_fit).groupby([tr.season, tr.pos]).transform('mean')
            te = d.index[(d.season == s) & d.cp.notna()]
            adj = pd.Series(0.0, index=te)
            if line:
                for p in H.POS:
                    i, j = tr.index[tr.pos == p], te[(d.pos[te] == p).to_numpy()]
                    x = tr.implied[i] - tr.implied[i].mean()
                    k = float((x * y[i]).sum() / ((x ** 2).sum() + 500))
                    y.loc[i] = y[i] - k * x
                    adj[j] += k * (d.implied[j].fillna(tr.implied[i].mean()) - tr.implied[i].mean())
                    par.setdefault(nm, {}).setdefault(f'implied_{p}', {})[s] = k
            if 'inj_q' in cols:
                X = np.c_[np.ones(len(tr)), tr.inj_q, tr.q_dnp]
                k = np.linalg.solve(X.T @ X + np.diag([0, 25, 25]), X.T @ y)
                adj += k[1] * d.inj_q[te] + k[2] * d.q_dnp[te]
                par.setdefault(nm, {}).setdefault('questionable', {})[s] = float(k[1]); par[nm].setdefault('extra_without_practice', {})[s] = float(k[2])
            d.loc[te, nm] = d.loc[te, 'cp'] + adj
    return par


def prepare():
    d = pd.read_parquet(f'{H.WORK}/preds.parquet')
    d = d[d.season >= 2020].reset_index(drop=True)
    W = add_blends(d)
    add_residual_gbm(d)
    W['corrections'] = add_corrections(d)
    d['c_rank'], d['t_rank'] = -d.prank_s, -d.prank_t.fillna(999)
    d.to_parquet(f'{H.WORK}/e1.parquet')
    return d, W


def startable(d, rank='prank_s', played=True):
    q = d[(d.season >= 2021) & d.after_main & (d[rank] <= d.pos.map(H.STARTABLE)) & d.cp.notna()]
    return (q[q.played] if played else q).reset_index(drop=True)


def lineup_table(q, ros, models, base='cp', y='pts', reps=10):
    out = {}
    for fmt in L.FORMATS:
        A, E = L.simulate(q, ros, [base, *[m for m in models if m != base]], fmt, reps=reps, y=y)
        o = {'lineups': int(len(A)), 'usable_players_per_roster': float(A.usable.mean()), 'points_baseline': H.season_ci(A.groupby('season')[base].mean()),
             'points_best_in_hindsight': H.season_ci(A.groupby('season').best.mean()), 'sd_lineup_around_projection': float((A[base] - E[base]).std()),
             'gain_per_lineup_week': {}, 'win_probability_change': {}}
        for m in models:
            if m == base:
                continue
            g = A.assign(g=A[m] - A[base], w=L.win_rate(A, m, base))
            o['gain_per_lineup_week'][m] = {**H.cluster_ci(g, 'g'), 'share_of_lineups_changed': float((g.g.abs() > 1e-9).mean())}
            o['win_probability_change'][m] = {k: v for k, v in H.cluster_ci(g, 'w').items() if k in ('mean', 'lo', 'hi', 'positive_seasons')}
        # what one point is worth: every team gets one extra point
        o['win_probability_per_point'] = float(L.win_rate(A.assign(plus=A[base] + 1.0), 'plus', base).mean())
        out[fmt] = o
    return out


def main():
    t0 = time.time()
    d, W = prepare()
    ros = pd.read_pickle(f'{H.WORK}/raw.pkl')['ros']
    pl = startable(d)
    models = OWN + ['cons_t', 'cons_s', 'cp'] + list(BLENDS) + ['gbm_resid'] + list(FIXES)
    miss = {m: float(pl[m].isna().mean()) for m in models}
    for m in models:                      # no history yet: fall back to consensus so nobody is dropped
        pl[m] = pl[m].fillna(pl.cp)
    R = {'n_startable_player_weeks': int(len(pl)), 'missing_filled_with_consensus': miss, 'blend_weight_on_model': W}
    R['point_accuracy'] = {m: H.point_metrics(pl, m) for m in models}
    R['rmse_by_position'] = {p: {m: float(np.sqrt(((q.pts - q[m]) ** 2).groupby(q.season).mean()).mean()) for m in models} for p, q in pl.groupby('pos')}
    base = np.sqrt(((pl.pts - pl.cp) ** 2).groupby(pl.season).mean())
    R['rmse_change_vs_consensus'] = {m: H.season_ci(np.sqrt(((pl.pts - pl[m]) ** 2).groupby(pl.season).mean()) - base) for m in models if m != 'cp'}
    g2, gf = H.close_groups(pl), H.flex_groups(pl, cons='cp')
    slim = lambda s, k=('n_decisions', 'gain_per_decision', 'accuracy', 'accuracy_base', 'share_different', 'gain_when_different', 'by_pos'): {a: s[a] for a in k if a in s}
    R['close_pairs'] = {m: slim(H.decision_summary(pl, g2, m, 'c_rank')) for m in models if m not in ('cp', 'cons_s', 'cons_t')}
    R['flex_pairs'] = {m: {k: v for k, v in slim(H.decision_summary(pl, gf, m, 'cp')).items() if k != 'by_pos'} for m in models if m not in ('cp', 'cons_t')}
    pt = pl[pl.groupby(['season', 'week']).prank_t.transform('count') > 50].reset_index(drop=True)      # weeks with a Thursday snapshot
    R['close_pairs']['cons_t'] = slim(H.decision_summary(pt, H.close_groups(pt), 't_rank', 'c_rank'))
    R['flex_pairs']['cons_t'] = {k: v for k, v in slim(H.decision_summary(pt, H.flex_groups(pt, cons='cp'), 'cons_t', 'cp')).items() if k != 'by_pos'}
    s = H.decision_summary(pl, g2, 'cp', 'c_rank')
    R['scale_close_pairs'] = {'coin_flip_vs_consensus': s['coin_flip_vs_base'], 'left_on_bench': s['left_on_bench_base']}
    print('pairs', round(time.time() - t0), flush=True)

    # ---- lineups. A: inactive players known. B: locked early, inactive = 0
    q = d[(d.season >= 2021) & d.after_main & d.cp.notna() & d.prank_s.notna()].reset_index(drop=True)
    qa = q[q.played].reset_index(drop=True)
    for m in models:
        qa[m] = qa[m].fillna(qa.cp)
    R['lineups'] = lineup_table(qa, ros, ['cp'] + [m for m in models if m not in ('cp', 'cons_t')])
    # Thursday comparisons only in weeks where BOTH snapshots exist; a missing one would make that lineup arbitrary
    both = lambda x: (x.groupby(['season', 'week']).prank_t.transform('count') > 50) & (x.groupby(['season', 'week']).prank_s.transform('count') > 50)
    th = lineup_table(qa[both(qa)].reset_index(drop=True), ros, ['cp', 'cons_t'])
    for f in L.FORMATS:
        for k in ('gain_per_lineup_week', 'win_probability_change'):
            R['lineups'][f][k]['cons_t'] = th[f][k]['cons_t']
    qb = d[(d.season >= 2021) & d.after_main & (d.cp.notna() | d.cons_t.notna())]
    qb = qb[both(qb)].reset_index(drop=True)
    R['weeks_with_both_snapshots'] = {int(k): int(v) for k, v in qb.groupby('season').week.nunique().items()}
    qb['pts0'] = qb.pts.where(qb.played, 0.0)
    qb['sunday'], qb['thursday'] = qb.cp.fillna(0.0), qb.cons_t.fillna(0.0)
    qb['sunday_and_inactives'] = qb.sunday.where(qb.played, -50.0)
    qb['blend_inj_locked'] = qb.blend_inj.where(qb.cp.notna(), 0.0)
    R['lineups_when_locked'] = {'rule': 'Baseline: lineup fixed on Sunday morning and never touched again; a player who does not play scores 0.',
                                **lineup_table(qb, ros, ['sunday', 'thursday', 'sunday_and_inactives', 'blend_inj_locked'], base='sunday', y='pts0')}
    # ---- the same check as it really works: inactives are announced 90 minutes before each window, started games are locked
    qb['window'] = np.searchsorted([1, 5, 12], (qb.kick - qb.main_kick).dt.total_seconds() / 3600, side='right')
    R['last_look'] = {'rule': 'Against a lineup fixed on Sunday morning. sunday_and_inactives above is the ceiling: every absence known in advance, no locks.'}
    for f in L.FORMATS:
        A = L.last_look(qb, ros, 'sunday', f); o = R['last_look'][f] = {}
        for k in list(L.LOOKS)[1:]:
            A['w'] = L.win_rate(A, k, 'never touched')
            o[k] = {'points': H.season_ci((A[k] - A['never touched']).groupby(A.season).mean()), 'win_probability': H.season_ci(A.w.groupby(A.season).mean()), 'lineups_changed': float(((A[k] - A['never touched']).abs() > 1e-6).mean())}
        print(f, {k: (round(v['points']['mean'], 2), round(v['points']['lo'], 2), round(v['points']['hi'], 2), round(100 * v['win_probability']['mean'], 2), round(v['lineups_changed'], 3)) for k, v in o.items()})
    print('lineups', round(time.time() - t0), flush=True)

    # ---- does the model know something consensus does not? slope of the consensus error on the disagreement
    R['encompassing_weight'] = {}
    for m in ('savg', 'xfp', 'hier', 'ens_core', 'ens_inj', 'ens_all'):
        slope = lambda z: float(np.polyfit(z[m] - z.cp, z.pts - z.cp, 1)[0])
        R['encompassing_weight'][m] = {**H.season_ci([slope(z) for _, z in pl.groupby('season')]), 'by_pos': {p: H.season_ci([slope(z) for _, z in y.groupby('season')]) for p, y in pl.groupby('pos')}}
    # ---- when the blend disagrees with consensus, does a bigger disagreement make it more right?
    t = H.decide(pl, g2, 'blend_inj', 'c_rank')
    bl = pl.blend_inj.to_numpy(); t['margin'] = np.abs(bl[g2[:, 0]] - bl[g2[:, 1]])
    t = t[t.differs]
    R['override_by_margin'] = {k: {'n': int(len(x)), **{a: v for a, v in H.cluster_ci(x, 'gain').items() if a != 'by_season'}} for k, x in
                               {'under 0.25 points': t[t.margin < .25], '0.25 to 0.5': t[(t.margin >= .25) & (t.margin < .5)], '0.5 to 1': t[(t.margin >= .5) & (t.margin < 1)], '1 and more': t[t.margin >= 1]}.items() if len(x) > 50}
    H.save('e1_decisions', R, {'label': 'REAL', 'test_seasons': '2021-2026 (to week 15), one at a time, fitted on earlier seasons', 'baseline': 'Sunday-morning expert consensus: rank order within a position, calibrated points across positions',
                               'scoring': 'half-PPR (the consensus RB/WR/TE pages rank for full PPR)', 'intervals': 'lo/hi: 95% t interval over 6 seasons; week_lo/week_hi: bootstrap over weeks (narrower, ignores season drift)',
                               'startable': H.STARTABLE, 'close_pair': H.WINDOW, 'flex_pair_within_points': H.FLEX_TOL, 'primary_test': 'blend_inj vs cp, superflex lineups',
                               'uses_closing_line': sorted(NEED_LINE), 'lineups': 'real players and points on drawn rosters (lineups.py)'})
    f3 = lambda c, k=3: f"{c['mean']:+.{k}f} [{c['lo']:+.{k}f},{c['hi']:+.{k}f}] {c['positive_seasons']}/{c['seasons'] if 'seasons' in c else 6}"
    print('\nmodel        RMSE   dRMSE                     | close pair gain              | flex pair gain               | SF lineup gain            | 1QB lineup gain')
    for m in models:
        if m == 'cp':
            continue
        cp = R['close_pairs'].get(m)
        print(f"{m:11s} {R['point_accuracy'][m]['rmse']['mean']:.3f} {f3(R['rmse_change_vs_consensus'][m])} | {f3(cp['gain_per_decision']) if cp else '':30s} | {f3(R['flex_pairs'][m]['gain_per_decision'])} | "
              + ' | '.join(f3(R['lineups'][f]['gain_per_lineup_week'][m], 2) for f in L.FORMATS))
    print('cp RMSE', R['point_accuracy']['cp']['rmse']['mean'], 'coin', f3(R['scale_close_pairs']['coin_flip_vs_consensus']), 'bench', f3(R['scale_close_pairs']['left_on_bench']))
    for f in L.FORMATS:
        o = R['lineups'][f]
        print(f, 'points', o['points_baseline']['mean'], 'best', o['points_best_in_hindsight']['mean'], 'sd', o['sd_lineup_around_projection'], 'win per point', o['win_probability_per_point'])
        print('   win change', {m: f3({k: (100 * v if isinstance(v, float) else v) for k, v in o['win_probability_change'][m].items()}, 2) for m in ('ens_inj', 'blend_xfp', 'blend_core', 'blend_inj', 'blend_all', 'gbm_resid', 'cp_q', 'cp_line', 'cp_line_q', 'cons_t', 'savg')})
        o = R['lineups_when_locked'][f]
        print('   locked', {m: f3(v, 2) for m, v in o['gain_per_lineup_week'].items()}, {m: f3({k: (100 * v if isinstance(v, float) else v) for k, v in x.items()}, 2) for m, x in o['win_probability_change'].items()})
    print('encompassing', {m: f3(v) for m, v in R['encompassing_weight'].items()})
    print('by position, close pairs', {m: {p: f3(v) for p, v in R['close_pairs'][m]['by_pos'].items()} for m in ('blend_inj', 'blend_all', 'ens_inj', 'cp_q', 'cp_line', 'cp_line_q')})
    print('override', {k: (v['n'], f3(v)) for k, v in R['override_by_margin'].items()})
    print('weights 2026', {k: {p: round(v[2026], 2) for p, v in q.items()} for k, q in W.items() if k != 'corrections'}, {k: {p: round(v[2026], 2) for p, v in q.items()} for k, q in W['corrections'].items()}, round(time.time() - t0))


if __name__ == '__main__':
    main()
