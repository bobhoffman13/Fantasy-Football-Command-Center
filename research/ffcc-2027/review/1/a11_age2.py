"""Claim 2, what the price table leaves out: (a) 2026 as a season nobody could tune on (June to mid December), (b) the points the older player scores meanwhile."""
from a3_age import *
P = points(2019, 2026); P = P[P.week <= 17]; REP = {'sf': dict(QB=13.6, RB=7.0, WR=6.5, TE=6.8), '1qb': dict(QB=16.6, RB=7.0, WR=6.5, TE=6.8)}; I_ = ids().dropna(subset=['gsis_id']); G = {norm(a) + '|' + b: c for a, b, c in zip(I_.name, I_.position, I_.gsis_id)}; R = {}
for kind, ys in (('sf', range(2021, 2027)), ('1qb', range(2019, 2027))):
    e, B, DY = dyn(kind); days = pd.DatetimeIndex(sorted(e.day.unique())); V = e.pivot(index='day', columns='key', values='ecr').reindex(days); K = V.columns; pos = np.array([k.split('|')[1][:2] for k in K]); birth = B.reindex(K).to_numpy('datetime64[D]'); dy = DY.reindex(K).to_numpy(float); E = V.to_numpy(); g = [G.get(k) for k in K]
    q = P.assign(a=(P.pts - P.pos.map(REP[kind])).clip(lower=0)); par = q.groupby(['season', 'gsis']).agg(a=('a', 'sum'), pts=('pts', 'sum')); rows = []
    def avg(a, b): m = (days >= pd.Timestamp(a)) & (days <= pd.Timestamp(b)); return np.nan_to_num(value(E[m]), nan=0.).mean(0) if m.any() else None
    for y in ys:
        s, p0, p1, p12 = avg(f'{y}-05-20', f'{y}-06-05'), avg(f'{y}-06-06', f'{y}-06-30'), avg(f'{y}-12-01', f'{y}-12-20'), avg(f'{y + 1}-06-06', f'{y + 1}-06-30')
        if s is None or p0 is None or p1 is None: continue
        age = (np.datetime64(f'{y}-06-01') - birth).astype(float) / 365.25; top = np.zeros(len(K), bool); top[np.argsort(-s)[:150]] = True; top &= np.isfinite(age) & (s > 0) & (p0 > 0)
        for nm, extra in (('all', np.ones(len(K), bool)), ('past the second year', dy <= y - 2)):
            t = top & extra; o, yg = np.zeros(len(K), bool), np.zeros(len(K), bool)
            for p in SK: j = np.flatnonzero(t & (pos == p)); lo, hi = np.quantile(age[j], [1 / 3, 2 / 3]); yg[j], o[j] = age[j] <= lo, age[j] >= hi
            r = {'year': y, 'who': nm}; i, gn, w = gain(p0, p1, s, o, yg); r['June to December'] = np.average(gn, weights=p0[i])
            if p12 is not None and y < 2026: i, gn, w = gain(p0, p12, s, o, yg); r['twelve months'] = np.average(gn, weights=p0[i])
            for c in ('a', 'pts'):
                v = np.array([par[c].get((y, h), 0.) if h else 0. for h in g]); oo, yy = np.flatnonzero(o), np.flatnonzero(yg); m = np.abs(np.log(s[yy])[None] - np.log(s[oo])[:, None]) <= .10; k = m.sum(1) > 0; r[f'season {"points above replacement" if c == "a" else "points"}, old minus young'] = np.mean(v[oo[k]] - (m[k] @ v[yy]) / m[k].sum(1))
            rows.append(r)
    d = pd.DataFrame(rows); R[kind] = {w: {c: {**tci(x[x.year < 2026].set_index('year')[c].dropna()), '2026': round(float(x[x.year == 2026][c].iloc[0]), 3) if c != 'twelve months' else None} for c in d.columns[2:]} for w, x in d.groupby('who')}
save('a11_age2', R)
