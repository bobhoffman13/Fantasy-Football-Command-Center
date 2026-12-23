"""Claim 3: same dynasty price in August, who scores more? The favourite = the player ranked higher on the redraft OVERALL page (no curve, no replacement table needed for same-position pairs)."""
from lib1 import *
G = games(); P = points(2020, 2026); i = ids().dropna(subset=['fantasypros_id', 'gsis_id']).drop_duplicates('fantasypros_id').set_index('fantasypros_id').gsis_id; REP = {'sf': dict(QB=13.6, RB=7.0, WR=6.5, TE=6.8), '1qb': dict(QB=16.6, RB=7.0, WR=6.5, TE=6.8)}
e = pages(['dynasty-op', 'dynasty-overall', 'dynasty-offense', 'redraft-op', 'redraft-overall', 'redraft-offense']); e = e[e.pos.isin(SK)]; R = {}
def snap(pg, types, k, back=30): z = e[e.page_type.isin(pg) & e.ecr_type.isin(types) & (e.day < k) & (e.day > k - pd.Timedelta(days=back))]; return z[z.day == z.day.max()].sort_values('ecr').drop_duplicates('id').set_index('id') if len(z) else None
for fmt, dy, rd, ys in (('sf', (['dynasty-op'], ['dsf']), (['redraft-op'], ['rsf']), range(2021, 2027)), ('1qb', (['dynasty-overall', 'dynasty-offense'], ['do']), (['redraft-overall', 'redraft-offense'], ['ro']), range(2020, 2027))):
    rows = []
    for y in ys:
        k = G[G.season == y].gameday.min(); a, b = snap(*dy, k), snap(*rd, k)
        if a is None or b is None: rows.append({'year': y, 'missing': True}); continue
        x = a.head(150).copy(); x['g'] = x.index.map(i); x['rr'] = b.ecr.reindex(x.index).fillna(400); q = P[(P.season == y) & (P.week <= (16 if y == 2020 else 17))]; q = q.assign(v=np.maximum(q.pts - q.pos.map(REP[fmt]), 0), n=q.pts - q.pos.map(REP[fmt])); t = q.groupby('g' if 'g' in q else 'gsis').agg(pts=('pts', 'sum'), v=('v', 'sum'), n=('n', 'sum'))
        for c in t: x[c] = x.g.map(t[c]).fillna(0)
        x['n'] = x.n.clip(lower=0); E_, r, ps = x.ecr.to_numpy(), x.rr.to_numpy(), x.pos.to_numpy(); A, B = np.triu_indices(len(x), 1); m = np.abs(E_[A] - E_[B]) <= np.log(1.05) / .02343; A, B = A[m], B[m]; f, u = np.where(r[A] < r[B], A, B), np.where(r[A] < r[B], B, A); m = r[A] != r[B]; f, u = f[m], u[m]
        w = lambda c, s: float(np.mean((x[c].to_numpy()[f[s]] > x[c].to_numpy()[u[s]]) + .5 * (x[c].to_numpy()[f[s]] == x[c].to_numpy()[u[s]]))); al, same = np.ones(len(f), bool), ps[f] == ps[u]; gap = np.log((r[u] + 10) / (r[f] + 10)); big = gap >= np.quantile(gap, .61); up = E_[f] <= E_[u]
        rows.append({'year': y, 'pairs': len(f), 'all, points above replacement, best ball': w('v', al), 'all, season total above replacement': w('n', al), 'same position, points': w('pts', same), 'n_same': int(same.sum()), 'gap in the top 39%': w('n', big), 'gap below that': w('n', ~big), 'extra points': float((x.n.to_numpy()[f] - x.n.to_numpy()[u]).mean()), 'day': str(b.day.iloc[0].date())})
    d = pd.DataFrame(rows); print(d.round(3).to_string()); h = d[d.year < 2026].dropna(subset=['pairs'])
    R[fmt] = {c: tci(h[c] - (.5 if 'extra' not in c else 0)) for c in h.columns if c not in ('year', 'pairs', 'n_same', 'day', 'missing')} | {'pairs': int(h.pairs.sum()), '2026': d[d.year == 2026][[c for c in d.columns if 'above' in c or 'same position' in c]].iloc[0].to_dict()}
save('a4_redraft', R)
