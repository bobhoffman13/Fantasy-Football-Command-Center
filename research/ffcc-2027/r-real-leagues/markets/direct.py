"""Step 10. A check that needs no price curve and no model: the median consensus rank of the player paid for each kind of pick in one-for-one trades. -> results/direct.json"""
import json
import numpy as np, pandas as pd
import common as c, balance as bl


def single_best(A, W, steep):
    """Many-for-one trades of players in which the single player is also the best asset by consensus: what the trade desk sees. Pieces summed / single."""
    out = {}
    for key, name, f_ in (('superflex', 'superflex', W.sf), ('oneqb', 'oneQb', ~W.sf)):
        for m in (2, 3):
            k = W[f_ & W.kind.eq('players only') & W.snap.notna() & ~W.best_ball & (np.minimum(W.n0, W.n1) == 1) & (np.maximum(W.n0, W.n1) == m)]; z = A[A.trade_id.isin(k.trade_id)].copy(); one = k.set_index('trade_id').n0.eq(1); z['single'] = z.side.to_numpy() == np.where(z.trade_id.map(one), 0, 1); s = z[z.single].set_index('trade_id'); q = z[~z.single]; best = q.groupby('trade_id').r.min(); ids = s.index[s.r < best.reindex(s.index)]
            if len(ids) < 30: continue
            for sc, fn in (('consensusValue', bl.dp), ('marketPrice', lambda r, a=steep[key]: ((np.asarray(r, float) + 12) / 13) ** -a)):
                x = np.log(pd.Series(fn(q.r), q.index).groupby(q.trade_id).sum().reindex(ids).to_numpy() / fn(s.r.reindex(ids))); ci = c.multiway_ci(lambda w, x=x: c.wquantile(x, .5, w)[0], [s.pid.reindex(ids), s.league_id.reindex(ids)], 300); out.setdefault(name, {}).setdefault(f'{m} for 1', {'n': len(ids)})[sc] = {'median': float(np.exp(np.median(x))), 'ci': np.exp(ci).tolist(), 'q25': float(np.exp(np.quantile(x, .25))), 'q75': float(np.exp(np.quantile(x, .75)))}
    return out

GROUPS = [('1.01', 1, 1), ('1.02-1.03', 2, 3), ('1.04-1.06', 4, 6), ('1.07-1.09', 7, 9), ('1.10-1.12', 10, 12), ('2.01-2.06', 13, 18), ('2.07-2.12', 19, 24), ('round 3', 25, 36), ('round 4', 37, 48)]


def one_for_one(a, w, eq):
    k = w[(w.n0 == 1) & (w.n1 == 1) & ~w.best_ball]; z = a.assign(req=eq)[a.trade_id.isin(k.trade_id)]; p, q = z[z.cls.eq('player')], z[~z.cls.eq('player')]; m = q[['trade_id', 'cls', 'ov', 'pick_round', 'sf', 'req', 'league_id']].merge(p[['trade_id', 'r', 'pid', 'pos']], on='trade_id'); out = {}
    for sf, key in ((True, 'superflex'), (False, 'oneqb')):
        o = out[key] = {}
        for nm, s in [(g, m.cls.eq('rookie') & m.ov.between(lo, hi)) for g, lo, hi in GROUPS] + [(f"next year's round {r}", m.cls.eq('future') & m.pick_round.eq(r)) for r in (1, 2, 3, 4)]:
            x = m[s & m.sf.eq(sf)]
            if len(x) < 25: o[nm] = {'n': len(x)}; continue
            f = lambda W, x=x: c.wquantile(x.r.to_numpy(), .5, W)[0]; o[nm] = {'n': len(x), 'medianRankOfPlayer': float(x.r.median()), 'ci': c.multiway_ci(f, [x.pid, x.league_id], 300).tolist(), 'q25': float(x.r.quantile(.25)), 'q75': float(x.r.quantile(.75)), 'modelRank': float(x.req.median())}
    return out


if __name__ == '__main__':
    a, w = bl.load(); names, X = bl.design(a); M = json.loads((c.RESULTS / 'balance.json').read_text()); steep, mid = M['_meta']['steepness'], M['averageLabelOfAPlayer']; th = np.load(c.TMP / 'theta.npy'); eq = 13 * np.exp(-(X @ th - np.where(a.sf, mid['superflex'], mid['oneqb'])) / np.where(a.sf, steep['superflex'], steep['oneqb'])) - 12
    out = {'_meta': {'label': 'REAL', 'modelRank': 'balance.py for the same trades, so the two columns should agree'}, 'oneForOne': one_for_one(a, w, eq), 'whenTheSingleIsTheBestAsset': single_best(pd.read_parquet(c.TMP / 'assets.parquet'), pd.read_parquet(c.TMP / 'trades.parquet'), steep)}; print(json.dumps(out['whenTheSingleIsTheBestAsset'])); c.save('direct.json', out); [print(f, g, {x: (round(y, 1) if isinstance(y, float) else [round(q, 1) for q in y] if isinstance(y, list) else y) for x, y in v.items()}) for f, o in out['oneForOne'].items() for g, v in o.items() if v['n'] > 24]
