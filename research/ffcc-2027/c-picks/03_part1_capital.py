"""PART 1 (REAL): NFL draft capital -> fantasy outcome, by position, draft classes 1999-2023.
Outcome = best season in years 1-3 (tiers defined in lib.py). Fullbacks are excluded.
Out of sample: to predict class y only classes whose three-year window had ENDED by then (<= y-3) are used for fitting.
Writes results/part1_capital.json.
Run: python3 -W ignore research/ffcc-2027/c-picks/03_part1_capital.py
"""
import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression
import lib as L

BINS = [(1, 10), (11, 20), (21, 32), (33, 64), (65, 105), (106, 150), (151, 262)]
KS = {'elite': 3, 'starter': 2, 'useful': 1}
FIRST_TEST = 2007


def load():
    a = pd.read_parquet(L.CACHE / 'panel.parquet')
    return a[(a.cls <= 2023) & ~a.was_fb].reset_index(drop=True)


# -------------------------------------------------------------- monotone parametric curve (one fit per position)
def fit_logit(pick, y, prior=None, ridge=0.5, iters=60):
    """P(y) = s(b0 + b1*log2(pick) + b2*(pick-1)/64) with b1, b2 <= 0 (never rises with a later pick). `prior` pulls thin
    positions toward the all-position fit."""
    x = np.asarray(pick, float); y = np.asarray(y, float)
    X0 = np.c_[np.ones_like(x), np.log2(x), (x - 1) / 64]
    prior = np.zeros(3) if prior is None else prior
    best = None
    for cols in ([0, 1, 2], [0, 1], [0, 2], [0]):
        X = X0[:, cols]; m = prior[cols]; b = m.copy()
        R = np.diag([1e-4] + [ridge] * (len(cols) - 1))
        for _ in range(iters):
            p = 1 / (1 + np.exp(-np.clip(X @ b, -30, 30)))
            H = X.T @ (X * (p * (1 - p))[:, None]) + R
            st = np.linalg.solve(H, X.T @ (y - p) - R @ (b - m)); b = b + np.clip(st, -2, 2)
            if np.abs(st).max() < 1e-9:
                break
        full = np.zeros(3); full[cols] = b
        if full[1] > 1e-9 or full[2] > 1e-9:
            continue
        p = np.clip(1 / (1 + np.exp(-X @ b)), 1e-9, 1 - 1e-9)
        ll = (y * np.log(p) + (1 - y) * np.log(1 - p)).sum() - 0.5 * ((b - m) @ R @ (b - m))
        if best is None or ll > best[1] + 1e-9:
            best = (full, ll)
    return best[0]


def pred_logit(b, pick):
    x = np.asarray(pick, float)
    return 1 / (1 + np.exp(-(b[0] + b[1] * np.log2(x) + b[2] * (x - 1) / 64)))


def bin_of(pick):
    return np.searchsorted([b for _, b in BINS], np.asarray(pick))


def predictors(tr, te, col, k):
    """Every model's probability for the test rows. All see only the training rows."""
    y = (tr[col] >= k).astype(float); out = {}
    base = y.groupby(tr.pos).mean(); out['position only'] = te.pos.map(base).fillna(y.mean()).values
    c = tr.assign(y=y).groupby(['pos', 'round']).y.agg(['sum', 'count'])
    r = (c['sum'] + 2 * c.index.get_level_values(0).map(base).values) / (c['count'] + 2)
    out['round table'] = np.array([r.get((p, q), base.get(p, y.mean())) for p, q in zip(te.pos, te['round'])])
    pooled = fit_logit(tr['pick'], y)
    lo, iso = np.zeros(len(te)), np.zeros(len(te))
    for pos in L.POS:
        a, b = (tr.pos == pos).values, (te.pos == pos).values
        if not b.any():
            continue
        lo[b] = pred_logit(fit_logit(tr[a]['pick'], y[a], prior=pooled), te[b]['pick'])
        iso[b] = IsotonicRegression(increasing=False, y_min=0.003, y_max=0.997, out_of_bounds='clip').fit(tr[a]['pick'], y[a]).predict(te[b]['pick'])
    out['pick, same curve for all positions'] = pred_logit(pooled, te['pick'])
    out['smooth curve by position'] = lo
    out['isotonic by position'] = iso
    return out


def calib(y, p):
    """Calibration slope and intercept from a logistic regression of the outcome on the predicted log-odds."""
    y = np.asarray(y, float); z = np.log(np.clip(p, 1e-4, 1 - 1e-4) / (1 - np.clip(p, 1e-4, 1 - 1e-4)))
    X = np.c_[np.ones_like(z), z]; b = np.array([0., 1.])
    for _ in range(50):
        q = 1 / (1 + np.exp(-X @ b)); s = np.linalg.solve(X.T @ (X * (q * (1 - q))[:, None]) + 1e-9 * np.eye(2), X.T @ (y - q)); b += s
        if np.abs(s).max() < 1e-10:
            break
    return b


def oos(a, col, k):
    rows = []
    for y in range(FIRST_TEST, 2024):
        tr, te = a[a.cls <= y - 3], a[a.cls == y]
        for m, p in predictors(tr, te, col, k).items():
            rows.append(pd.DataFrame(dict(model=m, cls=y, pos=te.pos.values, pick=te['pick'].values, y=(te[col] >= k).astype(int).values, p=p)))
    return pd.concat(rows, ignore_index=True)


def evaluate(o, ref='round table'):
    out = {}
    per = o.groupby(['model', 'cls']).apply(lambda g: pd.Series(dict(ll=L.log_loss(g.y, g.p), br=L.brier(g.y, g.p)))).reset_index()
    P = per.pivot(index='cls', columns='model', values='ll')
    for m, g in o.groupby('model'):
        b = calib(g.y, g.p)
        def cs(cl):
            q = pd.concat([G[c] for c in cl]); return calib(q.y, q.p)
        G = {c: x for c, x in g.groupby('cls')}
        lo, hi = L.class_bootstrap(G.keys(), cs, n=400)
        out[m] = dict(n=len(g), events=int(g.y.sum()), log_loss=L.log_loss(g.y, g.p), brier=L.brier(g.y, g.p), auc=L.auc(g.y, g.p),
                      mean_predicted=float(g.p.mean()), observed=float(g.y.mean()), calibration_slope=float(b[1]), slope_ci95=[float(lo[1]), float(hi[1])],
                      calibration_intercept=float(b[0]), log_loss_gain_vs_ref=(None if m == ref else L.boot_mean_ci((P[ref] - P[m]).values)))
    return out


def reliability(o, model='smooth curve by position'):
    g = o[o.model == model].copy()
    g['b'] = pd.cut(g.p, [0, .02, .05, .1, .2, .35, .5, .65, .8, 1])
    return [dict(bin=str(b), n=len(x), predicted=float(x.p.mean()), observed=float(x.y.mean()), ci95=L.wilson(int(x.y.sum()), len(x))) for b, x in g.groupby('b', observed=True)]


def hit_table(a, col):
    out = {}
    for pos in L.POS:
        out[pos] = []
        for lo, hi in BINS:
            q = a[(a.pos == pos) & a['pick'].between(lo, hi)]; n = len(q)
            if not n:
                continue
            d = dict(picks=f'{lo}-{hi}', n=n)
            for nm, i in (('elite', 3), ('starter', 2), ('useful', 1), ('bust', 0)):
                k = int((q[col] == i).sum()); d[nm] = dict(p=k / n, ci95=L.wilson(k, n))
            k = int((q[col] >= 2).sum()); d['starter_or_better'] = dict(p=k / n, ci95=L.wilson(k, n))
            G = {c: (int((x[col] >= 2).sum()), len(x)) for c, x in q.groupby('cls')}
            b = L.class_bootstrap(G.keys(), lambda cs: sum(G[c][0] for c in cs) / max(1, sum(G[c][1] for c in cs)), n=1000)
            d['starter_or_better']['class_boot95'] = [float(b[0]), float(b[1])]
            d['starter_seasons_of_3'] = float(q[col.replace('best3', 'starts3')].mean()) if col.startswith('best3') else None
            d['points_above_repl_3y'] = float(q[col.replace('best3', 'par3')].mean()) if col.startswith('best3') else None
            out[pos].append(d)
    return out


def udfa():
    """How often does an undrafted rookie become useful? Denominator = undrafted rookies who made a season roster file."""
    s = L.season_table(); D = L.f.DATA; n, k = 0, {1: 0, 2: 0, 3: 0}; dr = pd.read_parquet(L.CACHE / 'panel.parquet').gsis_id.dropna()
    dr = set(dr)
    for c in range(1999, 2024):
        r = pd.read_parquet(f'{D}/nflverse/roster_{c}.parquet')
        yr = pd.to_numeric(r.get('rookie_year', r.get('entry_year')), errors='coerce')
        r = r[yr.eq(c) & r.position.isin(['QB', 'RB', 'WR', 'TE']) & r.gsis_id.notna()].drop_duplicates('gsis_id')
        r = r[~r.gsis_id.isin(dr)]
        t = s[s.season.between(c, c + 2) & s.gsis_id.isin(r.gsis_id)].groupby('gsis_id').tier_sf.max()
        n += len(r)
        for i in k:
            k[i] += int((t >= i).sum())
    return dict(n=n, useful_or_better=dict(p=k[1] / n, k=k[1], ci95=L.wilson(k[1], n)), starter_or_better=dict(p=k[2] / n, k=k[2], ci95=L.wilson(k[2], n)), elite=dict(p=k[3] / n, k=k[3], ci95=L.wilson(k[3], n)),
                note='Only rookies listed on a season roster file are counted, so the rate for every signed undrafted player is lower.')


def drift(a):
    """Have hit rates changed? Old (1999-2010) versus recent (2011-2023) classes, given the same draft slot."""
    out = {}
    for pos in L.POS:
        q = a[a.pos == pos]; b = fit_logit(q['pick'], (q.best3_sf >= 2).astype(float)); p = pred_logit(b, q['pick']); y = (q.best3_sf >= 2).astype(float)
        d = (y - p).groupby(q.cls).agg(['sum', 'count'])
        o, n = d[d.index <= 2010], d[d.index > 2010]
        f = lambda z: z['sum'].sum() / z['count'].sum()
        rng = np.random.default_rng(2); bs = []
        for _ in range(3000):
            bs.append(f(n.iloc[rng.integers(0, len(n), len(n))]) - f(o.iloc[rng.integers(0, len(o), len(o))]))
        out[pos] = dict(recent_minus_old_hit_rate_given_pick=float(f(n) - f(o)), ci95=[float(v) for v in np.percentile(bs, [2.5, 97.5])])
    return out


def main():
    a = load(); res = {'_meta': dict(evidence='REAL', classes=[1999, 2023], n=len(a), window='best of seasons 1-3', tiers=L.TIERS, min_games=L.MIN_GAMES,
                                     scoring='half-PPR, 4-pt pass TD, +0.5 per TE reception', excluded='56 fullbacks',
                                     out_of_sample=f'test classes {FIRST_TEST}-2023; training classes <= test-3 so every training window had finished')}
    print('n', len(a), a.groupby('pos').size().to_dict())
    for fmt in L.FORMATS:
        col = f'best3_{fmt}'; r = {'hit_rates_by_pick': hit_table(a, col)}
        r['out_of_sample'] = {}
        for nm, k in KS.items():
            o = oos(a, col, k); r['out_of_sample'][nm] = dict(models=evaluate(o), reliability=reliability(o))
            g = o[o.model == 'smooth curve by position']
            r['out_of_sample'][nm]['by_position'] = {p: dict(n=len(x), predicted=float(x.p.mean()), observed=float(x.y.mean()), ci95=L.wilson(int(x.y.sum()), len(x)), auc=L.auc(x.y, x.p)) for p, x in g.groupby('pos')}
        # final curves on all classes (coefficients are aggregates, safe to publish)
        r['curve_coefficients'] = {}
        for nm, k in KS.items():
            y = (a[col] >= k).astype(float); pooled = fit_logit(a['pick'], y)
            r['curve_coefficients'][nm] = {p: fit_logit(a[a.pos == p]['pick'], y[a.pos == p], prior=pooled).tolist() for p in L.POS}
        r['curve'] = {p: {str(q): {nm: float(pred_logit(np.array(r['curve_coefficients'][nm][p]), q)) for nm in KS} for q in (1, 5, 10, 20, 32, 50, 64, 80, 105, 150, 200, 250)} for p in L.POS}
        res[fmt] = r
    b = a[a.cls <= 2021]
    res['five_year_window_sf'] = {p: [dict(picks=f'{lo}-{hi}', n=len(q), starter_or_better_3y=float((q.best3_sf >= 2).mean()), starter_or_better_5y=float((q.best5_sf >= 2).mean()), elite_3y=float((q.best3_sf >= 3).mean()), elite_5y=float((q.best5_sf >= 3).mean()))
                                      for lo, hi in BINS for q in [b[(b.pos == p) & b['pick'].between(lo, hi)]] if len(q)] for p in L.POS}
    res['undrafted'] = udfa(); res['drift'] = drift(a)
    L.save('part1_capital.json', res)
    return res


if __name__ == '__main__':
    r = main()
    for fmt in L.FORMATS:
        print('=====', fmt)
        for p in L.POS:
            print(p, ' | '.join(f"{d['picks']} n{d['n']} E{d['elite']['p']:.2f} S+{d['starter_or_better']['p']:.2f}[{d['starter_or_better']['ci95'][0]:.2f},{d['starter_or_better']['ci95'][1]:.2f}] B{d['bust']['p']:.2f} par{d['points_above_repl_3y']:.0f}" for d in r[fmt]['hit_rates_by_pick'][p]))
        for nm in KS:
            print(nm)
            for m, d in r[fmt]['out_of_sample'][nm]['models'].items():
                g = d['log_loss_gain_vs_ref']
                print(f"   {m:38s} n{d['n']} ev{d['events']} LL {d['log_loss']:.4f} Br {d['brier']:.4f} AUC {d['auc']:.3f} slope {d['calibration_slope']:.2f} {np.round(d['slope_ci95'], 2)} pred {d['mean_predicted']:.3f} obs {d['observed']:.3f}", '' if g is None else f"gain {g['mean']:.4f} t95 [{g['t'][0]:.4f},{g['t'][1]:.4f}]")
            print('   rel', [(x['bin'], x['n'], round(x['predicted'], 2), round(x['observed'], 2)) for x in r[fmt]['out_of_sample'][nm]['reliability']])
            print('   pos', {k: (round(v['predicted'], 3), round(v['observed'], 3), round(v['auc'], 2)) for k, v in r[fmt]['out_of_sample'][nm]['by_position'].items()})
    print('5y', r['five_year_window_sf']); print('udfa', r['undrafted']); print('drift', r['drift'])
