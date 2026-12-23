"""E6 (REAL): after week 4, 6, 8 or 10, what best predicts points per game for the rest of the season (to week 17)?

Contenders   preseason expectation; points so far; expected points (usage) so far; the best mix of the three with a weight that
             grows with games played; rest-of-season expert rank of that week turned into points; experts plus the mix.
Everything is fitted per position on earlier seasons and tested on 2021-2026. Outcome counts players with 3 or more later games.
Before 2020 the preseason expectation is our own (no archived consensus); those seasons only help to fit.
"""
import time
import numpy as np
import pandas as pd
import build_panel as b
import harness as H

WEEKS = (4, 6, 8, 10)
LEVEL = {'QB': 14, 'RB': 8, 'WR': 8, 'TE': 6}       # worth rostering: preseason, points or usage at least this
KS = (.5, 1, 2, 3, 4, 5, 6, 8, 10, 13, 17, 25)
WS = (0, .25, .5, .75, 1)


def state(h, prior, ros, W, first=2014):
    """One row per player-season: what is known after week W and what happened in weeks W+1 to 17."""
    a = h[(h.week <= W) & (h.season >= first)].groupby(['gsis_id', 'season']).agg(n=('pts', 'size'), pts=('pts', 'mean'), xfp=('xfp', 'mean'), last_week=('week', 'max')).reset_index()
    y = h[(h.week > W) & (h.week <= 17) & (h.season >= first)].groupby(['gsis_id', 'season']).agg(gy=('pts', 'size'), y=('pts', 'mean'), yx=('xfp', 'mean')).reset_index()
    r = ros[ros.week == W + 1][['season', 'gsis_id', 'ros_rank', 'scrape_date']].sort_values('ros_rank').drop_duplicates(['season', 'gsis_id'])
    d = prior.merge(a, how='left', on=['gsis_id', 'season']).merge(y, on=['gsis_id', 'season']).merge(r, how='left', on=['gsis_id', 'season'])
    d['W'], d['n'] = W, d.n.fillna(0)
    d['pts'], d['xfp'] = d.pts.fillna(d.prior), d.xfp.fillna(d.prior)
    lv = d.pos.map(LEVEL)
    return d[(d.gy >= 3) & (d.n >= 1) & (d[['prior', 'pts', 'xfp']].max(axis=1) >= lv)].reset_index(drop=True)


def table():
    raw = pd.read_pickle(f'{H.WORK}/raw.pkl')
    h = b.game_history(raw)
    p = H.load()[['gsis_id', 'season', 'pos', 'prior', 'prior_is_cons']]
    p = p[p.season >= 2014].drop_duplicates(['gsis_id', 'season'])
    return pd.concat([state(h, p, raw['ros'], W) for W in WEEKS], ignore_index=True), h, raw


def mix(d, k, w):
    return (k * d.prior + d.n * ((1 - w) * d.pts + w * d.xfp)) / (k + d.n)


def line(x, y, g):
    A = np.c_[np.ones(len(x)), x] * np.sqrt(g)[:, None]
    return np.linalg.lstsq(A, y * np.sqrt(g), rcond=None)[0]


def best_mix(t, ks=KS, ws=WS, calibrate=True):
    """Weight of the preseason view in games (k) and share of usage in the evidence (w) with the smallest error."""
    out = []
    y, g = t.y.to_numpy(), t.gy.to_numpy(float)
    for k in ks:
        for w in ws:
            m = mix(t, k, w).to_numpy()
            c = line(m, y, g) if calibrate else (0.0, 1.0)
            out.append((np.average((y - c[0] - c[1] * m) ** 2, weights=g), k, w, float(c[0]), float(c[1])))
    return min(out)


def predict(d):
    M = ['preseason', 'points so far', 'usage so far', 'mix without usage', 'mix', 'experts', 'experts + mix']
    for m in M:
        d[m] = np.nan
    for s in H.TEST:
        for p in H.POS:
            tr, te = d[(d.season < s) & (d.pos == p)], d.index[(d.season == s) & (d.pos == p)]
            q = d.loc[te]
            for m, c in (('preseason', 'prior'), ('points so far', 'pts'), ('usage so far', 'xfp')):
                a = line(tr[c].to_numpy(), tr.y.to_numpy(), tr.gy.to_numpy(float)); d.loc[te, m] = a[0] + a[1] * q[c]
            for m, ws in (('mix without usage', (0,)), ('mix', WS)):
                _, k, w, a, c = best_mix(tr, ws=ws); d.loc[te, m] = a + c * mix(q, k, w)
            z = tr[tr.ros_rank.notna() & (tr.ros_rank <= {'QB': 40, 'RB': 80, 'WR': 100, 'TE': 40}[p])]
            f = H.rank_curve(z.ros_rank, z.y, z.gy)
            i = te[q.ros_rank.notna().to_numpy()]
            d.loc[i, 'experts'] = f(d.ros_rank[i])
            # share the mix deserves next to the experts: earlier seasons, mix fitted on seasons before each of them
            v = d[(d.season < s) & (d.season >= 2021) & (d.pos == p) & d.experts.notna()]
            if len(v) < 60:
                wgt = 0.0
            else:
                x, e = (v['mix'] - v.experts).to_numpy(), (v.y - v.experts).to_numpy()
                wgt = float(np.clip((v.gy * x * e).sum() / ((v.gy * x * x).sum() + 200), 0, 1))
            d.loc[i, 'experts + mix'] = d.experts[i] + wgt * (d['mix'][i] - d.experts[i])
    return M


def main():
    t0 = time.time()
    d, _, _ = table()
    M = predict(d)
    t = d[(d.season >= 2021) & d.experts.notna()].copy()
    rm = lambda q, m: float(np.sqrt(np.average((q.y - q[m]) ** 2, weights=q.gy)))
    R = {'n_player_seasons': {W: int((t.W == W).sum()) for W in WEEKS}, 'rmse': {}, 'rmse_change_vs_experts': {}, 'rank_correlation': {}}
    for W in (*WEEKS, 'all'):
        q = t if W == 'all' else t[t.W == W]
        by = {s: x for s, x in q.groupby('season')}
        R['rmse'][W] = {m: float(np.mean([rm(x, m) for x in by.values()])) for m in M}
        R['rmse_change_vs_experts'][W] = {m: H.season_ci([rm(x, m) - rm(x, 'experts') for x in by.values()]) for m in M if m != 'experts'}
        R['rank_correlation'][W] = {m: float(np.mean([np.mean([z.y.corr(z[m], method='spearman') for _, z in x.groupby(['pos', 'W']) if len(z) > 8]) for x in by.values()])) for m in M}
    # the decision: two players of one position whom experts rank close together; who scores more per game from here?
    t['week'] = t.W
    t['played'], t['neg'] = True, -t.ros_rank
    t = t.reset_index(drop=True)
    g = H.close_groups(t, 'ros_rank')
    R['close_pairs_gain_vs_experts'] = {}
    for m in M:
        if m == 'experts':
            continue
        x = H.decide(t, g, m, 'neg', y='y')
        R['close_pairs_gain_vs_experts'][m] = {k: v for k, v in H.cluster_ci(x, 'gain').items() if k != 'by_season'}
    # ---- the simple rule for the owner: trust = games / (games + k), preseason consensus as the prior (2020-2026)
    z = d[(d.season >= 2020)]
    rule = {}
    for p in H.POS:
        q = z[z.pos == p]
        e, k, w, a, c = best_mix(q)
        near = [kk for kk in KS for r in [best_mix(q, ks=(kk,), ws=(w,))] if r[0] <= e * 1.005]
        each = [best_mix(x, ws=(w,))[1] for _, x in q.groupby('season')]
        rule[p] = {'k': k, 'usage_share': w, 'k_within_half_percent_of_best': [min(near), max(near)], 'k_season_by_season': each, 'line': [a, c], 'n': int(len(q))}
    one = min(((np.mean([best_mix(z[z.pos == p], ks=(k,), ws=(.5,))[0] / best_mix(z[z.pos == p])[0] for p in H.POS]), k) for k in KS))
    R['rule'] = {'by_position': rule, 'one_number_for_all': {'k': one[1], 'error_versus_position_specific': float(np.sqrt(one[0]) - 1)},
                 'trust_in_season_so_far': {p: {f'{n} games': float(n / (n + rule[p]['k'])) for n in (2, 4, 6, 8, 10)} for p in H.POS}}
    # how the one-number rule does out of sample, no fitting at all
    t['rule'] = [(one[1] * r.prior + r.n * (r.pts + r.xfp) / 2) / (one[1] + r.n) for r in t.itertuples()]
    R['rule_rmse_out_of_sample'] = {'rule': float(np.mean([rm(x, 'rule') for _, x in t.groupby('season')])), 'fitted mix': R['rmse']['all']['mix'], 'experts': R['rmse']['all']['experts']}
    R['params'] = {'rule': 'rest-of-season points per game = (k * preseason + games * half points, half expected points) / (k + games)', 'k': {**{p: rule[p]['k'] for p in H.POS}, 'all': one[1]}, 'usageShare': {**{p: rule[p]['usage_share'] for p in H.POS}, 'all': .5}, 'label': 'REAL, 2020-2026'}
    H.save('e6_rest_of_season', R, {'label': 'REAL', 'test_seasons': '2021-2026 (2026 to week 15)', 'outcome': 'half-PPR points per game, weeks W+1 to 17, 3 or more games, weighted by games', 'experts': 'rest-of-season positional consensus archived Thursday of week W+1', 'intervals': '95% t interval over 6 seasons'})
    f3 = lambda c: f"{c['mean']:+.3f} [{c['lo']:+.3f},{c['hi']:+.3f}] {c['positive_seasons']}/6"
    print('n', R['n_player_seasons'])
    for m in M:
        print(f"{m:18s}", ' '.join(f"{R['rmse'][W][m]:.2f}" for W in R['rmse']), '| rho', ' '.join(f"{R['rank_correlation'][W][m]:.2f}" for W in R['rmse']), '|', f3(R['rmse_change_vs_experts']['all'][m]) if m != 'experts' else '', '| pairs', f3(R['close_pairs_gain_vs_experts'][m]) if m != 'experts' else '')
    print({p: {k: v for k, v in r.items() if k != 'line'} for p, r in rule.items()}); print(R['rule']['one_number_for_all'], R['rule']['trust_in_season_so_far'], R['rule_rmse_out_of_sample'], round(time.time() - t0))


if __name__ == '__main__':
    main()
