"""Claim 2: young against old at the same dynasty price. Own matching, own age groups (thirds inside a position), and the four artefacts it could be:
regression to the mean, survivorship, curvature of the price scale, choice of pairs (placebo: birth dates shuffled inside a position)."""
from lib1 import *
import sys
def dyn(kind):
    if kind == 'sf': e = pages(['dynasty-op']); e = e[e.day >= '2021-01-01']
    else: e = pages(['dynasty-overall', 'dynasty-offense'], ['do'])
    e = e[e.pos.isin(SK) & e.ecr.notna()][['day', 'id', 'player', 'pos', 'ecr']]
    if kind == '1qb':
        a = pd.read_parquet('/tmp/season/archive2019.parquet'); a = a[(a.page == 'dynasty-overall') & (a.date < e.day.min()) & a.pos.isin(SK)]; e = pd.concat([pd.DataFrame({'day': a.date, 'id': None, 'player': a.player, 'pos': a.pos, 'ecr': a.ecr}), e])
    e['nm'] = [norm(p) + '|' + q for p, q in zip(e.player, e.pos)]; i = ids().dropna(subset=['fantasypros_id']).drop_duplicates('fantasypros_id').set_index('fantasypros_id')
    e['birth'] = pd.to_datetime(e.id.map(i.birthdate), errors='coerce'); e['dy'] = pd.to_numeric(e.id.map(i.draft_year), errors='coerce')
    # one key per person: an id's most common name; ids that share a name and a draft year (+-1) are one person
    k = e.dropna(subset=['id']).groupby('id').agg(nm=('nm', lambda s: s.mode()[0])); e['nm0'] = e.id.map(k.nm).fillna(e.nm); r = e.groupby('nm0').dy.agg(['min', 'max']); clash = set(r.index[r['max'] - r['min'] >= 3]); e['key'] = np.where(e.nm0.isin(clash), e.nm0 + e.dy.fillna(0).astype(int).astype(str), e.nm0)
    b = e.dropna(subset=['birth']).groupby('key').birth.first(); y = e.dropna(subset=['dy']).groupby('key').dy.first(); return e.sort_values('ecr').drop_duplicates(['day', 'key']), b, y
def gain(P0, P1, seen, old, yng, tol=.10):
    """each old player against all young ones whose SEEN price is within tol; weights = price of the old player"""
    o, y = np.flatnonzero(old), np.flatnonzero(yng); m = np.abs(np.log(seen[y])[None] - np.log(seen[o])[:, None]) <= tol; n = m.sum(1); k = n > 0; o, m, n = o[k], m[k], n[k]
    ry, ro = P1[y] / P0[y], P1[o] / P0[o]; return o, (m @ ry) / n - ro, (m * (P1[y][None] / P0[y][None] > ro[:, None])).sum(1) / n
def run(kind, starts, perms=200):
    e, B, DY = dyn(kind); days = np.array(sorted(e.day.unique())); V = e.pivot(index='day', columns='key', values='ecr').reindex(days); K = V.columns; pos = np.array([k.split('|')[1][:2] for k in K]); birth = B.reindex(K).to_numpy('datetime64[D]'); dy = DY.reindex(K).to_numpy(float); E = V.to_numpy()
    scales = {'lab scale': value, 'flatter curve of real trades (R1)': lambda z: market(np.where(np.isfinite(z), z, 1e9), 1.33 if kind == 'sf' else 1.5), 'straight line in rank (200 = 0)': lambda z: np.clip(200 - np.where(np.isfinite(z), z, 999), 0, None)}
    def avg(t, lo, hi, f):                                    # mean value of the pages in the window, off the page = 0
        i = (days > np.datetime64(t + pd.Timedelta(days=lo))) & (days <= np.datetime64(t + pd.Timedelta(days=hi))); return np.nan_to_num(f(E[i]), nan=0.).mean(0) if i.any() else None
    rows, rng, null, cells = [], np.random.default_rng(3), [], []
    for t in starts:
        seen = avg(t, -28, 0, value)
        if seen is None: continue
        age = (np.datetime64(t, 'D') - birth).astype(float) / 365.25; top = np.zeros(len(K), bool); top[np.argsort(-seen)[:150]] = True; top &= np.isfinite(age) & (seen > 0) & ~((dy > t.year) | ((dy == t.year) & (t.month < 5)))
        def groups(a, q=top):
            o, y = np.zeros(len(K), bool), np.zeros(len(K), bool)
            for p in SK: j = np.flatnonzero(q & (pos == p)); lo, hi = np.quantile(a[j], [1 / 3, 2 / 3]); y[j], o[j] = a[j] <= lo, a[j] >= hi
            return o, y
        r = {'year': t.year - (t.month < 3), 'start': t}
        for nm, f in scales.items():
            p0, p1 = avg(t, 0, 24, f), avg(t, 365, 389, f)
            if p1 is None: break
            ok = p0 > 0; o, y = groups(age); i, g, w = gain(p0 + 1e-9, p1, seen + 1e-9, o & ok, y & ok); r[nm] = np.average(g, weights=p0[i]); r['ahead|' + nm] = w.mean()
            if nm == 'lab scale':
                r['n_old'] = len(i); vet = top & (np.where(t.month >= 5, t.year, t.year - 1) - dy >= 2); o2, y2 = groups(age, vet); i, g, w = gain(p0 + 1e-9, p1, seen + 1e-9, o2 & ok, y2 & ok); r['without first- and second-year players'] = np.average(g, weights=p0[i]); r['ahead|vets'] = w.mean()
                gone = p1 == 0; i, g, w = gain(p0 + 1e-9, p1, seen + 1e-9, o & ok & ~gone, y & ok & ~gone); r['only players still listed a year later'] = np.average(g, weights=p0[i]); r['gone_old'], r['gone_young'] = gone[o & ok].mean(), gone[y & ok].mean()
                q0, q1 = avg(t, 90, 114, f), avg(t, 455, 479, f)
                if q1 is not None and q0 is not None: k = q0 > 0; i, g, w = gain(q0 + 1e-9, q1, seen + 1e-9, o & k, y & k); r['paired on day 0, measured from day 90 to 455'] = np.average(g, weights=q0[i])
                cells.append((len(rows), p0, p1, seen, age, top, ok))
        else: rows.append(r)
    d = pd.DataFrame(rows); out = {'starts': len(d), 'pairs_old_players': int(d.n_old.sum())}
    for c in d.columns:
        if c in ('year', 'start', 'n_old'): continue
        out[c] = tci(d.groupby('year')[c].mean().dropna()) if not c.startswith(('ahead', 'gone')) else round(float(d[c].mean()), 3)
    real = d.groupby('year')['lab scale'].mean().mean()
    for _ in range(perms):                                                # placebo: every player gets the birth date of another ranked player of his position, for good
        pb = birth.copy()
        for p in SK: j = np.flatnonzero((pos == p) & np.isfinite((np.datetime64('2021-01-01') - birth).astype(float)) & (np.nanmin(E, axis=0) <= 160)); pb[j] = birth[rng.permutation(j)]
        g_ = []
        for (n, p0, p1, seen, _, top, ok) in cells:
            t = d.start[n]; a = (np.datetime64(t, 'D') - pb).astype(float) / 365.25; o, y = np.zeros(len(K), bool), np.zeros(len(K), bool)
            for p in SK: j = np.flatnonzero(top & (pos == p) & np.isfinite(a)); lo, hi = np.quantile(a[j], [1 / 3, 2 / 3]); y[j], o[j] = a[j] <= lo, a[j] >= hi
            i, g, w = gain(p0 + 1e-9, p1, seen + 1e-9, o & ok, y & ok); g_.append(np.average(g, weights=p0[i]))
        null.append(pd.Series(g_).groupby(d.year.to_numpy()).mean().mean())
    out['placebo'] = {'mean': np.mean(null), 'sd': np.std(null), 'max': np.max(null), 'share_at_least_as_big': (np.sum(np.array(null) >= real) + 1) / (perms + 1)}; out['by_year'] = d.groupby('year')['lab scale'].mean().round(2).to_dict(); return out
if __name__ == '__main__':
    st = lambda y0, y1: [pd.Timestamp(y, m, 1) for y in range(y0, y1 + 1) for m in (3, 6, 9, 12)]
    save('a3_age', {'sf': run('sf', st(2021, 2025)), '1qb': run('1qb', st(2019, 2025))})
