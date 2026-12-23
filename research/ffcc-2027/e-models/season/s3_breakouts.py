"""S3: breakouts and collapses. Who outside the top 24 (QB, TE: 12) gets in, who inside drops out, and is it in the price? (REAL)

Usage: python3 -W ignore s3_breakouts.py            -> results/s3_breakouts.json   (about 1 minute, after s1_panel.py)

Definitions, fixed before the run
  breakout  ranked outside the top 24 at RB or WR (12 at QB, TE) on the last preseason page, finishes inside it
  collapse  ranked inside it, finishes outside the top 36 (18 at QB, TE)
  finish    total half-PPR points in fantasy weeks (1 to 16 before 2021, 1 to 17 since) against everybody at the position
Preseason view = last FantasyPros positional page before week 1 (2019 from the archive folder, training only). Walk forward 2020 to 2025.
"""
import sys
import numpy as np, pandas as pd
import lightgbm as lgb
from scipy.optimize import minimize
from common import *

CUT = {'RB': 24, 'WR': 24, 'QB': 12, 'TE': 12}
OUT = {'RB': 36, 'WR': 36, 'QB': 18, 'TE': 18}
POOL = {'RB': 80, 'WR': 100, 'QB': 40, 'TE': 40}       # candidates are ranked, but outside the cut and inside this limit
FEATURES = {
    'second_year': 'second NFL season', 'third_year': 'third NFL season', 'rookie': 'rookie', 'young': 'age 24 or less at kickoff',
    'capital': 'draft capital (-log pick)', 'early_pick_y1to3': 'top-64 pick in seasons 1 to 3', 'vacated': 'share of last year\'s team targets (RB: backfield touches) that left',
    'late_usage': 'expected points per game in the last 6 games of last season', 'late_surge': 'last 6 games minus earlier games, expected points',
    'xppg_prev': 'expected points per game last season', 'fpoe_prev': 'points above expected per game last season', 'missed': 'missed 5+ games last season',
    'changed_team': 'new team', 'expert_spread': 'expert disagreement (sd / rank)', 'expert_best_in': 'at least one expert ranks him inside the cut',
    'dynasty_gap': 'ranked higher in dynasty than in redraft', 'top_of_team': 'first at his position on his own team by consensus', 'done_before': 'finished inside the cut in either of the last two seasons',
}


def kickoffs():
    g = f.games()
    return g[(g.game_type == 'REG') & (g.week == 1)].groupby('season').gameday.min()


def preseason(season):
    """Positional consensus as seen before kickoff."""
    k = kickoffs()[season]
    if season == 2019:
        r = pd.read_parquet(f'{TMP}/archive2019.parquet')
        pg = {'QB': 'qb-cheatsheets', 'RB': 'ppr-rb-cheatsheets', 'WR': 'ppr-wr-cheatsheets', 'TE': 'ppr-te-cheatsheets'}
        r = r[(r.date < k) & r.page.isin(pg.values())]
        x = r[r.date == r.date.max()].copy()
        x['snap'] = x.date
        dy = pd.read_parquet(f'{TMP}/archive2019.parquet')
        dy = dy[(dy.page == 'dynasty-overall') & (dy.date < k)]
        dy = dy[dy.date == dy.date.max()].copy()
    else:
        e = f.ecr(['redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te', 'redraft-offense'], str((k - pd.Timedelta(days=20)).date()), str((k - pd.Timedelta(days=1)).date()))
        e = e[(e.ecr_type == 'rp') & e.pos.isin(SKILL)]
        x = e[e.scrape_date == e.scrape_date.max()].copy()
        x['snap'] = x.scrape_date
        dy = f.ecr(['dynasty-overall', 'dynasty-offense'], str((k - pd.Timedelta(days=20)).date()), str((k - pd.Timedelta(days=1)).date()))
        dy = dy[(dy.ecr_type == 'do') & dy.pos.isin(SKILL)]
        dy = dy[dy.scrape_date == dy.scrape_date.max()].copy()
    x['key'], dy['key'] = link(x), link(dy)
    x = x.sort_values('ecr').drop_duplicates('key')
    x['prank'] = x.groupby('pos').cumcount() + 1
    dy = dy.sort_values('ecr').drop_duplicates('key')
    dy['dyn'] = dy.groupby('pos').cumcount() + 1
    x['dyn'] = x.key.map(dy.set_index('key').dyn)
    x['team'] = x.team.replace(TEAM)
    x['season'], x['kick'] = season, k
    return x[['season', 'snap', 'kick', 'key', 'player', 'pos', 'team', 'prank', 'ecr', 'sd', 'best', 'worst', 'dyn']].reset_index(drop=True)


def outcomes(season):
    g = game_log()
    y = g[(g.season == season) & (g.week <= last_week(season))]
    y = y.groupby(['gsis_id', 'position']).agg(pts=('pts', 'sum'), gp=('pts', 'size')).reset_index()
    y['fin'] = y.groupby('position').pts.rank(ascending=False, method='first')
    q = y[y.gp >= 8].copy()
    q['ppg'] = q.pts / q.gp
    y['fin_ppg'] = q.groupby('position').ppg.rank(ascending=False, method='first').reindex(y.index)
    return y.set_index('gsis_id')


def features(season):
    """Everything known before kickoff of `season`: consensus plus games of earlier seasons."""
    x = preseason(season)
    b = bio()
    g = game_log()
    p = g[(g.season == season - 1) & (g.gameday < x.kick.iloc[0])].sort_values(['gsis_id', 'gameday'])
    a = p.groupby('gsis_id').agg(gp=('pts', 'size'), ppg=('pts', 'mean'), xppg=('xpts', 'mean'))
    r = p.groupby('gsis_id').cumcount(ascending=False)
    a['late'] = p[r < 6].groupby('gsis_id').xpts.mean()
    e = p[r >= 6].groupby('gsis_id').xpts.agg(['mean', 'size'])
    a['surge'] = (a.late - e['mean'].where(e['size'] >= 3).reindex(a.index))
    x = x.join(a, on='key')
    x['rookie_season'] = x.key.map(b.rookie)
    x['yr'] = season - x.rookie_season + 1
    x['age'] = (x.kick - x.key.map(b.birth)).dt.days / 365.25
    x['age'] = x.age.fillna(x.groupby('pos').age.transform('median'))
    pick = x.key.map(b.pick).fillna(262)
    # vacated opportunity: last year's team opportunities of players the consensus now lists elsewhere or nowhere
    now = x.set_index('key').team
    q = p.copy()
    q['o'] = np.where(q.position.eq('RB'), q.opp, 0.0)
    q['stay'] = q.gsis_id.map(now) == q.team
    vac_t = 1 - q[q.stay].groupby('team').targets.sum() / q.groupby('team').targets.sum()
    vac_r = 1 - q[q.stay].groupby('team').o.sum() / q.groupby('team').o.sum()
    last_team = p.groupby('gsis_id').team.last()
    fin = {}
    for s in (season - 1, season - 2):
        if s >= 2012:
            fin[s] = outcomes(s).fin
    out = pd.DataFrame({'season': season, 'key': x.key, 'pos': x.pos, 'team': x.team, 'prank': x.prank, 'snap': x.snap, 'kick': x.kick})
    out['second_year'], out['third_year'], out['rookie'] = (x.yr == 2) * 1.0, (x.yr == 3) * 1.0, (x.yr == 1) * 1.0
    out['young'] = (x.age < 25) * 1.0
    out['capital'] = -np.log(pick)
    out['early_pick_y1to3'] = ((pick <= 64) & x.yr.between(1, 3)) * 1.0
    out['vacated'] = np.where(x.pos.eq('RB'), x.team.map(vac_r), x.team.map(vac_t))
    out['late_usage'], out['late_surge'] = x.late.fillna(0), x.surge.fillna(0)
    out['xppg_prev'], out['fpoe_prev'] = x.xppg.fillna(0), (x.ppg - x.xppg).fillna(0)
    out['missed'] = ((x.gp.fillna(0) <= (11 if season - 1 < 2021 else 12)) & (x.yr > 1)) * 1.0
    lt = x.key.map(last_team)
    out['changed_team'] = (lt.notna() & (lt != x.team)) * 1.0
    out['expert_spread'] = (x.sd / x.ecr).fillna(0)
    out['best'] = x.best
    out['dynasty_gap'] = np.log(x.prank) - np.log(x.dyn.fillna(200))
    out['top_of_team'] = ((x.groupby(['team', 'pos']).prank.rank() == 1) & (x.team != 'FA')) * 1.0        # 'FA' is not a team
    out['fin1'], out['fin2'] = x.key.map(fin.get(season - 1, pd.Series(dtype=float))), x.key.map(fin.get(season - 2, pd.Series(dtype=float)))
    out['vacated'] = out.vacated.fillna(out.vacated.median())
    y = outcomes(season)
    out['fin'], out['fin_ppg'], out['pts'] = x.key.map(y.fin), x.key.map(y.fin_ppg), x.key.map(y.pts).fillna(0)
    return out


def candidates(d, kind):
    """Rows that can break out or collapse, with the outcome and the distance from the line."""
    out = []
    for p in SKILL:
        c = d[(d.pos == p) & (d.prank > CUT[p]) & (d.prank <= POOL[p])] if kind == 'breakout' else d[(d.pos == p) & (d.prank <= CUT[p])]
        c = c.assign(expert_best_in=(c.best <= CUT[p]) * 1.0, done_before=((c.fin1 <= CUT[p]) | (c.fin2 <= CUT[p])) * 1.0,
                     y=((c.fin <= CUT[p]) if kind == 'breakout' else ~(c.fin <= OUT[p])) * 1.0, lr=np.log(c.prank / CUT[p]))
        c['by_games'] = ((c.y == 1) & (c.gp < 10)) * 1.0                                  # for collapses: mostly missed games
        out.append(c)
    c = pd.concat(out, ignore_index=True)
    for p in SKILL[1:]:
        c['is_' + p] = c.pos.eq(p) * 1.0
        c['lr_' + p] = c.lr * c['is_' + p]
    return c


# ----------------------------------------------------------------- models
def logit_fit(X, y, l2):
    """Ridge logistic regression, intercept not penalised, X standardised outside."""
    Z = np.column_stack([np.ones(len(X)), X])
    pen = np.r_[0.0, np.full(X.shape[1], 1.0)] * np.r_[0.0, np.broadcast_to(l2, X.shape[1])]

    def nll(b):
        e = Z @ b
        p = 1 / (1 + np.exp(-e))
        return np.sum(np.logaddexp(0, e) - y * e) + .5 * np.sum(pen * b * b), Z.T @ (p - y) + pen * b
    return minimize(nll, np.r_[np.log((y.mean() + .01) / (1.01 - y.mean())), np.zeros(X.shape[1])], jac=True, method='L-BFGS-B').x


BASE = ['lr'] + ['is_' + p for p in SKILL[1:]] + ['lr_' + p for p in SKILL[1:]]


def logit_model(cols, l2):
    def fit(tr):
        mu, sd = tr[cols].mean(), tr[cols].std().replace(0, 1).fillna(1)
        b = logit_fit(((tr[cols] - mu) / sd).to_numpy(float), tr.y.to_numpy(float), np.asarray(l2, float))
        return lambda te: 1 / (1 + np.exp(-(b[0] + ((te[cols] - mu) / sd).to_numpy(float) @ b[1:])))
    return fit


def tuned_logit(extra, grid=(100.0, 30.0, 10.0, 3.0)):
    """Penalty on the extra features chosen by leaving out one training season at a time (the most cautious value with a single season)."""
    def fit(tr):
        make = lambda l: logit_model(BASE + extra, [1.0] * len(BASE) + [l] * len(extra))
        ss = sorted(tr.season.unique())
        if len(ss) < 2:
            return make(grid[0])(tr)
        def loss(l):
            v = 0.0
            for s in ss:
                te = tr[tr.season == s]
                p = np.clip(make(l)(tr[tr.season != s])(te), 1e-3, .999)
                v -= float((te.y * np.log(p) + (1 - te.y) * np.log(1 - p)).sum())
            return v
        return make(min(grid, key=loss))(tr)
    return fit


def gbm_model(cols):
    def fit(tr):
        m = lgb.LGBMClassifier(num_leaves=4, learning_rate=.03, n_estimators=80, min_child_samples=25, reg_lambda=10, subsample=.8,
                               subsample_freq=1, colsample_bytree=.6, n_jobs=1, num_threads=1, verbose=-1, seed=3).fit(tr[cols], tr.y)
        return lambda te: m.predict_proba(te[cols])[:, 1]
    return fit


NAMED = list(FEATURES)
MODELS = {
    'consensus rank only': logit_model(BASE, [1.0] * len(BASE)),
    'rank + our projection': tuned_logit(['own_gap']),
    'rank + named features': tuned_logit(NAMED),
    'rank + named features + our projection': tuned_logit(NAMED + ['own_gap']),
    'small gradient boosting, everything': gbm_model(BASE + NAMED + ['own_gap']),
}


def dynasty_outcome():
    """What the dynasty price of every player did after 1 September, against other players at the same price (s1_rules.excess)."""
    from s1_rules import load, excess
    out = []
    for kind in ('oneqb', 'dsf'):
        d = load(kind)
        for h in (6, 12):
            d[f'x{h}'] = excess(d, h) / d.p_0
        q = d[d.cal == 9]
        out.append(pd.DataFrame({'season': q.month.dt.year, 'key': q.key, f'{kind}_6': q.x6, f'{kind}_12': q.x12, f'{kind}_p': q.p_0}).set_index(['season', 'key']))
    return out[0].join(out[1], how='outer').reset_index()


def top10(q, p):
    """Ten best candidates of each season, all positions together."""
    return (pd.Series(p, index=q.index).groupby(q.season).rank(ascending=False, method='first') <= 10).to_numpy()


def evaluate(q, kind):
    y, out = q.y.to_numpy(), {}
    clip = lambda p: np.clip(p, 1e-4, 1 - 1e-4)
    ll = lambda p: -(y * np.log(clip(p)) + (1 - y) * np.log(1 - clip(p)))
    by = lambda v, m=None: pd.Series(v if m is None else np.where(m, v, np.nan), index=q.index).groupby(q.season).mean().to_numpy()
    b = q['consensus rank only'].to_numpy()
    t0 = top10(q, b)
    for n in MODELS:
        p = q[n].to_numpy()
        t = top10(q, p)
        r = {'log_loss': season_t(by(ll(p))), 'log_loss_gain_over_rank': season_t(by(ll(b)) - by(ll(p))), 'right_among_ten': season_t(10 * by(y, t)), 'right_among_ten_minus_rank': season_t(10 * (by(y, t) - by(y, t0))),
             'expected_right_among_ten': float(10 * p[t].mean()), 'overlap_with_rank_list': float(np.mean(t0[t])), 'mix': q.pos[t].value_counts().to_dict(), 'mean_rank_of_ten': float(q.prank[t].mean())}
        eta = np.log(clip(p) / (1 - clip(p)))
        r['calibration_slope'] = float(logit_fit(eta[:, None], y, np.array([0.0]))[1])
        r['reliability'] = [{'bin': str(i), 'n': len(z), 'predicted': float(z.p.mean()), 'observed': float(z.y.mean())}
                            for i, z in pd.DataFrame({'p': p, 'y': y, 'b': pd.cut(p, [0, .1, .2, .3, .4, .6, 1])}).groupby('b') if len(z)]
        r['redraft_surplus_points_of_ten'] = season_t(by(q.surplus.to_numpy(), t))
        for k in ('oneqb_6', 'oneqb_12', 'dsf_6', 'dsf_12'):                                  # price paid as weight, so that a cheap stash does not dominate
            w = q[k.split('_')[0] + '_p']
            z = pd.DataFrame({'s': q.season, 'e': q[k] * w, 'w': w.where(q[k].notna())})[t & q[k].notna().to_numpy()].groupby('s').sum()
            r['dynasty_excess_of_ten_' + k] = season_t((z.e / z.w).to_numpy())
        out[n] = r
    hit = q[q.y == 1]
    out['players it happened to'] = {}
    for k in ('oneqb_6', 'dsf_6', 'oneqb_12', 'dsf_12'):
        w = hit[k.split('_')[0] + '_p']
        z = pd.DataFrame({'s': hit.season, 'e': hit[k] * w, 'w': w.where(hit[k].notna())})[hit[k].notna()].groupby('s').sum()
        out['players it happened to']['dynasty_excess_' + k] = season_t((z.e / z.w).to_numpy())
    return out


def feature_tests(allc, n_perm=4000, seed=7):
    """Does a named feature say anything the consensus rank does not? Score test, feature shuffled inside season x rank band x position."""
    rng, rows = np.random.default_rng(seed), []
    for (kind, pos), c in allc.groupby(['kind', 'pos']):
        c = c.reset_index(drop=True)
        y = c.y.to_numpy()
        p = logit_model(['lr'], [1e-3])(c)(c)
        e = y - p
        strata = (c.season.astype(str) + '_' + ((c.prank - 1) // 12).astype(str)).to_numpy()
        order = np.argsort(strata, kind='stable')
        so = strata[order]
        start = np.r_[0, np.nonzero(so[1:] != so[:-1])[0] + 1, len(c)]
        cols = NAMED + ['own_gap']
        F = c[cols].to_numpy(float)
        sd = F.std(0)
        Z = (F - F.mean(0)) / np.where(sd > 1e-9, sd, 1)
        obs, null = Z.T @ e, np.zeros((n_perm, len(cols)))
        for i in range(n_perm):
            idx = order.copy()
            for a, b in zip(start[:-1], start[1:]):
                idx[a:b] = rng.permutation(order[a:b])
            sh = np.empty_like(idx)
            sh[order] = idx
            null[i] = Z[sh].T @ e
        ctr = null.mean(0)
        cnt = (np.abs(null - ctr) >= np.abs(obs - ctr) - 1e-12).sum(0)
        for j, n in enumerate(cols):
            if sd[j] < 1e-9:
                continue
            hi = F[:, j] > np.median(F[:, j]) if len(np.unique(F[:, j])) > 2 else F[:, j] > 0
            by = [np.sign((Z[:, j] * e)[c.season == s].sum()) for s in sorted(c.season.unique())]
            rows.append({'kind': kind, 'pos': pos, 'feature': n, 'p': (cnt[j] + 1) / (n_perm + 1), 'direction': int(np.sign(obs[j] - ctr[j])), 'n_with': int(hi.sum()), 'rate_with': float(y[hi].mean()),
                         'expected_from_rank_with': float(p[hi].mean()), 'rate_without': float(y[~hi].mean()), 'seasons_same_sign': int(max(by.count(1), by.count(-1)))})
    t = pd.DataFrame(rows)
    t['holm'], t['fdr10'] = holm(t.p), bh(t.p)
    return t


def base_rates(c):
    """What an app can show without any model: by distance from the line, age group and NFL season."""
    c = c.assign(expected=logit_model(BASE, [1.0] * len(BASE))(c)(c), stage=[age_group(p, a) for p, a in zip(c.pos, c.age)], year=pd.cut(c.yr, [0, 1, 2, 3, 6, 30], labels=['1', '2', '3', '4-6', '7+']))
    f_ = lambda g: {'n': len(g), 'rate': float(g.y.mean()), 'expected_from_rank': float(g.expected.mean()), 'mostly_missed_games': float(g.by_games.sum() / max(g.y.sum(), 1))}
    band = pd.cut(c.prank / c.pos.map(CUT), [0, .25, .5, 1, 1.25, 1.5, 2, 5], labels=['top quarter', 'second quarter', 'lower half', 'up to 25% outside', '25 to 50%', '50 to 100%', 'more than double'])
    return {'position': {k: f_(g) for k, g in c.groupby('pos')}, 'position_and_distance': {f'{p} {b}': f_(g) for (p, b), g in c.groupby(['pos', band], observed=True) if len(g)},
            'age_group': {k: f_(g) for k, g in c.groupby('stage')}, 'position_and_age_group': {f'{p} {k}': f_(g) for (p, k), g in c.groupby(['pos', 'stage'])}, 'nfl_season': {str(k): f_(g) for k, g in c.groupby('year', observed=True)}}


def main():
    from s5_preseason import own_cached
    path = f'{TMP}/s3_features.parquet'
    d = pd.concat([features(s) for s in range(2019, 2026)], ignore_index=True)
    b = bio()
    d['yr'], d['age'] = d.season - d.key.map(b.rookie) + 1, (d.kick - d.key.map(b.birth)).dt.days / 365.25
    d['yr'], d['age'] = d.yr.fillna(1), d.age.fillna(d.groupby('pos').age.transform('median'))
    d = d.merge(own_cached()[['season', 'key', 'own']], on=['season', 'key'], how='left')
    y = pd.concat([outcomes(s)[['gp']].assign(season=s).reset_index(names='key') for s in range(2019, 2026)])
    d = d.merge(y, on=['season', 'key'], how='left').fillna({'gp': 0})
    d['own_gap'], d['surplus'] = np.nan, np.nan
    F = lambda r: np.column_stack([np.ones(len(r)), np.log(r + 3.0)])
    for s in range(2019, 2026):                                                       # consensus curve from earlier seasons (2019: its own, training only)
        for p in SKILL:
            a = d[(d.pos == p) & (d.prank <= POOL[p]) & ((d.season < s) if s > 2019 else (d.season == 2019))]
            q = (d.pos == p) & (d.season == s)
            t = np.linalg.lstsq(F(a.prank), a.pts, rcond=None)[0]
            g = a[a.gp >= 4]
            c = np.linalg.lstsq(F(g.prank), g.pts / g.gp, rcond=None)[0]
            d.loc[q, 'surplus'] = d.pts[q] - np.maximum(F(d.prank[q]) @ t, 0)
            d.loc[q, 'own_gap'] = d.own[q] - F(d.prank[q]) @ c
    d['own_gap'] = (d.own_gap - d.groupby(['season', 'pos']).own_gap.transform('mean')).fillna(0)
    d = d.merge(dynasty_outcome(), on=['season', 'key'], how='left')
    d.to_parquet(path)
    out = {'_meta': {'evidence': 'REAL, walk forward: each season predicted from earlier seasons only (2019 is training only)', 'seasons': '2020 to 2025 (6 independent seasons)', 'interval': 't interval, one number per season',
                     'scoring': 'half-PPR season totals in fantasy weeks', 'definitions': {'breakout': CUT, 'collapse_outside': OUT, 'pool': POOL},
                     'redraft_surplus': 'season points minus the points usual for that consensus rank', 'dynasty_excess': 'change of dynasty value from September (6 months: to March, 12: to September) against other players at the same price'}}
    allc = []
    for kind in ('breakout', 'collapse'):
        c = candidates(d, kind)
        allc.append(c.assign(kind=kind))
        preds = []
        for s in range(2020, 2026):
            tr, te = c[c.season < s], c[c.season == s].copy()
            for n, fit in MODELS.items():
                te[n] = np.clip(fit(tr)(te), 1e-3, .999)
            preds.append(te)
        q = pd.concat(preds, ignore_index=True)
        q.to_parquet(f'{TMP}/s3_oos_{kind}.parquet')
        r = evaluate(q, kind)
        out[kind] = {'candidates': len(q), 'happened': int(q.y.sum()), 'per_season': float(q.y.sum() / 6), 'share': float(q.y.mean()), 'share_mostly_missed_games': float(q.by_games.sum() / q.y.sum()), 'models': r, 'base_rates_2019_2025': base_rates(c)}
        print('==', kind, len(q), int(q.y.sum()), 'share with fewer than 10 games', round(out[kind]['share_mostly_missed_games'], 2))
        g = lambda z, m=1: f'{m * z["est"]:+.2f} [{m * z["ci95"][0]:+.2f},{m * z["ci95"][1]:+.2f}]'
        for n in MODELS:
            z = r[n]
            print(f'  {n:40s} LL gain {1000 * z["log_loss_gain_over_rank"]["est"]:+.1f}e-3 {z["log_loss_gain_over_rank"]["positive"]}/6 | right of 10: {z["right_among_ten"]["est"]:.1f} (expected {z["expected_right_among_ten"]:.1f}) minus rank {g(z["right_among_ten_minus_rank"])} slope {z["calibration_slope"]:.2f}'
                  f' | surplus {z["redraft_surplus_points_of_ten"]["est"]:+.0f} [{z["redraft_surplus_points_of_ten"]["ci95"][0]:+.0f},{z["redraft_surplus_points_of_ten"]["ci95"][1]:+.0f}] | dyn 6m 1QB {g(z["dynasty_excess_of_ten_oneqb_6"])} SF {g(z["dynasty_excess_of_ten_dsf_6"])} 12m 1QB {g(z["dynasty_excess_of_ten_oneqb_12"])}')
        print('  happened to:', {k: g(v) for k, v in r['players it happened to'].items()})
        br = out[kind]['base_rates_2019_2025']
        for k in ('position', 'age_group', 'nfl_season'):
            print('  ', k, {a: (v['n'], round(v['rate'], 2), round(v['expected_from_rank'], 2)) for a, v in br[k].items()})
    t = feature_tests(pd.concat(allc, ignore_index=True))
    out['feature_tests'] = {'method': 'score test against the rank-only curve, feature shuffled within season and 12-rank band, 4000 draws, seasons 2019 to 2025', 'n_tests': len(t), 'nominal_p_below_05': int((t.p < .05).sum()),
                            'expected_by_chance': round(.05 * len(t), 1), 'survive_holm_5pct': [f'{a} {b} {c}' for a, b, c in t[t.holm][['kind', 'pos', 'feature']].to_numpy()], 'survive_fdr_10pct': [f'{a} {b} {c}' for a, b, c in t[t.fdr10][['kind', 'pos', 'feature']].to_numpy()],
                            'rows': t.sort_values('p').to_dict('records'), 'definitions': {**FEATURES, 'own_gap': 'our own projection minus the consensus curve (points per game)'}}
    print(t.sort_values('p').head(12)[['kind', 'pos', 'feature', 'p', 'direction', 'rate_with', 'expected_from_rank_with', 'rate_without', 'seasons_same_sign', 'fdr10']].to_string())
    print('tests', len(t), 'nominal', (t.p < .05).sum(), 'holm', t.holm.sum(), 'fdr', t.fdr10.sum())
    save('s3_breakouts.json', out)


if __name__ == '__main__':
    main()
