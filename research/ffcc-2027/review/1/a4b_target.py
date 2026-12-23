"""Claim 3, target check. The report counts points only in weeks in which the player 'would have been started'. Does that rule itself lean on the redraft ranks, and does the answer change?
Same pairs, four targets: (1) every week, points; (2) every week, above replacement; (3) weeks started by form only (mean of his last six games, first weeks: every ranked player starts); (4) points per game played;
(5) the report's rule: weeks in which ITS forecast (which starts from the redraft rank) is above replacement, read from its cache."""
from lib1 import *
G = games(); P = points(2019, 2026); i = ids().dropna(subset=['fantasypros_id', 'gsis_id']).drop_duplicates('fantasypros_id').set_index('fantasypros_id').gsis_id; REP = {'sf': dict(QB=13.6, RB=7.0, WR=6.5, TE=6.8), '1qb': dict(QB=16.6, RB=7.0, WR=6.5, TE=6.8)}
e = pages(['dynasty-op', 'dynasty-overall', 'dynasty-offense', 'redraft-op', 'redraft-overall', 'redraft-offense']); e = e[e.pos.isin(SK)]; P = P.sort_values(['gsis', 'season', 'week']); P['form'] = P.groupby('gsis').pts.transform(lambda s: s.shift().rolling(6, min_periods=2).mean()); R = {}
FC = pd.read_parquet('/tmp/b-valuation/panel.parquet', columns=['gsis_id', 'season', 'week', 'fc', 'available']).rename(columns={'gsis_id': 'gsis'}); P = P.merge(FC, on=['gsis', 'season', 'week'], how='left')
def snap(pg, types, k): z = e[e.page_type.isin(pg) & e.ecr_type.isin(types) & (e.day < k) & (e.day > k - pd.Timedelta(days=30))]; return z[z.day == z.day.max()].sort_values('ecr').drop_duplicates('id').set_index('id') if len(z) else None
for f, dy, rd, ys in (('sf', (['dynasty-op'], ['dsf']), (['redraft-op'], ['rsf']), range(2021, 2027)), ('1qb', (['dynasty-overall', 'dynasty-offense'], ['do']), (['redraft-overall', 'redraft-offense'], ['ro']), range(2020, 2027))):
    rows = []
    for y in ys:
        k = G[G.season == y].gameday.min(); a, b = snap(*dy, k), snap(*rd, k)
        if a is None or b is None: continue
        x = a.head(150).copy(); x['g'] = x.index.map(i); x['rr'] = b.ecr.reindex(x.index).fillna(400); q = P[(P.season == y) & (P.week <= (16 if y == 2020 else 17))].copy(); q['r'] = q.pos.map(REP[f]); q['d'] = q.pts - q.r; q['s'] = np.where((q.form >= q.r) | q.form.isna(), q.d, 0); q['z'] = np.where(q.fc >= q.r, q.d, 0); t = q.groupby('gsis').agg(own=('z', lambda v: max(v.sum(), 0)), pts=('pts', 'sum'), par=('d', lambda v: max(v.sum(), 0)), st=('s', lambda v: max(v.sum(), 0)), ppg=('pts', 'mean'), n=('pts', 'size'))
        for c in t: x[c] = x.g.map(t[c]).fillna(0)
        E_, r, ps = x.ecr.to_numpy(), x.rr.to_numpy(), x.pos.to_numpy(); A, B = np.triu_indices(len(x), 1); m = (np.abs(E_[A] - E_[B]) <= np.log(1.05) / .02343) & (r[A] != r[B]); A, B = A[m], B[m]; fv, un = np.where(r[A] < r[B], A, B), np.where(r[A] < r[B], B, A); same = ps[fv] == ps[un]; o = {'year': y}
        for nm, c in (('every week, above replacement', 'par'), ('weeks started by form, above replacement', 'st'), ('weeks started by the report rule', 'own'), ('points', 'pts'), ('points per game played', 'ppg')):
            v = x[c].to_numpy(); w = (v[fv] > v[un]) + .5 * (v[fv] == v[un]); o[nm] = w.mean() - .5; o[nm + ', same position'] = w[same].mean() - .5
        rows.append(o)
    d = pd.DataFrame(rows).set_index('year'); R[f] = {c: {**tci(d.loc[d.index < 2026, c]), '2026': round(float(d.loc[2026, c]), 3)} for c in d}
save('a4b_target', R)
