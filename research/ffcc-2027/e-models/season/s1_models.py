"""S1b: does a fitted model find price moves that a simple age and position table does not? (REAL, walk forward)

Usage: python3 -W ignore s1_models.py        -> results/s1_models.json and $FFCC_SEASON_TMP/s1_oos_{dsf,oneqb}_{h}.parquet   (about 4 minutes)

Every month is predicted by models that saw only rows whose later price was already known (end_h <= decision date), so the embargo equals
the horizon. The Superflex test also trains on the 1QB rows of that time, otherwise only three test years would remain.
Settings are chosen on line: each month uses the setting with the smallest error over earlier test months whose outcome was known by then
(the most cautious setting until 6 such months exist). Nothing is tuned on the results that are reported.
Target: log change of the price (shift 100) minus the average of the other players at the same price in that month.
Yardstick: s1_rules.excess, the value won over players at the same price; one number per league year, t interval.
"""
import sys, time
import numpy as np, pandas as pd
import lightgbm as lgb
from common import *
from s1_panel import lg
from s1_rules import load, excess, points_between, by_year

HORIZONS = (3, 6, 12)
SIGNALS = {
    'momentum': ['mom1', 'mom3', 'mom12', 'mom1_low', 'mom1_sea'],
    'points against expected points': ['fpoe', 'fpoe8'],
    'production and usage': ['ppg', 'xppg', 'xppg8', 'trend', 'gpr', 'noprod'],
    'price against production': ['gap'],
    'draft capital': ['lpick', 'lpick_new'],
    'expert disagreement': ['dis'],
    'team change and contract': ['moved', 'free', 'walk'],
}
AGEPOS = [f'{a}_{p}' for a in ('p', 'age', 'old', 'yng') for p in SKILL]
CORE = AGEPOS + ['lvc', 'lv2', 'rookie0', 'sf_qb', 'lv_old', 'lv_yng'] + ['s1', 'c1', 's1o', 'c1o', 's1y', 'c1y']
ALL = CORE + [c for v in SIGNALS.values() for c in v]
TREE = ['posc', 'age', 'exp', 'lvc', 'cal', 'sf'] + [c for v in SIGNALS.values() for c in v if c not in ('mom1_low', 'mom1_sea')]
RIDGE = [30.0, 10.0, 3.0, 1.0, 0.3, 0.1]                                      # most cautious first
TREES = [dict(num_leaves=4, n_estimators=60), dict(num_leaves=4, n_estimators=200), dict(num_leaves=8, n_estimators=120), dict(num_leaves=16, n_estimators=300)]
SHRINK = [2000, 500, 125, 30]                                                 # rows of "nothing special" added to every cell


def prepare(kind):
    d = load(kind)
    d['sf'] = float(kind != 'oneqb')
    for p in SKILL:
        m = d.pos.eq(p).astype(float)
        a, b = AGE_CUTS[p]
        d[f'p_{p}'], d[f'age_{p}'] = m, m * (d.age - (a + b) / 2)
        d[f'old_{p}'], d[f'yng_{p}'] = m * (d.age - b).clip(lower=0), m * (a - d.age).clip(lower=0)
    d['lvc'] = d.lv - 7.0
    d['lv2'], d['rookie0'], d['sf_qb'] = d.lvc ** 2, (d.exp == 0).astype(float), d.sf * d.pos.eq('QB')
    old, yng = d.side.eq('old').astype(float), d.side.eq('young').astype(float)
    d['lv_old'], d['lv_yng'] = d.lvc * old, d.lvc * yng
    w = 2 * np.pi * (d.cal - 1) / 12
    for n, x in (('s1', np.sin(w)), ('c1', np.cos(w))):
        d[n], d[n + 'o'], d[n + 'y'] = x, x * old, x * yng
    d['lpick_new'] = d.lpick * (d.exp <= 1)
    d['gpr'] = d.gp / 17
    for c in ('ppg', 'xppg', 'xppg8', 'fpoe', 'fpoe8', 'trend'):              # within month and position
        g = d.groupby(['month', 'pos'])[c]
        d[c] = ((d[c] - g.transform('mean')) / g.transform('std').clip(lower=.5)).clip(-3, 3).fillna(0)
    for c in ('mom1', 'mom3', 'mom12'):
        d[c] = d[c].clip(-2, 2).fillna(0)
    d['mom1_low'], d['mom1_sea'] = d.mom1 * (d.v < 2000), d.mom1 * ~d.cal.between(3, 8)
    d['dis'] = d.dis.fillna(.2).clip(0, 1)
    d['gap'], d['moved'], d['walk'] = d.gap.fillna(0), d.moved.fillna(0), d.walk.fillna(.5)
    d['posc'] = d.pos.map({p: i for i, p in enumerate(SKILL)})
    for h in HORIZONS:
        d[f'e_{h}'] = excess(d, h)
        y = lg(d[f'p_{h}']) - lg(d.p_0)
        rel = np.full(len(d), np.nan)
        for _, ix in d.groupby('month').indices.items():                       # same-price average of the log change
            yy, l = y[ix], np.log(d.p_0.to_numpy()[ix])
            if np.isfinite(yy).any():
                k = np.exp(-.5 * ((l[:, None] - l[None, :]) / .15) ** 2)
                np.fill_diagonal(k, 0)
                rel[ix] = yy - (k @ yy) / k.sum(1)
        d[f'y_{h}'] = rel
        d[f'par_{h}'] = points_between(d, h)
    return d


def ridge_path(X, y, lams):
    """Coefficients for every penalty from one decomposition. Penalty is per row, so it means the same for any sample size."""
    mu, sd = X.mean(0), X.std(0)
    sd = np.where(sd > 1e-9, sd, 1)
    Z = (X - mu) / sd
    w, U = np.linalg.eigh(Z.T @ Z / len(y))
    c = U.T @ (Z.T @ (y - y.mean()) / len(y))
    B = [U @ (c / (w + l)) for l in lams]
    return lambda Q: np.column_stack([y.mean() + ((Q - mu) / sd) @ b for b in B])


def table_path(g, y, ks):
    t = pd.DataFrame({'g': g, 'y': y}).groupby('g').y.agg(['sum', 'size'])
    m = y.mean()
    return lambda q: np.column_stack([pd.Series(q).map((t['sum'] + k * m) / (t['size'] + k)).fillna(m).to_numpy() for k in ks])


def tree_path(X, y):
    base = dict(objective='regression', learning_rate=.04, min_child_samples=150, subsample=.7, subsample_freq=1, colsample_bytree=.5, reg_lambda=30.0,
                n_jobs=1, num_threads=1, verbose=-1, seed=3, deterministic=True, force_row_wise=True)
    ms = [lgb.LGBMRegressor(**{**base, **p}).fit(X, y) for p in TREES]
    return lambda Q: np.column_stack([m.predict(Q) for m in ms])


def families():
    f = {'age and position table': (lambda a, y: (lambda g: (lambda b: g(b.grp)))(table_path(a.grp.to_numpy(), y, SHRINK)), len(SHRINK), 1),
         'linear: age, position, price, season': (lin(CORE), len(RIDGE), 1),
         'linear: everything': (lin(ALL), len(RIDGE), 1),
         'gradient boosting: everything': (lambda a, y: (lambda g: (lambda b: g(b[TREE])))(tree_path(a[TREE], y)), len(TREES), 3)}
    for s, c in SIGNALS.items():
        f['linear: age ... + ' + s] = (lin(CORE + c), len(RIDGE), 1)
    return f


def lin(cols):
    return lambda a, y: (lambda g: (lambda b: g(b[cols].to_numpy(float))))(ridge_path(a[cols].to_numpy(float), y, RIDGE))


def walk(test, train, h, fams, min_months=12, need=6):
    """Test rows with one prediction column per family, chosen on line among its settings."""
    lab, end = test[f'y_{h}'].notna().to_numpy(), test[f'end_{h}'].to_numpy()
    tr_ok, tr_end = train[f'y_{h}'].notna().to_numpy(), train[f'end_{h}'].to_numpy()
    out, hist, fitted = [], {n: [] for n in fams}, {}
    used = {n: [] for n in fams}
    for i, (m, t) in enumerate(test[lab].groupby('month').date.first().items()):
        tr = tr_ok & (tr_end <= np.datetime64(t))
        if train.month[tr].nunique() < min_months:
            continue
        a, b = train[tr], test[lab & (test.month == m).to_numpy()].copy()
        y = a[f'y_{h}'].to_numpy()
        for n, (fit, k, every) in fams.items():
            if n not in fitted or (len(out) - fitted[n][1]) >= every:
                fitted[n] = (fit(a, y), len(out))
            q = fitted[n][0](b)
            past = [s for e, s in hist[n] if e <= np.datetime64(t)]
            j = int(np.argmin(np.sum(past, axis=0))) if len(past) >= need else 0
            b['m_' + n] = q[:, j]
            used[n].append(j)
            hist[n].append((b[f'end_{h}'].iloc[0].to_datetime64(), ((b[f'y_{h}'].to_numpy()[:, None] - q) ** 2).sum(0)))
        out.append(b)
    return pd.concat(out, ignore_index=True), used


def edges(q, p, share):
    """+1 / -1 for the share of players with the highest / lowest prediction in each month (ties broken by chance)."""
    rng = np.random.default_rng(5)
    out = np.zeros(len(q))
    for _, ix in q.groupby('month').indices.items():
        o = ix[np.lexsort((rng.random(len(ix)), p[ix]))]
        k = max(1, int(round(share * len(ix))))
        out[o[-k:]], out[o[:k]] = 1.0, -1.0
    return out


def judge(q, h, name, ref=None):
    y, p, e = q[f'y_{h}'].to_numpy(), q['m_' + name].to_numpy(), q[f'e_{h}'].to_numpy()
    r = {}
    ry, rp = group_ranks(y, q.month), group_ranks(p, q.month)
    x = pd.DataFrame({'ly': q.ly, 'a': ry * rp, 'b': ry * ry, 'c': rp * rp, 'u': (y - p) ** 2, 'v': y ** 2})
    z = x.groupby('ly').sum()
    z = z[q.groupby('ly').month.nunique().reindex(z.index) >= 3]
    ic = z.a / np.sqrt(z.b * z.c)
    r['rank_corr'] = season_t(ic.to_numpy())
    r['r2_against_no_opinion'] = float(1 - x.u.sum() / x.v.sum())
    for s in (.1, .2):
        g = edges(q, p, s)
        t, b = by_year(q, e, g, 1.0), by_year(q, e, g, -1.0)
        k = f'top_minus_bottom_{int(s * 100)}pct'
        r[k] = {**season_t((t - b).to_numpy()), 'by_league_year': {int(a): float(v) for a, v in (t - b).items()}, 'buy_side': season_t(t.to_numpy())['est'], 'sell_side': season_t(b.to_numpy())['est']}
        if s == .2:
            pr, pa = q.p_0.to_numpy(), q[f'par_{h}'].to_numpy()
            r['points_above_replacement_per_1000_value'] = {n: float(1000 * pa[g == v].sum() / pr[g == v].sum()) for n, v in (('buy', 1), ('sell', -1))}
            r['mix'] = {n: q.grp[g == v].value_counts(normalize=True).head(4).round(2).to_dict() for n, v in (('buy', 1), ('sell', -1))}
        if ref is not None:
            g0 = edges(q, q['m_' + ref].to_numpy(), s)
            d = (t - b) - (by_year(q, e, g0, 1.0) - by_year(q, e, g0, -1.0))
            r[k + '_gain_over_reference'] = season_t(d.to_numpy())
    if ref is not None:
        r0 = group_ranks(q['m_' + ref].to_numpy(), q.month)
        w = pd.DataFrame({'ly': q.ly, 'a': ry * r0, 'b': ry * ry, 'c': r0 * r0}).groupby('ly').sum().reindex(z.index)
        r['rank_corr_gain_over_reference'] = season_t((ic - w.a / np.sqrt(w.b * w.c)).to_numpy())
    return r


REF = 'age and position table'


def main(kinds=('dsf', 'oneqb')):
    D = {k: prepare(k) for k in ('dsf', 'oneqb')}
    out = {'_meta': {'evidence': 'REAL, out of sample, walk forward, embargo = horizon, settings chosen on line', 'unit': 'value won over other players at the same price / price paid, per holding period',
                     'interval': 't interval, one number per league year (3+ decision months)', 'reference': REF, 'universe': 'top 150 by price, monthly decisions',
                     'caveat': 'expert consensus, not trades; 12-month windows of neighbouring league years overlap'}}
    for kind in kinds:
        train = D['oneqb'] if kind == 'oneqb' else pd.concat([D['dsf'], D['oneqb']], ignore_index=True)
        out[kind] = {}
        for h in HORIZONS:
            t0 = time.time()
            fams = families()
            q, used = walk(D[kind], train, h, fams)
            keep = [c for c in q if c.startswith('m_')]
            q[['month', 'date', 'key', 'pos', 'grp', 'side', 'age', 'ly', 'cal', 'v', 'p_0', f'p_{h}', f'y_{h}', f'e_{h}', f'par_{h}', f'end_{h}'] + keep].to_parquet(f'{TMP}/s1_oos_{kind}_{h}.parquet')
            o = {'n_rows': len(q), 'months': int(q.month.nunique()), 'players': int(q.key.nunique()), 'first': q.month.min(), 'last': q.month.max(), 'league_years': sorted(int(v) for v in q.ly.unique()), 'models': {}}
            print(f'== {kind} {h}m rows {len(q)} months {o["months"]} {o["league_years"]} ({time.time() - t0:.0f}s)')
            for n in fams:
                r = judge(q, h, n, None if n == REF else REF)
                if ' + ' in n:
                    r = {k: r[k] for k in ('rank_corr', 'rank_corr_gain_over_reference', 'top_minus_bottom_20pct', 'top_minus_bottom_20pct_gain_over_reference')}
                r['settings_used'] = {str(k): int(v) for k, v in zip(*np.unique(used[n], return_counts=True))}
                o['models'][n] = r
                a, b = r['top_minus_bottom_20pct'], r.get('top_minus_bottom_20pct_gain_over_reference')
                print(f'  {n:58s} corr {r["rank_corr"]["est"]:+.3f} | 20%: {a["est"]:+.3f} [{a["ci95"][0]:+.3f},{a["ci95"][1]:+.3f}] {a["positive"]}/{a["seasons"]}'
                      + (f' | over table {b["est"]:+.3f} [{b["ci95"][0]:+.3f},{b["ci95"][1]:+.3f}] {b["positive"]}/{b["seasons"]}' if b else '')
                      + (f' | 10%: {r["top_minus_bottom_10pct"]["est"]:+.3f} | PAR/1000 {r["points_above_replacement_per_1000_value"]["buy"]:.1f} vs {r["points_above_replacement_per_1000_value"]["sell"]:.1f}' if 'mix' in r else '') + f' | set {r["settings_used"]}')
            out[kind][f'{h}m'] = o
            save('s1_models.json', out)


if __name__ == '__main__':
    main(sys.argv[1:] or ('dsf', 'oneqb'))
