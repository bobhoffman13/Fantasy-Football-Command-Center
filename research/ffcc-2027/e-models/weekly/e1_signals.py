"""E1 step 3 (REAL): what does Sunday-morning consensus leave on the table?

Part 1  One signal at a time: does it explain points MINUS consensus points? Startable players who played, 2021-2026.
        Effect = points when the signal moves from its 10th to its 90th percentile (yes/no signals: yes minus no),
        position means removed. Interval over the 6 seasons; Holm correction for the number of signals tried.
Part 2  Ablation: own-data model with one group of features removed, and what that does to its error and to lineups.
"""
import sys, time
import numpy as np
import pandas as pd
from scipy import stats
import build_panel as b
import harness as H
import lineups as L
import models as M
import e1_evaluate as E1

# name -> (column or function, known on Sunday morning?)
SIGNALS = {
    'soft matchup (points allowed to the position)': ('opp_allow', True), 'soft matchup (usage allowed)': ('opp_allow_x', True),
    'home game': ('home', True), 'extra days of rest': ('rest', True), 'week of the season': ('week', True),
    'season points above expected points': ('std_fpoe', True), 'last 8 games points above expected': ('ew8_fpoe', True),
    'last game better than his form': (lambda d: d.last_pts - d.ew8_pts, True), 'recent form better than season': (lambda d: d.ew2_pts - d.ew8_pts, True),
    'usage higher than consensus implies': (lambda d: d.ew4_xfp - d.cp, True), 'own model higher than consensus': (lambda d: d.ens_inj - d.cp, True),
    'snap share jumped in last game': ('trend_snap', True), 'team offence strong lately': ('tm_xfp4', True),
    'usage vacated at his position (injuries)': ('vac_same', True), 'usage vacated on the team': ('vac_all', True), 'teammate at his position returns': ('ret_same', True),
    'starting quarterback out': (lambda d: d.qb1_out.where(d.pos != 'QB', 0), True), 'questionable': ('inj_q', True), 'questionable and no practice': (lambda d: d.inj_q * d.prac_dnp, True),
    'first game after missing one or more': (lambda d: ((d.gap_weeks >= 3) & (d.gap_weeks < 20)).astype(float), True), 'rookie': (lambda d: (d.exp == 0).astype(float), True), 'age': ('age', True),
    'experts disagree about him': (lambda d: d.esd_s / np.sqrt(d.prank_s), True), 'rostered in fewer leagues': (lambda d: -d.owned_s, True),
    'team expected to score a lot (closing line)': ('implied', False), 'team favoured (closing line)': ('spread', False), 'wind of 15 mph or more (measured)': (lambda d: (d.wind >= 15).astype(float), False)}


def table(q):
    q = q.assign(e=(q.pts - q.cp) - (q.pts - q.cp).groupby([q.season, q.pos]).transform('mean'))
    rows = {}
    for nm, (c, known) in SIGNALS.items():
        x = (q[c] if isinstance(c, str) else c(q)).astype(float)
        ok = x.notna()
        yes_no = x[ok].nunique() <= 2
        z = x - x.groupby([q.season, q.pos]).transform('mean')
        span = 1.0 if yes_no else float(x[ok].quantile(.9) - x[ok].quantile(.1))
        s = {int(k): float((z[i] * q.e[i]).sum() / (z[i] ** 2).sum() * span) for k, i in q[ok].groupby('season').groups.items()}
        r = H.season_ci(list(s.values()))
        v = np.array(list(s.values()))
        t = v.mean() / (v.std(ddof=1) / np.sqrt(len(v)))
        r.update(p=float(2 * stats.t.sf(abs(t), len(v) - 1)), known_on_sunday_morning=known, by_season=s, n=int(ok.sum()), n_yes=int(x[ok].sum()) if yes_no else None)
        rows[nm] = r
    o = sorted(rows, key=lambda k: rows[k]['p'])
    run = 0.0
    for i, k in enumerate(o):
        run = max(run, min(1.0, rows[k]['p'] * (len(o) - i)))
        rows[k]['p_holm'] = run
    return {k: rows[k] for k in o}


def ablation(d, ros, t0):
    """Leave one group out of ridge + boosting. Predictions for 2020-2026 so that blend weights stay out of sample."""
    full = M.features('inj')
    sets = {'everything': full, **{f'without {g}': [c for c in full if c not in b.GROUPS[g]] for g in ('usage', 'snaps', 'xfp', 'team', 'opp', 'injury', 'bio')},
            'without usage, snaps and expected points': [c for c in full if c not in b.G_USAGE + b.G_SNAP + b.G_XFP],
            'without own points history': [c for c in full if c not in b.G_FORM], 'without preseason expectation': [c for c in full if c not in b.G_PRIOR]}
    a = pd.read_parquet(f'{H.WORK}/preds.parquet')
    a = a[a.season >= 2014].reset_index(drop=True)
    names = {}
    for i, (nm, cols) in enumerate(sets.items()):
        col = f'ab{i}'; names[nm] = col; a[col] = np.nan
        for s in range(2020, 2027):
            tr, te = a[(a.season < s) & a.played & a.rel], a[a.season == s]
            a.loc[te.index, col] = ((M.pred_ridge(te, cols, M.fit_ridge(tr, cols)) + M.pred_gbm(te, cols, M.fit_gbm(tr, cols))) / 2).clip(0)
        print(nm, round(time.time() - t0), flush=True)
    a = a[a.season >= 2020].reset_index(drop=True)
    E1.add_blends(a, {f'bl_{c}': c for c in names.values()})
    a.to_parquet(f'{H.WORK}/ablation.parquet')
    q = a[(a.season >= 2021) & a.after_main & a.cp.notna() & a.prank_s.notna() & a.played].reset_index(drop=True)
    st = q[q.prank_s <= q.pos.map(H.STARTABLE)]
    for c in names.values():
        q[c] = q[c].fillna(q.cp)
    A, _ = L.simulate(q, ros, ['cp', *names.values(), *[f'bl_{c}' for c in names.values()]], 'superflex_12_teams')
    rm = lambda c: np.sqrt(((st.pts - st[c].fillna(st.cp)) ** 2).groupby(st.season).mean())
    out = {}
    for nm, c in names.items():
        out[nm] = {'rmse': float(rm(c).mean()), 'rmse_change_vs_everything': H.season_ci(rm(c) - rm(names['everything'])),
                   'lineup_points_vs_consensus': {k: v for k, v in H.cluster_ci(A.assign(g=A[c] - A.cp), 'g').items() if k in ('mean', 'lo', 'hi', 'positive_seasons')},
                   'blend_lineup_points_vs_consensus': {k: v for k, v in H.cluster_ci(A.assign(g=A[f'bl_{c}'] - A.cp), 'g').items() if k in ('mean', 'lo', 'hi', 'positive_seasons')}}
    return out


def main():
    t0 = time.time()
    d = pd.read_parquet(f'{H.WORK}/e1.parquet')
    raw = pd.read_pickle(f'{H.WORK}/raw.pkl')
    g = raw['games']
    w = pd.concat([g[['season', 'week', x, 'wind']].rename(columns={x: 'team'}) for x in ('home_team', 'away_team')])
    d = d.merge(w.drop_duplicates(['season', 'week', 'team']), how='left', left_on=['season', 'week', 'team_h'], right_on=['season', 'week', 'team'], suffixes=('', '_g'))
    d['wind'] = pd.to_numeric(d.wind, errors='coerce').fillna(0)      # domes have no reading
    q = E1.startable(d)
    R = {'signals': table(q), 'n_player_weeks': int(len(q)), 'signals_tried': len(SIGNALS)}
    R['by_position'] = {p: {k: {x: v[x] for x in ('mean', 'lo', 'hi', 'positive_seasons', 'n', 'p')} for k, v in table(z).items() if v['p'] < .05} for p, z in q.groupby('pos')}
    f3 = lambda c: f"{c['mean']:+.2f} [{c['lo']:+.2f},{c['hi']:+.2f}] {c['positive_seasons']}/6"
    for k, v in R['signals'].items():
        print(f"{k:48s} {f3(v)} p {v['p']:.3f} holm {v['p_holm']:.2f} n {v['n']} yes {v['n_yes']} {'' if v['known_on_sunday_morning'] else 'NOT KNOWN SUNDAY'}")
    for p, v in R['by_position'].items():
        print(p, {k: f3(x) for k, x in v.items()})
    if '--quick' not in sys.argv:
        R['ablation_2021_2026'] = ablation(d, raw['ros'], t0)
        for k, v in R['ablation_2021_2026'].items():
            print(f"{k:45s} rmse {v['rmse']:.3f} {v['rmse_change_vs_everything']['mean']:+.4f} [{v['rmse_change_vs_everything']['lo']:+.4f},{v['rmse_change_vs_everything']['hi']:+.4f}] | model lineup {f3(v['lineup_points_vs_consensus'])} | blend lineup {f3(v['blend_lineup_points_vs_consensus'])}")
        H.save('e1_signals', R, {'label': 'REAL', 'baseline': 'Sunday-morning consensus points (cp)', 'test_seasons': '2021-2026 week 15', 'scoring': 'half-PPR',
                                 'effect': 'points gained when the signal goes from its 10th to its 90th percentile (yes/no: yes minus no), after removing season and position means', 'intervals': '95% t interval over 6 seasons; p_holm corrects for the number of signals'})
    print(round(time.time() - t0))


if __name__ == '__main__':
    main()
