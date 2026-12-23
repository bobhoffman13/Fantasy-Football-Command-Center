"""Step 3. What does the side giving the single best asset really receive? Player-only trades, oriented by asset COUNT, never by value. -> results/premium.json"""
import json
import numpy as np, pandas as pd
import common as c

a = pd.read_parquet(c.TMP / 'assets.parquet'); w = pd.read_parquet(c.TMP / 'trades.parquet'); DP = lambda r: 10376 * np.exp(-.02343 * r)
TIERS = [(1, 6), (7, 12), (13, 24), (25, 48), (49, 96), (97, 180)]
w = w[w.kind.eq('players only') & w.snap.notna()]; a = a[a.trade_id.isin(w.trade_id)].copy(); w = w.set_index('trade_id')


def sides(curve):
    """per trade: value of side 0 and 1, best asset (rank, pid, side) under a one-asset curve."""
    x = a.assign(v=curve(a.r.to_numpy())); g = x.pivot_table(index='trade_id', columns='side', values='v', aggfunc='sum'); g.columns = ['v0', 'v1']; b = x.sort_values('r').drop_duplicates('trade_id').set_index('trade_id')
    s = x.sort_values('r').drop_duplicates(['trade_id', 'side']).pivot(index='trade_id', columns='side', values='pid'); r = x.pivot_table(index='trade_id', columns='side', values='r', aggfunc='min')
    return w.join(g).join(b[['r', 'pid', 'side']].add_prefix('best_')).join(s.rename(columns={0: 'pid0', 1: 'pid1'})).join(r.rename(columns={0: 'r0', 1: 'r1'}))


def shape_rows(d, few=1, many=2):
    """Rows of a few-for-many trade seen from the few side: few value, many value, star rank and id."""
    x = d[(d.n0 == few) & (d.n1 == many)]; y = d[(d.n1 == few) & (d.n0 == many)]
    f0 = pd.DataFrame({'few': x.v0, 'many': x.v1, 'r': x.r0, 'star': x.pid0, 'rm': x.r1, 'day': x.day, 'lg': x.league_id}); f1 = pd.DataFrame({'few': y.v1, 'many': y.v0, 'r': y.r1, 'star': y.pid1, 'rm': y.r0, 'day': y.day, 'lg': y.league_id}); return pd.concat([f0, f1])


def summary(z, B=300):
    lr = np.log(z.many / z.few).to_numpy(); st = lambda W: np.exp(c.wquantile(lr, .5, W)[0]); ci = c.multiway_ci(st, [z.star, z.day.dt.to_period('M')], B); q = np.exp(c.wquantile(lr, [.1, .25, .5, .75, .9]))
    return {'n': len(z), 'stars': int(z.star.nunique()), 'effectiveStars': c.n_eff(z.star), 'median': q[2], 'ci': ci.tolist(), 'q10': q[0], 'q25': q[1], 'q75': q[3], 'q90': q[4], 'meanLog': float(lr.mean()), 'sdLog': float(lr.std())}


def balance_steepness(sf, C0=12., x=None):
    """Steepness a of ((rank + C0) / (1 + C0)) ^ -a at which the median few-for-many trade (2-1, 3-1, 3-2) has equal sides."""
    from scipy.optimize import brentq
    def off(q):
        d = sides(lambda r: ((np.asarray(r, float) + C0) / (1 + C0)) ** -q); d = d[d.sf.eq(sf) & ~d.best_ball]; z = pd.concat([shape_rows(d, *s) for s in ((1, 2), (1, 3), (2, 3))]); return np.median(np.log(z.many / z.few)), z
    q = brentq(lambda y: off(y)[0], .3, 4, xtol=1e-3); z = off(q)[1]; rng = np.random.default_rng(3); L = pd.factorize(z.lg)[0]; dq = (off(q + .05)[0] - off(q - .05)[0]) / .1; se = np.std([c.wquantile(np.log(z.many / z.few), .5, rng.poisson(1, L.max() + 1)[L])[0] for _ in range(300)]); return {'c': C0, 'a': q, 'se': abs(se / dq), 'n': len(z)}


def main():
    out = {'_meta': {'label': 'REAL', 'ratio': 'summed value of the many side / value of the few side on the day before the trade', 'orientation': 'by number of players, not by value', 'intervals': 'multiway bootstrap over star player and month'}}
    for fmt in ('superflex', 'oneqb'):
        bal = balance_steepness(fmt == 'superflex'); print(fmt, 'balanced steepness', bal); mk = lambda r: ((np.asarray(r, float) + bal['c']) / (1 + bal['c'])) ** -bal['a']; o = out[fmt] = {'balancedSteepness': bal}
        for nm, cv in (('dynastyProcessCurve', DP), ('marketCurve', mk)):
            d = sides(cv); d = d[(d.sf if fmt == 'superflex' else ~d.sf) & ~d.best_ball]; q = o[nm] = {'shapes': {}, 'twoForOneByStarRank': {}, 'threeForOneByStarRank': {}}
            for sh in ((1, 2), (1, 3), (1, 4), (2, 3), (2, 4)): z = shape_rows(d, *sh); q['shapes'][f'{sh[1]} for {sh[0]}'] = summary(z) if len(z) > 40 else {'n': len(z)}
            one = d[(d.n0 == 1) & (d.n1 == 1)]; lr = np.log(one.v1 / one.v0); q['oneForOne'] = {'n': len(one), 'sdLog': float(lr.std()), 'medianLargerOverSmaller': float(np.exp(np.median(np.abs(lr)))), 'q75LargerOverSmaller': float(np.exp(np.quantile(np.abs(lr), .75))), 'q90LargerOverSmaller': float(np.exp(np.quantile(np.abs(lr), .9)))}
            for key, m in (('twoForOneByStarRank', 2), ('threeForOneByStarRank', 3)):
                z = shape_rows(d, 1, m)
                for lo, hi in TIERS:
                    y = z[z.r.between(lo, hi + .999)]; q[key][f'{lo}-{hi}'] = summary(y) if len(y) >= 40 else {'n': len(y)}
            # orientation artefact: the same 2-for-1 trades, three ways to call one side "the star side"
            z = shape_rows(d, 1, 2); z['lr'] = np.log(z.many / z.few); al = d.v0.gt(0) & d.v1.gt(0); big = np.log(np.maximum(d.v0, d.v1) / np.minimum(d.v0, d.v1))[al]; star = z[z.r < z.rm]
            rng = np.random.default_rng(1); s1 = float(np.log(one.v1 / one.v0).std()); mu = float(z.lr.mean()); share = np.exp(z.few.map(np.log)) ; bestpiece = DP(z.rm) / z.many if nm == 'dynastyProcessCurve' else mk(z.rm) / z.many
            sim = []                                                        # a market with the measured average ratio and only noise around it: what would the value-based orientation report?
            for _ in range(40): e = mu + rng.normal(0, z.lr.std(), len(z)); best = np.exp(e) * bestpiece.to_numpy() < 1; sim.append(np.median(e[best]))
            q['orientation'] = {'allTrades_largerOverSmaller': float(np.exp(big.median())), 'twoForOne_byCount': float(np.exp(z.lr.median())), 'twoForOne_onlyIfSingleIsBestAsset': float(np.exp(star.lr.median())), 'twoForOne_onlyIfSingleSideWorthMore': float(np.exp(z.lr[z.lr < 0].median())),
                                'shareWhereSingleIsBestAsset': float((z.r < z.rm).mean()), 'simulatedArtefact_singleIsBestAsset': float(np.exp(np.mean(sim))), 'n': len(z)}
            # how much of the inequality is the crowd disagreeing with experts about a PLAYER (repeats across leagues), how much is the single deal
            u = pd.concat([pd.DataFrame({'p': one.pid0, 'lr': lr, 'm': one.day.dt.to_period('Q'), 'lg': one.league_id}), pd.DataFrame({'p': one.pid1, 'lr': -lr, 'm': one.day.dt.to_period('Q'), 'lg': one.league_id})]); g = u.groupby(['p', 'm']).lr.agg(['sum', 'size', lambda x: (x ** 2).sum()]); g.columns = ['s', 'n', 'ss']; g = g[g.n > 1]
            cov = float((g.s ** 2 - g.ss).sum() / (g.n * (g.n - 1)).sum()); q['varianceShares'] = {'total': float(lr.var()), 'perPlayerQuarterCovariance': cov, 'shareFromPlayers': float(2 * cov / lr.var()), 'playerQuartersWithRepeats': len(g)}
        for nm in ('dynastyProcessCurve', 'marketCurve'):
            q = o[nm]; f_ = lambda z: f"{z['median']:.2f} [{z['ci'][0]:.2f},{z['ci'][1]:.2f}] n={z['n']}" if 'median' in z else f"n={z['n']}"
            print(fmt, nm, 'shapes', {k: f_(z) for k, z in q['shapes'].items()}); print('   2for1', {k: f_(z) for k, z in q['twoForOneByStarRank'].items()}); print('   3for1', {k: f_(z) for k, z in q['threeForOneByStarRank'].items()}); print('   1for1', c.clean_json(q['oneForOne']), 'orientation', c.clean_json(q['orientation']), 'var', c.clean_json(q['varianceShares']))
    c.save('premium.json', out)


if __name__ == '__main__':
    main()
