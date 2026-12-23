"""S8: when we act only on the biggest disagreements with the consensus, how much of the promised gain arrives? (REAL, plus one SYNTHETIC check)

Usage: python3 -W ignore s8_selection.py     -> results/s8_selection.json   (after s1_models.py and s5_preseason.py, about 5 seconds)

Everything here uses predictions made before the outcome was known (walk forward). survived = realised gain / promised gain of the k most extreme cases.
"""
import numpy as np, pandas as pd
from common import *

KS = (3, 5, 10, 15, 30)


def arrived(d, pred, real, group, year, ks=KS):
    """For the k largest predictions of every group: average promised and realised gain, one number per year."""
    out, r = {}, d.groupby(group)[pred].rank(ascending=False, method='first')
    for k in ks:
        z = d[r <= k].groupby(year)[[pred, real]].mean()
        s = season_t(z[real].to_numpy())
        out[k] = {'promised': float(z[pred].mean()), 'realised': s, 'survived': float(z[real].mean() / z[pred].mean()) if abs(z[pred].mean()) > 1e-9 else None}
    return out


def slope(d, pred, real, year):
    """Right multiplier for the prediction (regression through the origin), one per year."""
    z = pd.DataFrame({'y': d[year], 'a': d[pred] * d[real], 'b': d[pred] ** 2}).groupby('y').sum()
    return {**season_t((z.a / z.b).to_numpy()), 'pooled': float(z.a.sum() / z.b.sum())}


def main():
    out = {'_meta': {'evidence': 'REAL, out of sample', 'interval': 't interval, one number per (league) year', 'reading': 'survived 0.4 = of a promised gain of 10, 4 arrived'}, 'dynasty': {}, 'redraft': {}}
    p = lambda n, r: print(f'  {n:58s} slope {r["multiplier"]["est"]:+.2f} [{r["multiplier"]["ci95"][0]:+.2f},{r["multiplier"]["ci95"][1]:+.2f}] | ' + ' | '.join(f'{s} top{k}: {v["promised"]:+.2f} -> {v["realised"]["est"]:+.2f} ({v["survived"]:.2f})' for s in ('buy', 'sell') for k, v in r[s].items() if k in (3, 10, 30)))
    for kind in ('dsf', 'oneqb'):
        for h in (6, 12):
            q = pd.read_parquet(f'{TMP}/s1_oos_{kind}_{h}.parquet')
            q = q[q.v >= 500]
            print('==', kind, h, 'months, log change against same-priced players')
            for m in ('age and position table', 'linear: everything', 'gradient boosting: everything'):
                q['p'], q['r'] = q['m_' + m], q[f'y_{h}']
                q['pn'], q['rn'] = -q.p, -q.r
                r = {'multiplier': slope(q, 'p', 'r', 'ly'), 'buy': arrived(q, 'p', 'r', 'month', 'ly'), 'sell': arrived(q, 'pn', 'rn', 'month', 'ly')}
                out['dynasty'][f'{kind} {h}m {m}'] = r
                p(m, r)
    x = pd.read_parquet(f'{TMP}/s5_oos.parquet')
    x = x[x.season.between(2020, 2025) & (x.gp >= 4) & x.own.notna()].copy()
    print('== redraft, points per game against the consensus curve')
    for c in ('own', 'own_tree'):
        d = x.assign(p=x[c] - x.c, r=x.ppg - x.c)
        for v in ('p', 'r'):
            d[v] -= d.groupby(['season', 'pos'])[v].transform('mean')
        d['pn'], d['rn'] = -d.p, -d.r
        r = {'multiplier': slope(d, 'p', 'r', 'season'), 'buy': arrived(d, 'p', 'r', 'season', 'season'), 'sell': arrived(d, 'pn', 'rn', 'season', 'season')}
        out['redraft'][c] = r
        p('own projection, ' + ('linear' if c == 'own' else 'trees'), r)
    # SYNTHETIC: the same thing in a world where the truth is known. 180 players, true edge sd .42, estimate = edge + noise so that the right multiplier is .15
    rng, w = np.random.default_rng(1), .15
    t = rng.normal(0, .42, (4000, 180))
    e = t + rng.normal(0, .42 * np.sqrt(1 / w - 1), t.shape)
    top = np.argsort(-e, axis=1)[:, :10]
    a, b = np.take_along_axis(e, top, 1).mean(), np.take_along_axis(t, top, 1).mean()
    out['synthetic_check'] = {'evidence': 'SYNTHETIC', 'promised_top10': float(a), 'arrived_top10': float(b), 'survived': float(b / a), 'after_multiplying_by_w': float(w * a), 'w': w}
    print('synthetic', {k: round(v, 3) for k, v in out['synthetic_check'].items() if not isinstance(v, str)})
    save('s8_selection.json', out)


if __name__ == '__main__':
    main()
