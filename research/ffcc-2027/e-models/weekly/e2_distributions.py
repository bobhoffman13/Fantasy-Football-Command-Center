"""E2 (REAL): honest floors and ceilings. Which way of drawing a range around a projection is calibrated on unseen seasons?

All methods share the same centre (consensus points, cp) and differ only in the spread around it.
  normal_const   same bell curve for everybody at a position          normal_line   bell curve, spread grows with the projection
  gamma          skewed curve with the same mean and spread           empirical     real past misses, rescaled (weekly_dist.json)
  local          past scores of players with a similar projection     quantreg      straight line per percentile
  gbm            LightGBM quantiles with 20 features                  own_games     percentiles of the player's own last 16 games
  own_misses     consensus + his own past misses                      experts       best and worst expert rank turned into points
Score: average pinball loss over the 1st..99th percentile, times two (= CRPS, in points, lower is better), and coverage:
how often the result lands at or below the promised 10/25/50/75/90% point.

Then: is a player's own volatility real? Split-half and year-to-year repeatability against shuffled players, and the change in
CRPS when his spread is scaled by his own (shrunk) record.
"""
import time, warnings
import numpy as np
import pandas as pd
import lightgbm as lgb
from scipy import stats
from statsmodels.regression.quantile_regression import QuantReg
import harness as H

warnings.filterwarnings('ignore', category=Warning, module='statsmodels'); warnings.filterwarnings('ignore', message='Maximum number of iterations')
TAU = np.arange(1, 100) / 100
SHOW = [.1, .25, .5, .75, .9]
KNOTS = np.array([.03, .1, .25, .4, .5, .6, .75, .9, .97])
GF = ['c', 'esd', 'ew8_pts', 'ew8_xfp', 'std_n', 'ew4_snap', 'ew8_tshare', 'ew4_ashare', 'ew8_cshare', 'ew8_rec', 'adot', 'over_xfp', 'vol', 'inj_q', 'prac_dnp', 'prac_lim', 'exp', 'age', 'week', 'vac_same']


def spread_line(mu, r, bins=12):
    """sd = a + b * projection from root mean squares in equal-count bins."""
    q = pd.qcut(pd.Series(mu).rank(method='first'), bins, labels=False).to_numpy()
    m = np.array([mu[q == i].mean() for i in range(bins)])
    s = np.array([np.sqrt(np.mean(r[q == i] ** 2)) for i in range(bins)])
    b, a = np.polyfit(m, s, 1)
    return lambda x: np.maximum(a + b * np.asarray(x, float), 1.0)


def widen(q, knots, tau=TAU):
    """Percentiles at a few levels -> all levels: straight lines on the normal-quantile scale, extended at both ends."""
    z, zk = stats.norm.ppf(tau), stats.norm.ppf(knots)
    q = np.sort(q, axis=1)
    out = np.empty((len(q), len(tau)))
    for i in range(len(q)):
        out[i] = np.interp(z, zk, q[i])
        lo, hi = z < zk[0], z > zk[-1]
        out[i, lo] = q[i, 0] + (z[lo] - zk[0]) * (q[i, 1] - q[i, 0]) / (zk[1] - zk[0])
        out[i, hi] = q[i, -1] + (z[hi] - zk[-1]) * (q[i, -1] - q[i, -2]) / (zk[-1] - zk[-2])
    return out


def crps(q, y, tau=TAU):
    e = y[:, None] - q
    return 2 * np.mean(np.maximum(tau * e, (tau - 1) * e), axis=1)


def volatility(d, k=None):
    """Mean squared standardized miss over the player's earlier ranked games (all seasons since 2020), and how many there are."""
    d = d.sort_values(['gsis_id', 'k'])
    g = d.groupby('gsis_id')
    z2 = d.z.where(d.played) ** 2
    n = z2.notna().groupby(d.gsis_id).cumsum() - z2.notna().astype(int)
    s = z2.fillna(0).groupby(d.gsis_id).cumsum() - z2.fillna(0)
    return s.reindex(d.index), n.reindex(d.index)


def load():
    d = pd.read_parquet(f'{H.WORK}/e1.parquet')
    d['c'] = d.c_fit
    d = d[(d.after_main | (d.season == 2020)) & d.c.notna() & (d.rk_fit <= d.pos.map(H.RANK_FIT)) & d.played].reset_index(drop=True)
    d['adot'] = d.ew4_ashare / d.ew4_tshare.clip(lower=.02)
    d['over_xfp'] = d.ew8_fpoe / d.ew8_xfp.clip(lower=1)
    # standardized miss with a spread learned from earlier seasons only
    d['sd'] = np.nan
    for s in sorted(d.season.unique()):
        for p in H.POS:
            tr = d[(d.season < s) & (d.pos == p)] if s > 2020 else d[(d.season == s) & (d.pos == p)]
            i = d.index[(d.season == s) & (d.pos == p)]
            d.loc[i, 'sd'] = spread_line(tr.c.to_numpy(), (tr.pts - tr.c).to_numpy())(d.c[i])
    d['z'] = (d.pts - d.c) / d.sd
    s, n = volatility(d)
    d['v_sum'], d['v_n'] = s, n
    d['vol'] = (d.v_sum + 30) / (d.v_n + 30)
    return d


def own_history():
    """Player's last 16 games before each week (any season): percentile table keyed by gsis_id, season, week."""
    import build_panel as b
    h = b.game_history(pd.read_pickle(f'{H.WORK}/raw.pkl'))
    h = h[h.season >= 2018][['gsis_id', 'k', 'pts']].sort_values(['gsis_id', 'k'])
    return {g: (x.k.to_numpy(), x.pts.to_numpy()) for g, x in h.groupby('gsis_id')}


def predict(d, s, own):
    """All methods for test season s: dict name -> (rows, 99) percentiles, aligned with d[d.season == s]."""
    te = d[d.season == s]
    out = {m: np.full((len(te), 99), np.nan) for m in ('normal_const', 'normal_line', 'gamma', 'empirical', 'local', 'quantreg', 'gbm', 'own_games', 'own_misses', 'experts', 'empirical_own_vol')}
    zt = stats.norm.ppf(TAU)
    for p in H.POS:
        tr, w = d[(d.season < s) & (d.pos == p)], (te.pos == p).to_numpy()
        q = te[w]
        mu, y0, m0 = q.c.to_numpy(), tr.pts.to_numpy(), tr.c.to_numpy()
        e = y0 - m0
        f = spread_line(m0, e)
        sd = f(mu)
        out['normal_const'][w] = mu[:, None] + e.std() * zt
        out['normal_line'][w] = mu[:, None] + sd[:, None] * zt
        k = (np.maximum(mu, .5) / sd) ** 2
        out['gamma'][w] = stats.gamma.ppf(TAU, k[:, None], scale=(np.maximum(mu, .5) / k)[:, None])
        zq = np.quantile(e / f(m0), TAU)
        out['empirical'][w] = np.maximum(mu[:, None] + sd[:, None] * zq, 0)
        # own volatility, shrunk with the pseudo-count that worked best on the training seasons
        z = (e / f(m0))
        def loss(k0, a=tr):
            v = np.sqrt((a.v_sum + k0) / (a.v_n + k0)).to_numpy()
            return crps(np.maximum(m0[:, None] + (f(m0) * v)[:, None] * np.quantile(z / v, TAU), 0), y0).mean()
        grid = [10, 20, 40, 80, 160, 1e9]
        k0 = min(grid, key=loss)
        v0, v1 = np.sqrt((tr.v_sum + k0) / (tr.v_n + k0)).to_numpy(), np.sqrt((q.v_sum + k0) / (q.v_n + k0)).to_numpy()
        out['empirical_own_vol'][w] = np.maximum(mu[:, None] + (sd * v1)[:, None] * np.quantile(z / v0, TAU), 0)
        out.setdefault('_k0', {})[p] = k0
        # scores of players with a similar projection
        o = np.argsort(m0)
        ms, ys = m0[o], y0[o]
        half = min(200, len(ms) // 4)          # fewer neighbours while there are few seasons
        for i, m in zip(np.where(w)[0], mu):
            j = np.clip(np.searchsorted(ms, m), half, len(ms) - half)
            out['local'][i] = np.quantile(ys[j - half:j + half], TAU)
        X = np.c_[np.ones(len(tr)), m0]
        b = np.array([QuantReg(y0, X).fit(q=t, max_iter=200).params for t in KNOTS])
        out['quantreg'][w] = np.maximum(widen(b[:, 0] + mu[:, None] * b[:, 1], KNOTS), 0)
        P = dict(objective='quantile', learning_rate=.05, num_leaves=6, min_data_in_leaf=100, feature_fraction=.6, bagging_fraction=.7, bagging_freq=1, lambda_l2=20, num_threads=1, verbosity=-1, seed=1, deterministic=True, force_row_wise=True)
        G = np.column_stack([lgb.train({**P, 'alpha': float(t)}, lgb.Dataset(tr[GF].astype(float), e), num_boost_round=60).predict(q[GF].astype(float), num_threads=1) for t in KNOTS])
        out['gbm'][w] = np.maximum(mu[:, None] + widen(G, KNOTS), 0)
    # his own games
    emp = out['empirical']
    for i, r in enumerate(te.itertuples()):
        ks, ps = own.get(r.gsis_id, (np.array([]), np.array([])))
        x = ps[ks < r.k][-16:]
        out['own_games'][i] = np.quantile(x, TAU) if len(x) >= 6 else emp[i]
        out['own_misses'][i] = np.maximum(r.c + np.quantile(x - x.mean(), TAU), 0) if len(x) >= 6 else emp[i]
    # expert range: best rank as the 90% point, worst rank as the 10% point
    for p in H.POS:
        w = (te.pos == p).to_numpy()
        tr = d[(d.season < s) & (d.pos == p)]
        c = H.rank_curve(tr.rk_fit, tr.pts)
        a = np.column_stack([c(te.worst_s[w].fillna(te.prank_s[w])), te.c[w], c(te.best_s[w].fillna(te.prank_s[w]))])
        out['experts'][w] = np.maximum(widen(np.sort(a, 1), np.array([.1, .5, .9])), 0)
    return te, out


def repeatability(d, rng):
    """Does a volatile player stay volatile? Correlation of log spread between odd and even games of a season and between
    seasons. 'shuffled' gives every miss to a random player of the same position: what pure luck produces."""
    def halves(x):
        x = x.sort_values(['gsis_id', 'k'])
        x['odd'] = x.groupby(['gsis_id', 'season']).cumcount() % 2
        t = x.groupby(['pos', 'gsis_id', 'season', 'odd']).z.agg(lambda v: np.log(np.sqrt(np.mean(np.square(v)) + .02))).unstack()
        n = x.groupby(['pos', 'gsis_id', 'season', 'odd']).size().unstack()
        t = t[(n.min(axis=1) >= 5)]
        return t.dropna()
    def years(x):
        t = x.groupby(['pos', 'gsis_id', 'season']).z.agg(['size', lambda v: np.log(np.sqrt(np.mean(np.square(v)) + .02))])
        t.columns = ['n', 'v']
        t = t[t.n >= 8].v.unstack('season')
        a = [t[[s, s + 1]].dropna().set_axis(['a', 'b'], axis=1) for s in range(2020, 2026) if s in t and s + 1 in t]
        return pd.concat(a)
    x = d[d.season >= 2020].copy()
    x['z'] = x.z - x.groupby(['gsis_id', 'season']).z.transform('mean')           # his level is not volatility
    out = {}
    for nm, f in (('odd_even_games_same_season', halves), ('year_to_year', years)):
        real = f(x)
        o = {'pairs': int(len(real)), 'r': float(real.corr().iloc[0, 1])}
        sh = []
        for _ in range(100):
            y = x.copy()
            y['z'] = y.groupby(['pos', 'season']).z.transform(lambda v: rng.permutation(v.to_numpy()))
            sh.append(f(y).corr().iloc[0, 1])
        o['r_if_pure_luck_95'] = [float(np.percentile(sh, 2.5)), float(np.percentile(sh, 97.5))]
        g = real.reset_index().groupby('pos')
        o['by_pos'] = {p: {'r': float(q.iloc[:, -2].corr(q.iloc[:, -1])), 'pairs': int(len(q))} for p, q in g}
        b = []
        ids = real.reset_index().gsis_id.to_numpy(); uid = np.unique(ids); by = {u: np.where(ids == u)[0] for u in uid}
        for _ in range(500):
            k = np.concatenate([by[u] for u in rng.choice(uid, len(uid))])
            b.append(np.corrcoef(real.iloc[k, 0], real.iloc[k, 1])[0, 1])
        o['r_95_resampling_players'] = [float(np.percentile(b, 2.5)), float(np.percentile(b, 97.5))]
        out[nm] = o
    # how different are players really? spread of the true volatility factor after removing sampling noise
    t = x.groupby(['pos', 'gsis_id']).z.agg(n='size', v=lambda v: np.mean(np.square(v)))
    t = t[t.n >= 25]
    noise = np.array([np.var([np.mean(np.square(rng.choice(x.z[x.pos == p].to_numpy(), int(n)))) for p, n in zip(t.index.get_level_values(0), t.n)]) for _ in range(200)])
    true = max(float(t.v.var() - noise.mean()), 0.0)
    out['between_players'] = {'players_with_25_games': int(len(t)), 'variance_seen': float(t.v.var()), 'variance_from_luck': float(noise.mean()), 'share_real': true / float(t.v.var()),
                              'typical_real_difference_in_spread': float(np.sqrt(true) / (2 * t.v.mean()))}
    return out


def main():
    t0 = time.time()
    d, own = load(), own_history()
    names, S, Q, k0 = None, [], [], {}
    for s in H.TEST:
        te, o = predict(d, s, own)
        k0[s] = o.pop('_k0')
        y = te.pts.to_numpy()
        t = te[['season', 'week', 'pos', 'gsis_id', 'pts', 'c']].copy()
        t['start'] = (te.prank_s <= te.pos.map(H.STARTABLE)).to_numpy()
        for m, q in o.items():
            t[f'crps_{m}'] = crps(q, y)
            for a in SHOW:
                j = int(round(a * 100)) - 1
                t[f'hit_{m}_{a}'] = (y <= q[:, j]).astype(float)
            t[f'wid_{m}'] = q[:, 89] - q[:, 9]
        S.append(t)
        names = list(o)
        print(s, len(te), round(time.time() - t0), flush=True)
    t = pd.concat(S, ignore_index=True)
    R = {'n_player_weeks': int(len(t)), 'methods': {}}
    for m in names:
        g = t.assign(x=t[f'crps_{m}'] - t.crps_empirical)
        R['methods'][m] = {'crps': H.season_ci(t.groupby('season')[f'crps_{m}'].mean()), 'crps_vs_empirical': H.season_ci(g.groupby('season').x.mean()),
                           'at_or_below': {str(a): H.season_ci(t.groupby('season')[f'hit_{m}_{a}'].mean()) for a in SHOW},
                           'inside_10_90': float((t[f'hit_{m}_0.9'] - t[f'hit_{m}_0.1']).mean()), 'inside_25_75': float((t[f'hit_{m}_0.75'] - t[f'hit_{m}_0.25']).mean()),
                           'width_10_90': float(t[f'wid_{m}'].mean()),
                           'crps_by_pos': {p: float(q[f'crps_{m}'].mean()) for p, q in t.groupby('pos')}}
    R['chosen'] = {}
    for p, q in t.groupby('pos'):
        R['chosen'][p] = {'method': 'empirical', 'crps': float(q.crps_empirical.mean()), 'crps_normal_line': float(q.crps_normal_line.mean()), 'crps_gamma': float(q.crps_gamma.mean()),
                          'at_or_below': {str(a): float(q[f'hit_empirical_{a}'].mean()) for a in SHOW}, 'inside_10_90': float((q['hit_empirical_0.9'] - q['hit_empirical_0.1']).mean()), 'n': int(len(q)), 'seasons': '2021-2026, each from earlier seasons'}
    st = t[t.start]
    R['startable_only'] = {m: {'at_or_below': {str(a): float(st[f'hit_{m}_{a}'].mean()) for a in SHOW}, 'inside_10_90': float((st[f'hit_{m}_0.9'] - st[f'hit_{m}_0.1']).mean())} for m in ('empirical', 'normal_line', 'gamma', 'own_games', 'experts')}
    R['own_volatility_pseudo_games'] = {s: v for s, v in k0.items()}
    R['volatility_repeats'] = repeatability(d, np.random.default_rng(4))
    v, g = R['volatility_repeats'], R['methods']['empirical_own_vol']['crps_vs_empirical']
    R['player_volatility_verdict'] = {'answer': 'Do not use it. Within a season a volatile player stays slightly more volatile than luck explains, but it does not carry over to the next season and using it does not improve the range at all.', 'crps_change_from_using_it': {k: g[k] for k in ('mean', 'lo', 'hi', 'positive_seasons')}, 'odd_even_r': v['odd_even_games_same_season']['r'], 'odd_even_luck_95': v['odd_even_games_same_season']['r_if_pure_luck_95'],
                                      'year_to_year_r': v['year_to_year']['r'], 'typical_real_difference_in_spread': v['between_players']['typical_real_difference_in_spread']}
    t.to_parquet(f'{H.WORK}/e2.parquet')
    return R, t, t0


def show(R):
    for m, v in sorted(R['methods'].items(), key=lambda x: x[1]['crps']['mean']):
        c = v['crps_vs_empirical']
        print(f"{m:18s} CRPS {v['crps']['mean']:.3f} diff {c['mean']:+.4f} [{c['lo']:+.4f},{c['hi']:+.4f}] {c['positive_seasons']}/6 | below 10/25/50/75/90: " + ' '.join(f"{100 * v['at_or_below'][str(a)]['mean']:.0f}" for a in SHOW) + f" | inside 80% {100 * v['inside_10_90']:.0f} 50% {100 * v['inside_25_75']:.0f} width {v['width_10_90']:.1f}")
    print({p: (round(v['crps'], 3), round(v['crps_normal_line'], 3), round(v['crps_gamma'], 3), {k: round(100 * x) for k, x in v['at_or_below'].items()}) for p, v in R['chosen'].items()})
    print('volatility', R['volatility_repeats']); print(R['own_volatility_pseudo_games']); print(R['player_volatility_verdict'])


if __name__ == '__main__':
    R, t, t0 = main()
    show(R)
    H.save('e2_distributions', R, {'label': 'REAL', 'test_seasons': '2021-2026 week 15, each fitted on earlier seasons (from 2020)', 'population': f'consensus rank up to {H.RANK_FIT}, played, game from the main slate on',
                                   'scoring': 'half-PPR', 'crps': 'points, lower is better; 95% t interval over 6 seasons'})
    print(round(time.time() - t0), 's')
