"""S5: preseason projections for one season: consensus rank, our own model, and a blend. Regression candidates. (REAL, walk forward 2020 to 2025)

Usage: python3 -W ignore s5_preseason.py     -> results/s5_preseason.json, results/s5_regression.json, $FFCC_SEASON_TMP/s5_oos.parquet   (about 1 minute)

Own model: trained on every season change from 2006/07 on (usage, expected points, luck, age, draft pick, team change, vacated work). It never sees a ranking.
Consensus: last positional page before week 1, turned into points per game by a curve in log(rank + 3) fitted on earlier seasons only.
Blend:     consensus + w x (own - consensus), one w for all positions, fitted on the out-of-sample seasons before the test season.
Points per game and games played are separate targets. Consensus pages rank for full PPR, so everything is run for half-PPR and for PPR.
"""
import numpy as np, pandas as pd
import lightgbm as lgb
from common import *
from s3_breakouts import preseason, kickoffs

DRAFTABLE = {'QB': 24, 'RB': 60, 'WR': 72, 'TE': 24}
FIRST, TEST = 2007, range(2020, 2026)
FEATS = ['xps', 'ls', 'td', 'eff', 'gs', 'agec', 'old', 'yr1', 'yr2', 'lpick', 'lpick_y', 'moved', 'vac', 'vac_moved']
RIDGE = [1.0, .3, .1, .03, .01]
TREES = [dict(num_leaves=4, n_estimators=80), dict(num_leaves=6, n_estimators=150), dict(num_leaves=12, n_estimators=200)]


@functools.lru_cache(maxsize=1)
def log_long():
    """Player-games 2006 to 2026 with actual and expected points; touchdown luck and the rest of the gap separately."""
    path = f'{TMP}/s5_log.parquet'
    if os.path.exists(path):
        return pd.read_parquet(path)
    pw = f.player_weeks(2006, 2026, f.HALF).merge(f.games()[['game_id', 'gameday']], on='game_id', how='left')
    out = []
    for y in range(2006, 2027):
        e = pd.read_parquet(f'{f.DATA}/ffo/ep_weekly_{y}.parquet')
        z = lambda c: e[c].fillna(0).astype(float)
        x = (z('pass_yards_gained_exp') * .04 + z('pass_touchdown_exp') * 4 - z('pass_interception_exp') + z('rush_yards_gained_exp') * .1 + z('rush_touchdown_exp') * 6 + z('receptions_exp') * .5
             + z('rec_yards_gained_exp') * .1 + z('rec_touchdown_exp') * 6 + 2 * (z('pass_two_point_conv_exp') + z('rush_two_point_conv_exp') + z('rec_two_point_conv_exp')))
        td = 4 * (z('pass_touchdown') - z('pass_touchdown_exp')) + 6 * (z('rush_touchdown') - z('rush_touchdown_exp') + z('rec_touchdown') - z('rec_touchdown_exp'))
        out.append(pd.DataFrame({'game_id': e.game_id, 'gsis_id': e.player_id, 'x': x, 'xr': z('receptions_exp'), 'tdl': td}))
    e = pd.concat(out).drop_duplicates(['game_id', 'gsis_id'])
    d = pw.merge(e, on=['game_id', 'gsis_id'], how='left')
    d[['x', 'xr', 'tdl', 'carries', 'targets', 'receptions']] = d[['x', 'xr', 'tdl', 'carries', 'targets', 'receptions']].fillna(0)
    d['opp'] = d.carries + d.targets
    d = d[['gsis_id', 'name', 'position', 'season', 'week', 'gameday', 'team', 'pts', 'receptions', 'x', 'xr', 'tdl', 'targets', 'opp']].sort_values(['gsis_id', 'gameday']).reset_index(drop=True)
    d.to_parquet(path)
    return d


def rosters(y):
    r = pd.read_parquet(f'{f.DATA}/nflverse/roster_weekly_{y}.parquet', columns=['week', 'gsis_id', 'team', 'status', 'game_type'])
    r = r[(r.week == 1) & r.gsis_id.notna() & ~r.status.isin(['CUT', 'RET'])].drop_duplicates('gsis_id')
    return r.set_index('gsis_id').team.replace(TEAM)


def table(ppr=False):
    """One row per (season, player on a week-1 roster). Features use earlier seasons only, targets are that season's fantasy weeks."""
    g = log_long().copy()
    if ppr:
        g['pts'], g['x'] = g.pts + .5 * g.receptions, g.x + .5 * g.xr
    g['team'] = g.team.replace(TEAM)
    b, rows = bio(), []
    agg = lambda q: q.groupby('gsis_id').agg(gp=('pts', 'size'), ppg=('pts', 'mean'), xp=('x', 'mean'), td=('tdl', 'mean'), team=('team', 'last'), pos=('position', 'last'))
    S = {y: q for y, q in g.groupby('season')}
    A = {y: agg(q) for y, q in S.items()}
    for y in range(FIRST, 2027):
        now, a1, a2 = rosters(y), A[y - 1], A.get(y - 2, A[y - 1].iloc[:0])
        k = pd.Index(now.index).union(a1.index)
        d = pd.DataFrame(index=k)
        d['season'], d['team'], d['rookie'] = y, now.reindex(k), b.rookie.reindex(k)
        d['pos'] = a1.pos.reindex(k).fillna(a2.pos.reindex(k))
        rk = d.rookie == y
        d = d[d.pos.notna() | rk]
        g1, g2 = a1.gp.reindex(d.index).fillna(0), a2.gp.reindex(d.index).fillna(0)
        n = g1 + .5 * g2
        mix = lambda c: (g1 * a1[c].reindex(d.index).fillna(0) + .5 * g2 * a2[c].reindex(d.index).fillna(0)) / (n + 4)       # shrunk towards 0 with 4 games
        d['xps'], d['td'] = mix('xp'), mix('td')
        d['eff'] = mix('ppg') - d.xps - d.td
        p = S[y - 1]
        late = p[p.groupby('gsis_id').cumcount(ascending=False) < 6].groupby('gsis_id').x.agg(['sum', 'size'])
        d['ls'] = (late['sum'] / (late['size'] + 2)).reindex(d.index).fillna(0) - d.xps
        d['g1'], d['g2'], d['ppg1'], d['x1'], d['td1'] = g1, g2, a1.ppg.reindex(d.index), a1.xp.reindex(d.index), a1.td.reindex(d.index)
        d['gs'] = n / 24
        d['age'] = (pd.Timestamp(y, 9, 1) - b.birth.reindex(d.index)).dt.days / 365.25
        d['lpick'] = np.log(b.pick.reindex(d.index).fillna(262))
        old_team = a1.team.reindex(d.index)
        d['moved'] = (old_team.notna() & d.team.notna() & (old_team != d.team)) * 1.0
        q = p.assign(stay=p.gsis_id.map(now) == p.team, o=np.where(p.position.eq('RB'), p.opp, 0))
        v = lambda c: 1 - q[q.stay].groupby('team')[c].sum().reindex(q.team.unique()).fillna(0) / q.groupby('team')[c].sum()
        vt, vr = v('targets'), v('o')
        d['vac_t'], d['vac_r'] = d.team.map(vt), d.team.map(vr)
        w = S[y][S[y].week <= last_week(y)] if y in S else p.iloc[:0]
        o = w.groupby('gsis_id').agg(gp=('pts', 'size'), ppg=('pts', 'mean'), p=('position', 'last'))
        d['gp'], d['ppg'] = o.gp.reindex(d.index).fillna(0), o.ppg.reindex(d.index)
        d['pos'] = d.pos.fillna(o.p.reindex(d.index))
        rows.append(d.reset_index(names='key'))
    d = pd.concat(rows, ignore_index=True)
    d = d[d.pos.isin(SKILL)].copy()
    d['age'] = d.age.fillna(d.groupby('pos').age.transform('median'))
    a, c = d.pos.map(lambda p: AGE_CUTS[p][0]), d.pos.map(lambda p: AGE_CUTS[p][1])
    d['agec'], d['old'] = d.age - (a + c) / 2, (d.age - c).clip(lower=0)
    yr = d.season - d.rookie + 1
    d['yr'] = yr
    d['yr1'], d['yr2'], d['lpick_y'] = (yr <= 1) * 1.0, (yr == 2) * 1.0, d.lpick * (yr <= 3)
    d['vac'] = np.where(d.pos.eq('RB'), d.vac_r, d.vac_t)
    d['vac'] = d.vac.fillna(d.vac.median()).clip(0, 1)
    d['vac_moved'] = d.vac * d.moved
    d['weeks'] = d.season.map(last_week) - 1
    return d.reset_index(drop=True)


def fit_ridge(a, lam):
    X, w = a[FEATS].to_numpy(float), a.gp.to_numpy(float)
    mu = np.average(X, axis=0, weights=w)
    sd = np.sqrt(np.average((X - mu) ** 2, axis=0, weights=w))
    sd = np.where(sd > 1e-9, sd, 1)
    Z, m = (X - mu) / sd, np.average(a.ppg, weights=w)
    b = np.linalg.solve(Z.T @ (Z * w[:, None]) / w.sum() + lam * np.eye(Z.shape[1]), Z.T @ (w * (a.ppg.to_numpy() - m)) / w.sum())
    return lambda q: m + ((q[FEATS].to_numpy(float) - mu) / sd) @ b


def fit_tree(a, p):
    m = lgb.LGBMRegressor(learning_rate=.05, min_child_samples=40, subsample=.7, subsample_freq=1, colsample_bytree=.6, reg_lambda=20, n_jobs=1, num_threads=1, verbose=-1, seed=3, deterministic=True, force_row_wise=True, **p)
    m.fit(a[FEATS], a.ppg, sample_weight=a.gp)
    return lambda q: m.predict(q[FEATS])


def own_models(d, seasons=range(2019, 2027)):
    """Out-of-sample points per game for each season; strength of the penalty chosen by leaving out whole training seasons."""
    out = []
    for y in seasons:
        for p in SKILL:
            a, q = d[(d.season < y) & (d.pos == p) & (d.gp >= 1)], d[(d.season == y) & (d.pos == p)].copy()
            cv = [z for z in sorted(a.season.unique())[-6:]]
            for name, fit, grid in (('own', fit_ridge, RIDGE), ('own_tree', fit_tree, TREES)):
                loss = [sum(float((h.gp * (h.ppg - fit(a[a.season != z], g)(h)) ** 2).sum()) for z in cv for h in [a[a.season == z]]) for g in grid]
                q[name] = fit(a, grid[int(np.argmin(loss))])(q)
            out.append(q)
    return pd.concat(out, ignore_index=True)


def own_cached():
    """Out-of-sample own projections (half-PPR) of every rostered player, for the breakout study."""
    path = f'{TMP}/s5_own.parquet'
    if not os.path.exists(path):
        own_models(table())[['season', 'key', 'pos', 'own', 'own_tree']].to_parquet(path)
    return pd.read_parquet(path)


def consensus_frame(d, seasons=range(2019, 2027)):
    pre = pd.concat([preseason(y) for y in seasons], ignore_index=True)
    x = pre[pre.prank <= pre.pos.map(DRAFTABLE)].merge(d.drop(columns=['team', 'pos']), on=['season', 'key'], how='left')
    miss = x.own.isna()                                                              # not on a week-1 roster: no feature row, no games unless he came back later
    x['gp'], x['weeks'] = x.gp.fillna(0), x.weeks.fillna(x.season.map(last_week) - 1)
    return x, int(miss.sum())


def add_consensus(x):
    """Curve by position on earlier seasons only; the blend weight from earlier out-of-sample seasons only."""
    f_ = lambda r: np.column_stack([np.ones(len(r)), np.log(r + 3.0)])
    for c in ('c', 'blend', 'blend_tree', 'w'):
        x[c] = np.nan
    ok = (x.gp >= 1) & x.own.notna()
    x['shift'] = 0.0
    for y in sorted(x.season.unique())[1:]:
        for p in SKILL:
            a, q = x[(x.season < y) & (x.pos == p) & (x.gp >= 1)], (x.season == y) & (x.pos == p)
            b = np.linalg.lstsq(f_(a.prank) * np.sqrt(a.gp.to_numpy())[:, None], a.ppg * np.sqrt(a.gp), rcond=None)[0]
            x.loc[q, 'c'] = f_(x.prank[q]) @ b
            for s in a.season.unique():                                              # in-sample curve for the first season, needed for the first blend weight
                if x.loc[(x.season == s) & (x.pos == p), 'c'].isna().all():
                    x.loc[(x.season == s) & (x.pos == p), 'c'] = f_(x.prank[(x.season == s) & (x.pos == p)]) @ b
        for own, name in (('own', 'blend'), ('own_tree', 'blend_tree')):
            a = x[(x.season < y) & ok]
            diff = a[own] - a.c
            mean = diff.groupby(a.pos).mean()
            z, r = diff - a.pos.map(mean), a.ppg - a.c
            r = r - r.groupby(a.pos).transform('mean')
            w = float(np.clip((a.gp * z * r).sum() / (a.gp * z * z).sum(), 0, 1))
            q = x.season == y
            x.loc[q, name] = x.c[q] + w * (x[own][q] - x.c[q] - x.pos[q].map(mean)).fillna(0)
            if name == 'blend':
                x.loc[q, 'w'] = w
    x['rank_avg'] = -(x.prank + x.groupby(['season', 'pos']).own.rank(ascending=False, na_option='bottom')) / 2
    return x


def tie_break(q, col, target, size=6):
    """The draft decision: among six neighbours on the consensus list, take the one the method likes most. Points over the average of the six."""
    q = q.assign(tier=(q.prank - 1) // size, s=q[col], z=target(q))
    q = q[q.z.notna()]
    n = q.groupby(['season', 'pos', 'tier']).z.transform('size')
    q = q[n >= 3]
    q = q.assign(gain=q.z - q.groupby(['season', 'pos', 'tier']).z.transform('mean'))
    pick = q.sort_values(['s', 'prank'], ascending=[False, True]).drop_duplicates(['season', 'pos', 'tier'])
    return pick.groupby('season').gain.mean(), pick.set_index(['season', 'pos', 'tier']).gain


METHODS = {'consensus': 'c', 'own model (linear)': 'own', 'own model (boosted trees)': 'own_tree', 'blend with linear model': 'blend', 'blend with trees': 'blend_tree', 'average of the two ranks': 'rank_avg'}


def judge(x):
    x = x[x.season.isin(TEST)].copy()
    x['own'], x['own_tree'] = x.own.fillna(0), x.own_tree.fillna(0)
    ppg = lambda q: q.ppg.where(q.gp >= 4)
    tot = lambda q: (q.ppg.fillna(0) * q.gp)
    out = {}
    base = {}
    for n, c in METHODS.items():
        r = {}
        h = x[x.gp >= 4]
        rho = h.groupby(['season', 'pos'])[[c, 'ppg']].apply(lambda z: z[c].corr(z.ppg, method='spearman')).unstack()
        w = {'QB': .15, 'RB': .35, 'WR': .35, 'TE': .15}
        sc = (rho * pd.Series(w)).sum(axis=1)
        r['rank_corr_points_per_game'] = season_t(sc.to_numpy())
        r['rank_corr_by_position'] = {p: float(rho[p].mean()) for p in SKILL}
        if c != 'rank_avg':
            e = (h.gp * (h.ppg - h[c]) ** 2).groupby(h.season).sum() / h.gp.groupby(h.season).sum()
            r['rmse_points_per_game'] = season_t(np.sqrt(e).to_numpy())
        for k, t in (('pick_of_six_points_per_game', ppg), ('pick_of_six_season_points', tot)):
            r[k] = season_t(tie_break(x, c, t)[0].to_numpy())
        out[n] = r
        base[n] = {'rho': sc, 'rmse': np.sqrt(e) if c != 'rank_avg' else None, 'a': tie_break(x, c, ppg)[0], 'b': tie_break(x, c, tot)[0]}
    for n in METHODS:
        if n != 'consensus':
            for k, lab in (('rho', 'rank_corr'), ('rmse', 'rmse'), ('a', 'pick_of_six_points_per_game'), ('b', 'pick_of_six_season_points')):
                if base[n][k] is not None:
                    z = base[n][k] - base['consensus'][k]
                    out[n][lab + '_minus_consensus'] = {**season_t(z.to_numpy()), 'by_season': {int(a): float(b) for a, b in z.items()}}
    return out


def games_played(x):
    """Share of the fantasy weeks played: position average, consensus rank, and a model with injury history, age and rank."""
    x = x[x.own.notna()].copy()
    x['y'], x['lr'] = (x.gp / x.weeks).clip(upper=1), np.log(x.prank + 3)
    x['g1s'], x['g2s'] = (x.g1 / 16).clip(upper=1), (x.g2 / 16).clip(upper=1)
    x['miss'] = ((x.g1 < 10) & (x.yr > 1)) * 1.0
    cols = {'position average': [], 'position and rank': ['lr'], 'with games of the last two years, age': ['lr', 'g1s', 'g2s', 'miss', 'agec', 'old', 'yr1']}
    pr = {n: [] for n in cols}
    for y in TEST:
        a, q = x[x.season < y], x[x.season == y]
        for n, c in cols.items():
            D = lambda z: np.column_stack([z.pos.eq(p) for p in SKILL] + [z[k] for k in c]).astype(float)
            A = D(a)
            pen = np.diag([1e-6] * 4 + [3.0] * len(c))
            b = np.linalg.solve(A.T @ A + pen, A.T @ a.y)
            pr[n].append(pd.Series(D(q) @ b, index=q.index))
    out, z = {}, x[x.season.isin(TEST)]
    ref = None
    for n in cols:
        p = pd.concat(pr[n]).reindex(z.index)
        e = np.sqrt(((z.y - p) ** 2).groupby(z.season).mean())
        ref = e if ref is None else ref
        out[n] = {'rmse_share_of_weeks': season_t(e.to_numpy()), 'gain_over_position_average': season_t((ref - e).to_numpy()), 'correlation': float(np.corrcoef(p, z.y)[0, 1])}
    q = z.assign(b=pd.cut(z.g1, [-1, 0, 9, 13, 17], labels=['none', '1-9', '10-13', '14-17']))
    out['table_games_last_year_to_share_of_weeks'] = {str(k): {'n': len(v), 'share': float(v.y.mean())} for k, v in q[q.yr > 1].groupby('b')}
    return out


def regression(d, x):
    """Is last year's luck in the price? How much weight luck deserves, how much the consensus gives it, and what is left at the same rank."""
    h = d[(d.season.between(2007, 2025)) & (d.g1 >= 8) & (d.gp >= 8)].copy()
    h['eff1'], h['luck1'] = h.ppg1 - h.x1 - h.td1, h.ppg1 - h.x1
    nxt = h[['season', 'key', 'td1', 'eff1', 'x1']].assign(season=lambda q: q.season - 1)
    j = h.merge(nxt, on=['season', 'key'], suffixes=('', '_n'))
    out = {'_meta': {'evidence': 'REAL', 'touchdown luck': 'points from touchdowns minus expected points from touchdowns, per game', 'efficiency': 'the rest of the gap between actual and expected points (yards, catches, turnovers)',
                     'interval': '95%, seasons and players resampled; season t where marked'}, 'persistence': {}}
    tw = TwoWay(j.season, j.key)
    for c in ('x1', 'td1', 'eff1'):
        a, b = (j[k] - j.groupby('pos')[k].transform('mean') for k in (c, c + '_n'))
        out['persistence'][{'x1': 'expected points per game', 'td1': 'touchdown luck', 'eff1': 'efficiency'}[c]] = {'year_to_year_correlation': tw.est(tw.corr(a.to_numpy(), b.to_numpy())), 'n': len(j)}
    q = x[x.season.between(2019, 2025) & (x.g1 >= 8) & (x.gp >= 4)].copy()
    q['eff1'] = q.ppg1 - q.x1 - q.td1
    q['res'] = q.ppg - q.c
    cols = ['x1', 'td1', 'eff1']
    P = [q.pos.eq(p).to_numpy(float) for p in SKILL]
    X = np.column_stack([q[c] for c in cols] + P)
    rng = np.random.default_rng(4)
    se, ks = np.array(sorted(q.season.unique())), q.key.unique()
    si, ki = np.searchsorted(se, q.season), pd.Index(ks).get_indexer(q.key)
    def fit(w):
        s = np.sqrt(w)[:, None]
        A = X * s
        G = np.linalg.pinv(A.T @ A) @ A.T
        return np.r_[(G @ (q.ppg.to_numpy() * s[:, 0]))[:3], (G @ (q.c.to_numpy() * s[:, 0]))[:3]]
    g = q.gp.to_numpy(float)
    B = np.array([fit(g)] + [fit(g * rng.multinomial(len(se), np.full(len(se), 1 / len(se)))[si] * rng.multinomial(len(ks), np.full(len(ks), 1 / len(ks)))[ki] + 1e-9) for _ in range(1000)])
    lab = {'x1': 'expected points per game', 'td1': 'touchdown luck', 'eff1': 'efficiency'}
    out['weights'] = {'reading': 'points per game next season for one more point per game last season, players on the draftable consensus list with 8+ games last year', 'n': len(q)}
    for i, c in enumerate(cols):
        out['weights'][lab[c]] = {'deserved': TwoWay.est(B[:, i]), 'given_by_consensus': TwoWay.est(B[:, i + 3]), 'consensus_minus_deserved': TwoWay.est(B[:, i + 3] - B[:, i])}
    out['same_rank_test'] = {'reading': 'points per game against the consensus curve: the 20% luckiest minus the 20% unluckiest of last year, inside season and position; one number per season'}
    q = q[q.season.isin(TEST)]
    for c in ('td1', 'eff1', 'luck'):
        v = q.td1 + q.eff1 if c == 'luck' else q[c]
        L = np.log(q.prank + 3)
        r = v - v.groupby([q.season, q.pos]).transform('mean') - 0 * L
        pct = r.groupby([q.season, q.pos]).rank(pct=True)
        a = q[pct > .8].groupby('season').apply(lambda z: np.average(z.res, weights=z.gp)) - q[pct <= .2].groupby('season').apply(lambda z: np.average(z.res, weights=z.gp))
        out['same_rank_test'][{'td1': 'touchdown luck', 'eff1': 'efficiency', 'luck': 'both together'}[c]] = {**season_t(a.to_numpy()), 'by_season': {int(k): float(z) for k, z in a.items()}}
    return out


def main():
    res = {'_meta': {'evidence': 'REAL, walk forward: seasons 2020 to 2025 (6), each predicted from earlier seasons only', 'population': f'players inside the draftable part of the last preseason consensus page {DRAFTABLE}',
                     'interval': 't interval, one number per season', 'pick_of_six': 'among six neighbours on the positional consensus list the method takes its favourite; points above the average of the six',
                     'weights': 'rank correlation: QB .15, RB .35, WR .35, TE .15'}}
    for ppr in (False, True):
        d = own_models(table(ppr))
        x, miss = consensus_frame(d)
        x = add_consensus(x)
        k = 'ppr' if ppr else 'half_ppr'
        res[k] = {'n': int(x.season.isin(TEST).sum()), 'without_history_row': miss, 'blend_weight_of_own_model': {int(y): float(w) for y, w in x[x.season >= 2020].groupby('season').w.first().items()}, 'methods': judge(x)}
        print('==', k, res[k]['n'], 'weights', {a: round(b, 2) for a, b in res[k]['blend_weight_of_own_model'].items()})
        for n, r in res[k]['methods'].items():
            q = lambda z: f'{z["est"]:+.3f} [{z["ci95"][0]:+.3f},{z["ci95"][1]:+.3f}] {z["positive"]}/{z["seasons"]}'
            print(f'  {n:28s} rho {r["rank_corr_points_per_game"]["est"]:.3f} rmse {r.get("rmse_points_per_game", {}).get("est", np.nan):.2f} six ppg {r["pick_of_six_points_per_game"]["est"]:+.2f} pts {r["pick_of_six_season_points"]["est"]:+.1f}'
                  + ('' if n == 'consensus' else f' | minus consensus: rho {q(r["rank_corr_minus_consensus"])} six ppg {q(r["pick_of_six_points_per_game_minus_consensus"])} pts {q(r["pick_of_six_season_points_minus_consensus"])}'))
        if not ppr:
            x.to_parquet(f'{TMP}/s5_oos.parquet')
            res['games_played'] = games_played(x)
            for n, r in res['games_played'].items():
                print('  games', n, {a: (round(b['est'], 4) if isinstance(b, dict) and 'est' in b else b) for a, b in r.items()} if 'table' not in n else r)
            reg = regression(d, x)
            save('s5_regression.json', reg)
            print({k: np.round(v['year_to_year_correlation'], 2).tolist() for k, v in reg['persistence'].items()})
            for a, b in reg['weights'].items():
                if isinstance(b, dict):
                    print('  ', a, {m: np.round(v, 2).tolist() for m, v in b.items()})
            for a, b in reg['same_rank_test'].items():
                if isinstance(b, dict):
                    print('   same rank', a, round(b['est'], 2), np.round(b['ci95'], 2).tolist(), f'{b["positive"]}/{b["seasons"]}')
    save('s5_preseason.json', res)


if __name__ == '__main__':
    main()
