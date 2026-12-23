"""S1: can the change in dynasty value over the next 1, 3, 6 and 12 months be predicted? (REAL, walk forward)

Usage: python3 -W ignore s1_models.py [dp|dsf|oneqb]      -> results/s1_predictability_<kind>.json

Every test month is predicted by a model refitted on rows whose label was already known at that date
(label_end <= test date), so the embargo equals the horizon. Hyperparameters were fixed before looking at results;
the sensitivity block shows other settings.
"""
import sys, time
import numpy as np, pandas as pd
import lightgbm as lgb
from common import *

HORIZONS = (1, 3, 6, 12)
TOP = 150
MIN_TRAIN_MONTHS = 12
COST = 0.10        # ASSUMED: share of value given up to get one trade accepted
SIGNALS = {
    'momentum': ['mom1', 'mom3', 'mom12'],
    'gap to production': ['gap'],
    'over/under expected points': ['fpoe', 'fpoe8'],
    'recent production and usage trend': ['ppg', 'xppg', 'xppg8', 'trend', 'gp', 'noprod'],
    '1QB vs 2QB disagreement': ['sfgap', 'sfgap_qb'],
    'draft capital': ['lpick', 'lpick_new'],
    'expert disagreement': ['dis'],
}
ALL_SIGNALS = [c for v in SIGNALS.values() for c in v]


def prepare(kind, top=TOP):
    d = pd.read_parquet(f'{TMP}/s1_panel_{kind}.parquet')
    d = d[d.rk <= top].copy()
    for p in SKILL:
        m = d.pos.eq(p).astype(float)
        a, b = AGE_CUTS[p]
        d[f'p_{p}'] = m
        d[f'age_{p}'] = m * (d.age - (a + b) / 2)
        d[f'old_{p}'] = m * (d.age - b).clip(lower=0)
        d[f'yng_{p}'] = m * (a - d.age).clip(lower=0)
    d['lv2'] = (d.lv - 7.0) ** 2
    d['rookie0'] = (d.exp == 0).astype(float)
    w = 2 * np.pi * (d.cal - 1) / 12
    old = d.grp.str.endswith('old').astype(float)
    yng = d.grp.str.endswith('young').astype(float)
    for i, (n, x) in enumerate([('s1', np.sin(w)), ('c1', np.cos(w)), ('s2', np.sin(2 * w)), ('c2', np.cos(2 * w))]):
        d[n] = x
        d[n + 'o'], d[n + 'y'] = x * old, x * yng
    d['lpick_new'] = d.lpick * (d.exp <= 1)
    d['sfgap_qb'] = d.sfgap * d.pos.eq('QB')
    for c in ['ppg', 'xppg', 'xppg8', 'fpoe', 'fpoe8', 'trend']:      # within position, so a QB's 18 points is not "high"
        g = d.groupby(['month', 'pos'])[c]
        d[c] = ((d[c] - g.transform('mean')) / g.transform('std').clip(lower=0.5)).fillna(0).clip(-3, 3)
    for c in ['mom1', 'mom3', 'mom12', 'mom3_skip']:
        d[c + '_na'] = d[c].isna().astype(float)
        d[c] = d[c].fillna(0).clip(-2, 2)
    d['dis'] = d.dis.fillna(d.dis.median() if d.dis.notna().any() else 0).fillna(0).clip(0, 1)
    d['gap'] = d.gap.fillna(0)
    d['gp'] = d.gp / 17
    d['posc'] = d.pos.map({p: i for i, p in enumerate(SKILL)})
    return d


AGEPOS = [f'{a}_{p}' for a in ('p', 'age', 'old', 'yng') for p in SKILL]
LEVEL = ['lv', 'lv2', 'rookie0']
TIME = ['s1', 'c1', 's2', 'c2', 's1o', 'c1o', 's2o', 'c2o', 's1y', 'c1y', 's2y', 'c2y']
CORE = AGEPOS + LEVEL + TIME
TREE = ['posc', 'age', 'exp', 'lv', 'cal'] + ALL_SIGNALS


def ridge_fit(X, y, lam):
    mu, sd = X.mean(0), X.std(0)
    sd = np.where(sd > 1e-9, sd, 1)
    Z = (X - mu) / sd
    b = np.linalg.solve(Z.T @ Z + lam * len(y) * np.eye(Z.shape[1]), Z.T @ (y - y.mean()))
    return lambda Q: y.mean() + ((Q - mu) / sd) @ b


def group_mean_fit(g, y, k=50):
    m = y.mean()
    t = pd.DataFrame({'g': g, 'y': y}).groupby('g').y.agg(['sum', 'size'])
    e = ((t['sum'] + k * m) / (t['size'] + k)).to_dict()
    return lambda q: np.array([e.get(i, m) for i in q])


def gbm_fit(X, y, **kw):
    p = dict(objective='regression', num_leaves=7, learning_rate=0.03, n_estimators=150, min_child_samples=100, subsample=0.7,
             subsample_freq=1, colsample_bytree=0.5, reg_lambda=20.0, n_jobs=1, num_threads=1, verbose=-1, seed=3)
    p.update(kw)
    m = lgb.LGBMRegressor(**p).fit(X, y)
    return m.predict


def folds(d, h, min_months=MIN_TRAIN_MONTHS):
    """Yield (test month, train mask, test mask). Training labels must have ended on or before the test date."""
    lab = d[f'y_{h}'].notna().to_numpy()
    end = d[f'end_{h}'].to_numpy()
    for m, t in d[lab].groupby('month').date.first().items():
        tr = lab & (end <= np.datetime64(t))
        if d.month[tr].nunique() >= min_months:
            yield m, tr, lab & (d.month == m).to_numpy()


def walk(d, h, models):
    """models: name -> fit(train_df, y) returning predict(df). Returns test rows with one column per model."""
    out = []
    for m, tr, te in folds(d, h):
        a, b = d[tr], d[te].copy()
        for n, fit in models.items():
            b['p_' + n] = fit(a, a[f'y_{h}'].to_numpy())(b)
        out.append(b)
    return pd.concat(out, ignore_index=True)


def model_set(extra=False, lam=0.3):
    def rid(cols, lam=lam):
        return lambda a, y: (lambda g: (lambda b: g(b[cols].to_numpy(float))))(ridge_fit(a[cols].to_numpy(float), y, lam))
    ms = {
        'none': lambda a, y: (lambda b: np.zeros(len(b))),
        'drift': lambda a, y: (lambda g: (lambda b: g(b.grp)))(group_mean_fit(a.grp.to_numpy(), y)),
        'core': rid(CORE),                       # age, position, value level, calendar: no "signal" at all
        'ridge': rid(CORE + ALL_SIGNALS),
        'gbm': lambda a, y: (lambda g: (lambda b: g(b[TREE])))(gbm_fit(a[TREE], y)),
    }
    if extra:
        for s, cols in SIGNALS.items():
            ms['core+' + s] = rid(CORE + cols)
        ms['ridge lam .03'], ms['ridge lam 3'] = rid(CORE + ALL_SIGNALS, .03), rid(CORE + ALL_SIGNALS, 3.0)
        if extra == 'all':                       # other tree sizes: run on the main series only, they are slow
            ms['gbm bigger'] = lambda a, y: (lambda g: (lambda b: g(b[TREE])))(gbm_fit(a[TREE], y, num_leaves=15, n_estimators=400))
            ms['gbm smaller'] = lambda a, y: (lambda g: (lambda b: g(b[TREE])))(gbm_fit(a[TREE], y, num_leaves=4, n_estimators=80))
    return ms


def deciles(p, g, frac=0.1, seed=5):
    """Top and bottom share by prediction within each month. Ties (the drift model has many) are broken at random."""
    x = pd.DataFrame({'p': p, 'u': np.random.default_rng(seed).random(len(p)), 'g': g})
    x = x.sort_values(['g', 'p', 'u'])
    n = x.groupby('g').p.transform('size')
    r = (x.groupby('g').cumcount() + 1) / n
    r = r.reindex(range(len(p))).to_numpy()
    return (r > 1 - frac + 1e-9).astype(float), (r <= frac + 1e-9).astype(float)


def evaluate(q, h, name, tw, frac=0.1):
    """Out-of-sample accuracy and the decile trade for one model."""
    y, p = q[f'y_{h}'].to_numpy(), q['p_' + name].to_numpy()
    v0, v1 = q.v.to_numpy(), q[f'v_{h}'].to_numpy()
    drift, core = q.p_drift.to_numpy(), q.p_core.to_numpy()
    g = q.month.to_numpy()
    demean = lambda x: x - pd.Series(x).groupby(g).transform('mean').to_numpy()
    yc, pc = demean(y), demean(p)                                      # movement relative to the same month's average
    ry, rp = group_ranks(y, g), group_ranks(p, g)
    ve = q.v_entry.to_numpy()
    seen, ve = np.isfinite(ve).astype(float), np.nan_to_num(ve)

    def side(p_):
        return deciles(p_, g, frac)
    top, bot = side(p)
    ctop, cbot = side(core)
    ret = lambda sel: tw.ratio(sel * v1, sel * v0) - 1
    late = lambda sel: tw.ratio(sel * seen * v1, sel * seen * ve) - 1
    rt, rb, ra = ret(top), ret(bot), ret(np.ones(len(q)))
    st = {'r2_vs_no_change': tw.r2(y, p), 'r2_vs_drift': tw.r2(y, p, drift), 'r2_vs_core': tw.r2(y, p, core), 'r2_relative_to_month': tw.r2(yc, pc),
          'rank_corr': tw.corr(rp, ry), 'top_decile_return': rt, 'bottom_decile_return': rb, 'all_return': ra, 'spread': rt - rb, 'top_minus_all': rt - ra,
          'net_swap_gain_after_10pct': (1 - COST) * (1 + rt) - (1 + rb), 'break_even_cost': 1 - (1 + rb) / (1 + rt),
          'spread_if_traded_two_weeks_later': late(top) - late(bot), 'spread_minus_core_spread': (rt - rb) - (ret(ctop) - ret(cbot))}
    res = {k: {'est': e[0], 'ci95': e[1:]} for k, e in ((k, tw.est(v)) for k, v in st.items())}
    med = pd.Series(y).groupby(g).transform('median').to_numpy()
    t, b = top > 0, bot > 0
    res['wrong'] = {'top_decile_below_median_player': float(np.mean(y[t] < med[t])), 'top_decile_lost_value': float(np.mean(v1[t] < v0[t])),
                    'bottom_decile_above_median_player': float(np.mean(y[b] > med[b])), 'bottom_decile_gained_value': float(np.mean(v1[b] > v0[b]))}
    rel = v1 / v0
    pair = [np.mean(rel[t & (g == m)][:, None] < rel[b & (g == m)][None, :]) for m in np.unique(g)]
    res['wrong']['single_swap_ends_worse'] = float(np.mean(pair))
    res['mean_start_value'] = {'top': float(v0[t].mean()), 'bottom': float(v0[b].mean())}
    par = q[f'prod_{h}'].to_numpy()
    res['points_above_replacement_per_1000_value'] = {k: float(1000 * par[x].sum() / v0[x].sum()) for k, x in (('top', t), ('bottom', b))}
    res['points_above_replacement_per_player'] = {k: float(par[x].mean()) for k, x in (('top', t), ('bottom', b))}
    res['mix'] = {'top': q.grp[t].value_counts(normalize=True).head(5).round(2).to_dict(), 'bottom': q.grp[b].value_counts(normalize=True).head(5).round(2).to_dict()}
    res['points_per_player'] = {'top': float((v1 - v0)[t].mean()), 'bottom': float((v1 - v0)[b].mean())}
    ly = q.ly.to_numpy()
    one = lambda sel: (sel * v1).sum() / (sel * v0).sum()
    res['spread_by_league_year'] = {int(l): one(top * (ly == l)) - one(bot * (ly == l)) for l in np.unique(ly)}
    return res


REPL = {'QB': 15.0, 'RB': 8.5, 'WR': 8.5, 'TE': 6.5}      # ASSUMED waiver-level half-PPR points per game, 12 teams, Superflex


def points_between(d, h):
    """Half-PPR points above replacement scored inside the window (the 'dividend' of holding a player), floor 0."""
    g = game_log()
    g = g.assign(pts=g.pts - g.position.map(REPL))
    cs = {k: (x.gameday.to_numpy(), np.concatenate([[0.0], np.cumsum(x.pts.to_numpy())])) for k, x in g.groupby('gsis_id')}
    out = np.zeros(len(d))
    for i, (k, a, b) in enumerate(zip(d.key, d.date.to_numpy(), d[f'end_{h}'].to_numpy())):
        if k in cs and not np.isnat(b):
            t, c = cs[k]
            out[i] = max(0.0, c[np.searchsorted(t, b)] - c[np.searchsorted(t, a)])
    return out


def main(kind):
    d = prepare(kind)
    for h in HORIZONS:
        d[f'prod_{h}'] = points_between(d, h)
    out = {'_meta': {'evidence': 'REAL, out of sample, walk forward, embargo = horizon', 'series': kind, 'universe': f'top {TOP} by the series at each date',
                     'target': f'log(value+100) change; baskets use raw value', 'trade cost': f'ASSUMED {COST:.0%} of value per completed trade',
                     'interval': '95%, seasons (league years) and players resampled together, 2000 draws',
                     'caveat': 'expert consensus, not trades; 12-month windows of neighbouring years overlap, so true uncertainty is larger'}}
    for h in HORIZONS:
        t0 = time.time()
        q = walk(d, h, model_set(extra='all' if kind == 'dp' else True))
        tw = TwoWay(q.ly, q.key, n=2000)
        o = {'n_rows': len(q), 'n_months': int(q.month.nunique()), 'n_players': int(q.key.nunique()), 'league_years': sorted(int(x) for x in q.ly.unique()),
             'first_test': q.date.min(), 'last_test': q.date.max(), 'models': {}}
        for n in ['none', 'drift', 'core', 'ridge', 'gbm']:
            if n == 'none':
                continue
            o['models'][n] = evaluate(q, h, n, tw)
        y = q[f'y_{h}'].to_numpy()
        o['ablation_r2_gain_over_core'] = {}
        b, ry = q.p_core.to_numpy(), group_ranks(y, q.month)
        rb = tw.corr(group_ranks(b, q.month), ry)
        for s in list(SIGNALS) + ['ridge lam .03', 'ridge lam 3', 'gbm bigger', 'gbm smaller']:
            if s not in SIGNALS and 'p_' + s not in q:
                continue
            p = q[('p_core+' + s) if s in SIGNALS else 'p_' + s].to_numpy()
            o['ablation_r2_gain_over_core'][s] = {'r2_gain': tw.est(tw.r2(y, p, b)), 'rank_corr_gain': tw.est(tw.corr(group_ranks(p, q.month), ry) - rb)}
        out[f'h{h}'] = o
        q[['month', 'date', 'key', 'pos', 'grp', 'ly', 'v', f'v_{h}', f'y_{h}'] + [c for c in q if c.startswith('p_') and c[2:] in ('drift', 'core', 'ridge', 'gbm')]
          ].to_parquet(f'{TMP}/s1_oos_{kind}_{h}.parquet')
        print(f'== {kind} h={h}m rows {len(q)} months {o["n_months"]} years {o["league_years"]} ({time.time() - t0:.0f}s)')
        for n, r in o['models'].items():
            print(f'  {n:6s}', ' '.join(f'{k}={v["est"]:+.3f}[{v["ci95"][0]:+.3f},{v["ci95"][1]:+.3f}]' for k, v in r.items() if isinstance(v, dict) and 'est' in v))
            print('         spread minus core %+.3f [%+.3f,%+.3f]' % (r['spread_minus_core_spread']['est'], *r['spread_minus_core_spread']['ci95']), 'start value', r['mean_start_value'], 'PAR', r['points_above_replacement_per_player'], 'PAR/1000', r['points_above_replacement_per_1000_value'], 'mix', r['mix'])
            print('         wrong:', {k: round(v, 2) for k, v in r['wrong'].items()}, 'by year', {k: round(v, 2) for k, v in r['spread_by_league_year'].items()})
        for s, r in o['ablation_r2_gain_over_core'].items():
            print(f'    {s:36s} r2 gain {r["r2_gain"][0]:+.4f} [{r["r2_gain"][1]:+.4f},{r["r2_gain"][2]:+.4f}]  rank corr gain {r["rank_corr_gain"][0]:+.3f} [{r["rank_corr_gain"][1]:+.3f},{r["rank_corr_gain"][2]:+.3f}]')
        save(f's1_predictability_{kind}.json', out)


if __name__ == '__main__':
    for k in (sys.argv[1:] or ['dp']):
        main(k)
