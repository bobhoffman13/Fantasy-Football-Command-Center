"""REAL winner's curse for resale value: swaps of equal price chosen by a private opinion, judged by the consensus price 12 months later.

Usage: python -W ignore research/ffcc-2027/d-trades/real_resale.py  (after real_panel.py) -> results/curse_real_resale.json
An owner holds 18 random players of the top 220 and may swap any of them for any other player within 15% of the price. He takes the swap with the best promised
gain among the first N. Opinions: own ranking from three years of production; age (average price change of the position and age group, earlier dates only);
momentum (price change of the last three months); its opposite. Everything fitted uses only outcomes known on the day. Unit of the interval: calendar years.
"""
import json, os, pathlib
import numpy as np, pandas as pd
TMP = pathlib.Path(os.environ.get('FFCC_TRADES_TMP', '/tmp/d-trades')); HERE = pathlib.Path(__file__).resolve().parent; rng = np.random.default_rng(5)
P = pd.read_parquet(TMP / 'real_panel.parquet'); P = P[(P.seen > 150)].copy(); P['date'] = pd.to_datetime(P.date); NS = [1, 10, 100, 1000]; res = {'_meta': {'label': 'REAL', 'price': 'expert consensus (FantasyPros via DynastyProcess), mean of the last three snapshots; outcome = the same 12 months later, players who fell off the list count 0', 'unit': 'value points a year later (the best player is about 10,400, a middle first-round pick about 3,000), after taking out the average drift of the market', 'interval': '95%, calendar years resampled', 'reliability': 'share of the promised difference that comes true (slope through zero, fitted on all years; "used" = only from earlier years)'}}
bands = [0, 22.5, 24, 25.5, 27, 28.5, 30, 32, 60]
for page, D in P.groupby('page'):
    D = D.dropna(subset=['later', 'seen']).copy(); D['band'] = pd.cut(D.age.fillna(26), bands, labels=False); D['ret'] = D.groupby('date').later.transform('sum') / D.groupby('date').seen.transform('sum'); D['rel'] = D.later / D.seen / D.ret - 1
    D['production_t'] = (D.production / D.seen - 1).clip(-1, 2); D['mom_t'] = np.where(D.past > 0, D.seen / D.past.replace(0, np.nan) - 1, 0.5); D['mom_t'] = D.mom_t.fillna(0).clip(-.6, 1); D['dip_t'] = -D.mom_t; D['age_t'] = np.nan; dates = np.sort(D.date.unique())
    for d in dates:                                            # age table from outcomes already known on that day
        h = D[D.date <= d - np.timedelta64(365, 'D')]
        if h.date.nunique() < 3: continue
        g = h.groupby(['pos', 'band']).apply(lambda x: pd.Series({'n': len(x), 'm': np.average(x.rel, weights=x.seen)}), include_groups=False); g['s'] = g.m * g.n / (g.n + 25); m = D.date == d; D.loc[m, 'age_t'] = [g.s.get((p, b), 0) for p, b in zip(D.pos[m], D.band[m])]
    ag = json.loads((HERE.parent / 'shared/params/aging.json').read_text())['pos']; keep = lambda p, a: (lambda c: float(np.interp(a, [int(q) for q in c], list(c.values()))))(ag[p].get('valueRetentionMean') or ag[p]['valueRetention'])
    D['curve_t'] = [keep(p, a if a == a else 26) for p, a in zip(D.pos, D.age)]; D['curve_t'] = D.curve_t / D.groupby('date').curve_t.transform('mean') - 1      # workstream B's ageing curve, fitted on these same years: flattered
    w = lambda x, c: x[c] - np.average(x[c], weights=x.seen)
    def k(x, c):
        a = np.concatenate([(w(q, c) * q.seen).to_numpy() for _, q in x.groupby('date')]); b = np.concatenate([(w(q, 'rel') * q.seen).to_numpy() for _, q in x.groupby('date')]); return float((a * b).sum() / (a ** 2).sum())
    out = {'dates': len(dates), 'rows': len(D), 'averageKept': round(float(D.later.sum() / D.seen.sum()), 3), 'opinions': {}}; teams = [(d, D[D.date == d].reset_index(drop=True)) for d in dates]
    for name, c in {'own ranking from production': 'production_t', 'age group': 'age_t', 'ageing curve of workstream B (same years, flattered)': 'curve_t', 'momentum (rose in the last 3 months)': 'mom_t', 'buy the dip': 'dip_t'}.items():
        U = D.dropna(subset=[c]); yrs = np.sort(U.year.unique()); G = {y: U[U.year == y] for y in yrs}; bk = [k(pd.concat([G[y].assign(date=G[y].date.astype(str) + f'_{i}') for i, y in enumerate(rng.choice(yrs, len(yrs)))]), c) for _ in range(200)]
        o = {'reliability': [round(k(U, c), 3), round(float(np.quantile(bk, .025)), 3), round(float(np.quantile(bk, .975)), 3)], 'reliabilityByPosition': {p: round(k(U[U.pos == p], c), 3) for p in ['QB', 'RB', 'WR', 'TE']}, 'years': len(yrs)}; runs = []
        for d, T in teams:
            if T[c].isna().any(): continue
            h = U[U.date <= d - np.timedelta64(365, 'D')]; used = max(0.0, k(h, c)) if h.date.nunique() >= 3 else None; pr, tl, rel = T.seen.to_numpy(), w(T, c).to_numpy(), w(T, 'rel').to_numpy(); yr = int(T.year.iloc[0])
            for _ in range(60):
                own = rng.choice(len(T), 18, replace=False); is_own = np.zeros(len(T), bool); is_own[own] = True; a, b = np.meshgrid(own, np.where(~is_own)[0], indexing='ij'); a, b = a.ravel(), b.ravel(); ok = np.abs(np.log(pr[a] / pr[b])) <= np.log(1.15); a, b = a[ok], b[ok]; o1 = rng.permutation(len(a)); a, b = a[o1], b[o1]
                eq = pr[b] - pr[a]; prom = tl[b] * pr[b] - tl[a] * pr[a] + eq; real = (1 + rel[b]) * pr[b] - (1 + rel[a]) * pr[a]
                for N in NS:
                    if len(a) < N and N > 10 and len(a) < N / 4: continue
                    i = int(np.argmax(prom[:N])); runs.append((yr, N, 'as promised', prom[i], real[i]))
                    if used is not None: q = used * (prom - eq) + eq; j = int(np.argmax(q[:N])); runs.append((yr, N, 'corrected with the share measured before', q[j], real[j]))
        R = pd.DataFrame(runs, columns=['year', 'N', 'method', 'promised', 'real']); o['bestOfN'] = {}
        for (m, N), g in R.groupby(['method', 'N']):
            y = g.groupby('year').real.mean(); b = [y.iloc[rng.integers(0, len(y), len(y))].mean() for _ in range(1000)]; o['bestOfN'].setdefault(m, {})[int(N)] = {'promised': round(float(g.promised.mean())), 'real': round(float(g.real.mean())), 'realCI': [round(float(np.quantile(b, q))) for q in (.025, .975)], 'badForOwner': round(float((g.real < 0).mean()), 3), 'years': int(len(y))}
        out['opinions'][name] = o; print(page, name, 'k', o['reliability'], o['reliabilityByPosition']); [print('   ', m, N, v) for m, x in o['bestOfN'].items() for N, v in x.items() if N in (1, 100, 1000)]
    res[{'sf': 'Superflex', 'oneqb': '1QB'}.get(page, page)] = out
(HERE / 'results' / 'curse_real_resale.json').write_text(json.dumps(res, indent=1))
