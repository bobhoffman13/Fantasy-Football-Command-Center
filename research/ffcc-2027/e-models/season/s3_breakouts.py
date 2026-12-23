"""S3: which players ranked outside the top 24/36 before the season finish inside it? (REAL, walk forward 2020 to 2025)

Usage: python3 -W ignore s3_breakouts.py            -> results/s3_breakouts.json
       python3 -W ignore s3_breakouts.py holdout    -> results/s3_holdout_2026.json (run once, after the design was fixed)

Preseason view = last FantasyPros positional page before week 1 kickoff (2019 from the archive folder, training only).
Outcome = total half-PPR points in fantasy weeks (1 to 16 before 2021, 1 to 17 since), ranked against everybody.
"""
import sys
import numpy as np, pandas as pd
import lightgbm as lgb
from scipy.optimize import minimize
from common import *

ENDPOINTS = [('RB', 24), ('WR', 24), ('RB', 36), ('WR', 36), ('QB', 12), ('TE', 12)]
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
    out['top_of_team'] = (x.groupby(['team', 'pos']).prank.rank() == 1) * 1.0
    out['fin1'], out['fin2'] = x.key.map(fin.get(season - 1, pd.Series(dtype=float))), x.key.map(fin.get(season - 2, pd.Series(dtype=float)))
    out['vacated'] = out.vacated.fillna(out.vacated.median())
    y = outcomes(season)
    out['fin'], out['fin_ppg'], out['pts'] = x.key.map(y.fin), x.key.map(y.fin_ppg), x.key.map(y.pts).fillna(0)
    return out


def candidates(d, pos, cut):
    c = d[(d.pos == pos) & (d.prank > cut) & (d.prank <= POOL[pos])].copy()
    c['expert_best_in'] = (c.best <= cut) * 1.0
    c['done_before'] = ((c.fin1 <= cut) | (c.fin2 <= cut)) * 1.0
    c['y'] = (c.fin <= cut) * 1.0
    c['y_ppg'] = (c.fin_ppg <= cut) * 1.0
    c['lr'] = np.log(c.prank / cut)
    return c


# ----------------------------------------------------------------- models
def logit_fit(X, y, l2):
    """Ridge logistic regression, intercept not penalised, X standardised outside."""
    Z = np.column_stack([np.ones(len(X)), X])
    pen = np.r_[0.0, np.broadcast_to(l2, X.shape[1])]

    def nll(b):
        e = Z @ b
        p = 1 / (1 + np.exp(-e))
        return np.sum(np.logaddexp(0, e) - y * e) + .5 * np.sum(pen * b * b), Z.T @ (p - y) + pen * b
    return minimize(nll, np.r_[np.log((y.mean() + .01) / (1.01 - y.mean())), np.zeros(X.shape[1])], jac=True, method='L-BFGS-B').x


def logit_model(cols, l2):
    def fit(tr):
        mu, sd = tr[cols].mean(), tr[cols].std().replace(0, 1).fillna(1)
        b = logit_fit(((tr[cols] - mu) / sd).to_numpy(float), tr.y.to_numpy(float), np.asarray(l2, float))
        return lambda te: 1 / (1 + np.exp(-(b[0] + ((te[cols] - mu) / sd).to_numpy(float) @ b[1:])))
    return fit


def gbm_model(cols):
    def fit(tr):
        m = lgb.LGBMClassifier(num_leaves=4, learning_rate=.03, n_estimators=80, min_child_samples=25, reg_lambda=10, subsample=.8,
                               subsample_freq=1, colsample_bytree=.6, n_jobs=1, num_threads=1, verbose=-1, seed=3).fit(tr[cols], tr.y)
        return lambda te: m.predict_proba(te[cols])[:, 1]
    return fit


NAMED = list(FEATURES)
MODELS = {
    'consensus rank only': logit_model(['lr'], [1e-3]),
    'rank + all named features': logit_model(['lr'] + NAMED, [1e-3] + [10.0] * len(NAMED)),
    'rank + expert opinion (spread, best, dynasty gap)': logit_model(['lr', 'expert_spread', 'expert_best_in', 'dynasty_gap'], [1e-3, 10, 10, 10]),
    'rank + classic breakout list': logit_model(['lr', 'second_year', 'third_year', 'vacated', 'capital', 'late_usage'], [1e-3] + [10.0] * 5),
    'small gradient boosting, all features': gbm_model(['lr'] + NAMED),
}


def evaluate(q, tw):
    y = q.y.to_numpy()
    clip = lambda p: np.clip(p, 1e-4, 1 - 1e-4)
    ll = lambda p: -(y * np.log(clip(p)) + (1 - y) * np.log(1 - clip(p)))
    base = q['consensus rank only'].to_numpy()
    g = [q.season, q.endpoint]
    topk = lambda p, k: (pd.Series(p, index=q.index).groupby(g).rank(ascending=False, method='first') <= k).to_numpy()
    out = {}
    for n in MODELS:
        p = q[n].to_numpy()
        r = {'log_loss': tw.mean(ll(p)), 'log_loss_minus_rank_only': tw.mean(ll(p) - ll(base)), 'brier': tw.mean((y - p) ** 2),
             'observed_minus_predicted': tw.mean(y - p)}
        for k in (5, 10):
            a, b = tw.mean(y, topk(p, k)), tw.mean(y, topk(base, k))
            with np.errstate(invalid='ignore', divide='ignore'):
                r.update({f'precision_at_{k}': a, f'precision_at_{k}_minus_rank_only': a - b, f'lift_at_{k}': a / b})
        out[n] = {k: tw.est(v) for k, v in r.items()}
        eta = np.log(clip(p) / (1 - clip(p)))
        out[n]['calibration_slope'] = float(logit_fit(eta[:, None], y, np.array([0.0]))[1])
        bins = pd.cut(p, [0, .05, .1, .2, .3, .45, 1])
        out[n]['reliability'] = [{'bin': str(i), 'n': len(z), 'predicted': float(z.p.mean()), 'observed': float(z.y.mean())}
                                 for i, z in pd.DataFrame({'p': p, 'y': y, 'b': bins}).groupby('b') if len(z)]
    return out


def feature_tests(allc, n_perm=4000, seed=7):
    """Does a named feature say anything the consensus rank does not? Score test, feature shuffled inside season x rank band."""
    rng = np.random.default_rng(seed)
    rows = []
    for ep, c in allc.groupby('endpoint'):
        c = c.reset_index(drop=True)
        y = c.y.to_numpy()
        p = logit_model(['lr'], [1e-3])(c)(c)
        e = y - p
        strata = (c.season.astype(str) + '_' + ((c.prank - 1) // 12).astype(str)).to_numpy()
        order = np.argsort(strata, kind='stable')
        s_sorted = strata[order]
        start = np.r_[0, np.nonzero(s_sorted[1:] != s_sorted[:-1])[0] + 1, len(c)]
        F = c[NAMED].to_numpy(float)
        sd = F.std(0)
        Z = (F - F.mean(0)) / np.where(sd > 1e-9, sd, 1)
        obs = Z.T @ e
        cnt = np.zeros(len(NAMED))
        null = np.zeros((n_perm, len(NAMED)))
        for i in range(n_perm):
            idx = order.copy()
            for a, b in zip(start[:-1], start[1:]):
                idx[a:b] = rng.permutation(order[a:b])
            sh = np.empty_like(idx)
            sh[order] = idx
            null[i] = Z[sh].T @ e
        ctr = null.mean(0)
        cnt = (np.abs(null - ctr) >= np.abs(obs - ctr) - 1e-12).sum(0)
        for j, n in enumerate(NAMED):
            hi = F[:, j] > np.median(F[:, j]) if len(np.unique(F[:, j])) > 2 else F[:, j] > 0
            by = [np.sign(((Z[:, j]) * e)[c.season == s].sum()) for s in sorted(c.season.unique())]
            rows.append({'endpoint': ep, 'feature': n, 'p': (cnt[j] + 1) / (n_perm + 1), 'direction': int(np.sign(obs[j] - ctr[j])), 'n_with': int(hi.sum()),
                         'rate_with': float(y[hi].mean()) if hi.any() else None, 'expected_from_rank_with': float(p[hi].mean()) if hi.any() else None,
                         'rate_without': float(y[~hi].mean()) if (~hi).any() else None, 'seasons_same_sign': int(max(by.count(1), by.count(-1)))})
    t = pd.DataFrame(rows)
    t['holm'], t['fdr10'] = holm(t.p), bh(t.p)
    return t


def table(seasons):
    return pd.concat([features(s) for s in seasons], ignore_index=True)


def main():
    d = table(range(2019, 2026))
    d.to_parquet(f'{TMP}/s3_features.parquet')
    allc = pd.concat([candidates(d, p, c).assign(endpoint=f'{p}{c}') for p, c in ENDPOINTS], ignore_index=True)
    # how much of the top N comes from outside, and from outside the list altogether
    src = {}
    for p, c in ENDPOINTS:
        r = []
        for s in range(2020, 2026):
            fin = outcomes(s)
            top = fin[(fin.position == p) & (fin.fin <= c)].index
            pr = d[(d.season == s) & (d.pos == p)].set_index('key').prank.reindex(top)
            r.append([(pr <= c).mean(), ((pr > c) & (pr <= POOL[p])).mean(), ((pr > POOL[p]) | pr.isna()).mean()])
        src[f'{p}{c}'] = dict(zip(['ranked_inside', 'candidates', 'deeper_or_unranked'], np.mean(r, 0)))
    def run(split):
        preds = []
        for ep, c in allc.groupby('endpoint'):
            for s in range(2020, 2026):
                tr, te = c[split(c.season, s)], c[c.season == s].copy()
                for n, fit in MODELS.items():
                    te[n] = np.clip(fit(tr)(te), 1e-3, .999)
                preds.append(te)
        return pd.concat(preds, ignore_index=True)
    q = run(lambda a, s: a < s)
    loso = run(lambda a, s: a != s)          # more training data than a real forecast would have: gives the features their best chance
    q.to_parquet(f'{TMP}/s3_oos.parquet')
    out = {'_meta': {'evidence': 'REAL, walk forward: each season predicted from earlier seasons only (2019 is training only)', 'seasons': '2020 to 2025 (6 independent seasons)',
                     'interval': '95%, seasons and players resampled', 'scoring': 'half-PPR season totals in fantasy weeks', 'baseline': 'logistic curve on consensus rank'},
           'where_top_finishers_came_from': src, 'pooled': {}, 'by_endpoint': {}}
    groups = {'RB24+WR24': ['RB24', 'WR24'], 'RB36+WR36': ['RB36', 'WR36'], 'QB12+TE12': ['QB12', 'TE12']}
    for n, eps in groups.items():
        x = q[q.endpoint.isin(eps)].reset_index(drop=True)
        out['pooled'][n] = {'n': len(x), 'hits': int(x.y.sum()), 'models': evaluate(x, TwoWay(x.season, x.key))}
        print('==', n, len(x), int(x.y.sum()))
        for m, r in out['pooled'][n]['models'].items():
            print(f'  {m:52s} LL {r["log_loss"][0]:.4f} d {r["log_loss_minus_rank_only"][0]:+.4f} [{r["log_loss_minus_rank_only"][1]:+.4f},{r["log_loss_minus_rank_only"][2]:+.4f}]'
                  f' P@5 {r["precision_at_5"][0]:.2f} [{r["precision_at_5"][1]:.2f},{r["precision_at_5"][2]:.2f}] diff {r["precision_at_5_minus_rank_only"][0]:+.2f} [{r["precision_at_5_minus_rank_only"][1]:+.2f},{r["precision_at_5_minus_rank_only"][2]:+.2f}]'
                  f' P@10 {r["precision_at_10"][0]:.2f} diff {r["precision_at_10_minus_rank_only"][0]:+.2f} [{r["precision_at_10_minus_rank_only"][1]:+.2f},{r["precision_at_10_minus_rank_only"][2]:+.2f}] slope {r["calibration_slope"]:.2f}')
    out['sensitivity'] = {}
    for tag, z in (('test seasons 2022 to 2025 only (3+ training seasons)', q[q.season >= 2022]), ('leave one season out (uses later seasons for training)', loso)):
        out['sensitivity'][tag] = {}
        for n, eps in groups.items():
            x = z[z.endpoint.isin(eps)].reset_index(drop=True)
            r = evaluate(x, TwoWay(x.season, x.key))
            out['sensitivity'][tag][n] = {m: {k: r[m][k] for k in ('log_loss_minus_rank_only', 'precision_at_5', 'precision_at_5_minus_rank_only')} for m in r}
            print('  ', tag[:30], n, {m[:24]: (np.round(r[m]['log_loss_minus_rank_only'], 4).tolist(), np.round(r[m]['precision_at_5_minus_rank_only'], 2).tolist()) for m in r if m != 'consensus rank only'})
    for ep, x in q.groupby('endpoint'):
        x = x.reset_index(drop=True)
        r = evaluate(x, TwoWay(x.season, x.key))
        out['by_endpoint'][ep] = {'n': len(x), 'hits': int(x.y.sum()), 'models': {m: {k: r[m][k] for k in ('log_loss_minus_rank_only', 'precision_at_5', 'precision_at_5_minus_rank_only', 'precision_at_10', 'precision_at_10_minus_rank_only', 'calibration_slope')} for m in r}}
        print(ep, len(x), int(x.y.sum()), {m[:22]: np.round(r[m]['precision_at_5_minus_rank_only'], 2).tolist() for m in r})
    t = feature_tests(allc)
    out['feature_tests'] = {'method': 'score test against the rank-only curve, feature shuffled within season and 12-rank band, 4000 draws, seasons 2019 to 2025',
                            'n_tests': len(t), 'nominal_p_below_05': int((t.p < .05).sum()), 'expected_by_chance': round(.05 * len(t), 1),
                            'survive_holm_5pct': [f'{a} / {b}' for a, b in zip(t.endpoint[t.holm], t.feature[t.holm])], 'survive_fdr_10pct': [f'{a} / {b}' for a, b in zip(t.endpoint[t.fdr10], t.feature[t.fdr10])],
                            'rows': t.sort_values('p').to_dict('records'), 'definitions': FEATURES}
    print(t.sort_values('p').head(30).to_string())
    print('tests', len(t), 'nominal', (t.p < .05).sum(), 'holm', t.holm.sum(), 'fdr', t.fdr10.sum())
    # base-rate table an app can show
    br = {}
    for p, c in ENDPOINTS:
        x = allc[allc.endpoint == f'{p}{c}']
        lo = c
        band = pd.cut(x.prank, [c, c + 6, c + 12, c + 24, POOL[p]] if c + 24 < POOL[p] else [c, c + 6, c + 12, POOL[p]])
        br[f'{p}{c}'] = [{'preseason_rank': f'{int(i.left) + 1}-{int(i.right)}', 'n': len(z), 'finished_inside': float(z.y.mean()), 'inside_by_ppg': float(z.y_ppg.mean())} for i, z in x.groupby(band)]
    out['base_rates_2019_2025'] = br
    print(json.dumps(br, default=lambda o: round(float(o), 2)))
    save('s3_breakouts.json', out)


if __name__ == '__main__':
    main()
