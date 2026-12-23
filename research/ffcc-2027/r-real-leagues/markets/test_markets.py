"""Tests for the logic that can break silently: leakage, orientation, price fit, slot recovery, exported files.
Run: python -W ignore research/ffcc-2027/r-real-leagues/markets/test_markets.py   (or with pytest). Synthetic data unless a test says otherwise."""
import json, pathlib, re, sys
import numpy as np, pandas as pd
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import common as c, balance as bl, outcomes as oc, winners as wn


def synthetic_trades(n=6000, noise=.35, a=1.333, effects=(.2, .4), seed=1):
    """Two-for-one and one-for-one deals whose TRUE prices match within 10 percent; the consensus rank sees each player with noise."""
    rng = np.random.default_rng(seed); rows, t = [], 0
    true = lambda r, z, e: -a * np.log((r + 12) / 13) + z @ np.array(effects) + e
    while t < n:
        k = int(rng.integers(1, 3)); r1 = rng.integers(1, 200, 400); z1 = rng.random((400, 2)) < .2; p1 = np.exp(true(r1, z1, rng.normal(0, noise, 400))); r2 = rng.integers(1, 300, (400, k)); z2 = rng.random((400, k, 2)) < .2; p2 = np.exp(true(r2, z2, rng.normal(0, noise, (400, k)))).sum(1)
        i = np.argsort(p2); j = i[np.clip(np.searchsorted(p2[i], p1), 0, 399)]; ok = np.abs(np.log(p1 / p2[j])) < .1; used = set()
        for x in np.flatnonzero(ok):
            if j[x] in used or t >= n: continue
            used.add(j[x]); s = int(rng.integers(2)); rows.append((t, s, r1[x], *z1[x], 1)); rows += [(t, 1 - s, r2[j[x], q], *z2[j[x], q], k) for q in range(k)]; t += 1
    return pd.DataFrame(rows, columns=['t', 'side', 'r', 'qb', 'te', 'k'])


def test_fit_recovers_known_effects():
    d = synthetic_trades(); b = -1.333 * np.log((d.r.to_numpy() + 12) / 13); th = bl.fit(b, d[['qb', 'te']].to_numpy(float), d.t.to_numpy(), d.side.to_numpy(), int(d.t.max()) + 1); assert np.allclose(th, [.2, .4], atol=.06), th


def test_star_orientation_is_an_artefact_and_count_orientation_is_not():
    d = synthetic_trades(9000, effects=(0., 0.)); d['v'] = ((d.r + 12) / 13) ** -1.333; g = d.groupby(['t', 'side']).agg(v=('v', 'sum'), n=('v', 'size'), best=('r', 'min')).reset_index(); one, two = g[g.n.eq(1)], g[g.n.eq(2)]; m = one.merge(two, on='t', suffixes=('1', '2')); lr = np.log(m.v2 / m.v1)
    by_count, by_star = np.exp(lr.median()), np.exp(lr[m.best1 < m.best2].median()); assert by_star < by_count * .97, (by_count, by_star)
    larger = np.exp(np.abs(lr)).median(); assert larger > 1.15, larger                                   # 'larger over smaller' is above 1 although every deal is fair


def test_no_consensus_from_the_trade_day_or_later():
    """REAL data: the snapshot used for a trade is always older than the trade day."""
    ts = pd.Series(pd.date_range('2019-02-10', '2021-05-20', freq='9D')); s = pd.Series(pd.to_datetime(np.asarray(c.snap_known(ts, 'one'))), ts.index); k = s.notna(); assert k.mean() > .9 and (s[k] < ts[k].dt.normalize()).all() and ((ts[k] - s[k]).dt.days <= 22).all()
    w = pd.read_parquet(c.TMP / 'trades.parquet'); q = w[w.snap.notna()]; assert (pd.to_datetime(q.snap) < q.day).all()


def test_rank_and_price_are_inverse():
    r = np.array([1., 10, 60, 200]); assert np.allclose(bl.rank_eq(-1.333 * np.log((r + 12) / 13), 1.333), r); assert (np.diff(bl.dp(r)) < 0).all()


def test_pick_types_do_not_overlap_and_no_label_uses_a_rank():
    """REAL data: every asset has exactly one level; shuffling the ranks changes no label."""
    a, _ = bl.load(); names, X = bl.design(a); lev = [i for i, n in enumerate(names) if re.match(r'slot 1.01|next year round [1-4] |next year round 5', n)]; pk = ~a.cls.eq('player').to_numpy(); assert (X[pk][:, lev].sum(1) == 1).mean() > .999 and (X[~pk][:, lev].sum(1) == 0).all()
    b = a.copy(); rk = b.ranked.to_numpy(); b.loc[rk, 'r'] = np.random.default_rng(0).permutation(b.r.to_numpy()[rk]); assert np.array_equal(bl.design(b)[1], X)


def test_future_pick_slot_is_recovered():
    order = [f'{i:04d}' for i in np.random.default_rng(3).permutation(np.arange(1, 13))]; own = {(q, s): order[s - 1] for q in (1, 2) for s in range(1, 13)}; s3 = order.index('0003') + 1; own[(1, s3)] = '0007'
    d = pd.DataFrame([{'league_id': 1, 'year': 2020, 'startup': False, 'round': q, 'pick': s, 'franchise_id': f} for (q, s), f in own.items()]); tr = pd.DataFrame([{'league_id': 1, 'kind': 'future', 'ts': pd.Timestamp('2019-10-01'), 'pick_season': 2020., 'pick_round': 1., 'pick_orig': '0003', 'giver': '0003', 'receiver': '0007', 'pick_slot': np.nan, 'year': 2019}])
    a = pd.DataFrame({'cls': ['future'], 'league_id': [1], 'pick_season': [2020.]}); keep = c.rl.trades; c.rl.trades = lambda: tr
    try: R, agree, n = oc.resolve_future(a, d)
    finally: c.rl.trades = keep
    assert R[(1, 2020, '0003')] == (s3, 1.0) and agree == 1.0 and n == 1


def test_slope_and_orientation():
    x = np.random.default_rng(1).normal(size=4000); assert abs(wn.slope(x, .5 * x, np.ones(4000)) - .5) < 1e-9
    d = pd.read_parquet(c.TMP / 'real.parquet'); assert abs(d.x.mean()) < 4 * d.x.std() / np.sqrt(len(d))          # REAL: sides carry no information about value


def test_interval_covers_clustered_data():
    """Rows that repeat 50 times must not shrink the interval."""
    rng = np.random.default_rng(2); z = rng.normal(size=60); x = np.repeat(z, 50); lo, hi = c.multiway_ci(lambda w: (w * x).sum() / w.sum(), [np.repeat(np.arange(60), 50)], 400); assert hi - lo > 2.6 * z.std() / np.sqrt(60)


def test_exports():
    P, M = (json.loads((c.RESULTS / f).read_text()) for f in ('pick_prices.json', 'market_params.json'))
    for f in ('superflex', 'oneQb'):
        for k in ('janToMar', 'last4WeeksBeforeNflDraft', 'afterNflDraft'):
            v = [x[k]['consensusValue'] for x in P[f]['knownSlot']]; assert len(v) == 48 and (np.diff(v) <= 0).all(); assert all(x[k]['consensusValueRange'][0] <= x[k]['consensusValue'] <= x[k]['consensusValueRange'][1] for x in P[f]['knownSlot'])
        for r in '1234': assert all(z['consensusValueCi'][0] <= z['consensusValue'] <= z['consensusValueCi'][1] for z in P[f]['nextYear'][r])
    assert all(z['ci'][0] <= z['share'] <= z['ci'][1] for z in M['shrinkage']['survives'].values()) and M['_meta']['evidence'] == 'REAL'
    for p in c.RESULTS.glob('*.json'): t = p.read_text(); assert 'NaN' not in t and 'Infinity' not in t and not re.search(r'franchise_id|league_id|"000\d"', t), p.name


if __name__ == '__main__':
    bad = 0
    for n, f in list(globals().items()):
        if n.startswith('test_'):
            try: f(); print('ok  ', n)
            except Exception as e: bad += 1; print('FAIL', n, type(e).__name__, str(e)[:300])
    sys.exit(bad > 0)
