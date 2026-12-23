"""Claim 7. (a) how much weight does a disagreement with the consensus deserve, season by season, for their model and for two simpler 'opinions' built from raw data;
(b) own trade search: random 12-team Superflex leagues, trades of equal consensus value, best of N by the own projection, then the points really scored."""
from lib1 import *
F = json.load(open('/tmp/d-trades/real_points.json'))['formats']; S_ = F['half PPR, one season']['seasons']; R = {}
def slopes(d):                                                # d: season, x = own - consensus, y = actual - consensus
    w = lambda z: float((z.x * z.y).sum() / (z.x ** 2).sum()); by = d.groupby('season').apply(w); rng = np.random.default_rng(1); ss = d.season.unique(); g = {s: z for s, z in d.groupby('season')}
    b = [w(pd.concat([g[s].sample(frac=1, replace=True, random_state=int(rng.integers(1 << 31))) for s in rng.choice(ss, len(ss))])) for _ in range(400)]; return {'weight': w(d), 'ci seasons and players': np.percentile(b, [2.5, 97.5]).tolist(), 'seasons as unit': tci(by), 'by season': by.round(2).to_dict(), 'n': len(d)}
a = pd.concat([pd.DataFrame({'season': s['season'], 'pos': s['pos'], 'cons': s['cons'], 'own': s['own'], 'tree': s['tree'], 'real': s['real']}) for s in S_]); m = a.assign(x=a.own - a.cons, y=a.real - a.cons)
c_ = lambda z: z.assign(x=z.x - z.groupby(['season', 'pos']).x.transform('mean'), y=z.y - z.groupby(['season', 'pos']).y.transform('mean')); R['their linear model'] = slopes(m); R['their linear model, ranking only (position and season means taken out)'] = slopes(c_(m)); R['their linear model without 2026'] = slopes(m[m.season < 2026])['weight']
# simple opinions from raw data: last season's points per game; last season's points above what his August rank promised
g = games(); P = points(2018, 2026); pp = P.groupby(['gsis', 'season']).pts.agg(['mean', 'size']).query('size >= 6')['mean']; i = ids().dropna(subset=['fantasypros_id', 'gsis_id']).drop_duplicates('fantasypros_id').set_index('fantasypros_id').gsis_id; e = pages(['redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te', 'redraft-offense'], ['rp']); rows = []
for y in range(2020, 2027):
    k = g[g.season == y].gameday.min(); z = e[(e.day < k) & (e.day > k - pd.Timedelta(days=30))]
    if z.empty: continue
    z = z[z.day == z.day.max()].sort_values('ecr').drop_duplicates('id'); z = z.assign(season=y, rk=z.groupby('pos').cumcount() + 1, gs=z.id.map(i)); z = z[z.rk <= z.pos.map({'QB': 32, 'RB': 60, 'WR': 72, 'TE': 24})]; z['y0'] = [pp.get((h, y)) for h in z.gs]; z['l1'] = [pp.get((h, y - 1)) for h in z.gs]; rows.append(z[['season', 'pos', 'rk', 'y0', 'l1', 'gs']])
z = pd.concat(rows).dropna(subset=['y0']); out = []
for y in z.season.unique():
    tr = z[z.season != y]; t = z[z.season == y].copy(); t['cons'] = 0.
    for p in SK: c = np.polyfit(np.log(tr[tr.pos == p].rk + 3), tr[tr.pos == p].y0, 1); t.loc[t.pos == p, 'cons'] = np.polyval(c, np.log(t[t.pos == p].rk + 3))
    out.append(t)
z = pd.concat(out).dropna(subset=['l1']); R["opinion 'last season again'"] = slopes(z.assign(x=z.l1 - z.cons, y=z.y0 - z.cons)); R["opinion 'last season again', ranking only"] = slopes(c_(z.assign(x=z.l1 - z.cons, y=z.y0 - z.cons)))['weight']
# ---- (b) search
rng = np.random.default_rng(12); ROST = 15; REP = {'QB': 14., 'RB': 8., 'WR': 8., 'TE': 7.}
def lineup(px, y, pos):                                       # px, y: trades x roster; pos: codes, -1 = empty
    tot = np.zeros(len(px)); rest = np.where(pos >= 0, px, -1e9)
    def take(mask, k):
        nonlocal rest, tot
        b = np.where(mask, rest, -1e9); o = np.argpartition(-b, k - 1, axis=1)[:, :k]; ok = np.take_along_axis(b, o, 1) > -1e8; tot += np.where(ok, np.take_along_axis(y, o, 1), 0).sum(1); np.put_along_axis(rest, o, np.where(ok, -1e9, np.take_along_axis(rest, o, 1)), 1)
    for c, k in ((0, 1), (1, 2), (2, 3), (3, 1)): take(pos == c, k)
    take(pos >= 1, 2); take(pos >= 0, 1); return tot
res = []
for s in S_:
    if s['season'] < 2020: continue
    pos = np.array([SK.index(p) for p in s['pos']]); C, O, Y = (np.array(s[k], float) for k in ('cons', 'own', 'real')); K_ = .24 * O + .76 * C; val = np.maximum(C - np.array([REP[p] for p in s['pos']]), .3) ** 1.3
    for lg in range(8):
        order = np.argsort(-(val * np.exp(rng.normal(0, .15, len(val)))))[:12 * ROST - 3]; teams = [[] for _ in range(12)]
        for k, j in enumerate(order): r, c = divmod(k, 12); teams[c if r % 2 == 0 else 11 - c].append(j)
        me = teams[0]; L = max(map(len, teams)) + 1; N = 260000; give = np.full((N, L + 1), -1)
        A = np.array(me); pr = rng.integers(1, 12, N); ng, nr = rng.integers(1, 3, N), rng.integers(1, 3, N); ros = np.full((N, len(A) + 2), -1); ros[:, :len(A)] = A; gi = np.argsort(rng.random((N, len(A))), 1)[:, :2]; vg = val[A[gi[:, 0]]] + np.where(ng == 2, val[A[gi[:, 1]]], 0); vr = np.zeros(N); r = np.arange(N); ros[r, gi[:, 0]] = -1; two = ng == 2; ros[r[two], gi[two, 1]] = -1
        ln = np.array([len(t) for t in teams]); TM = np.full((12, ln.max()), -1)
        for q, t in enumerate(teams): TM[q, :len(t)] = t
        i1 = (rng.random(N) * ln[pr]).astype(int); i2 = (i1 + 1 + (rng.random(N) * (ln[pr] - 1)).astype(int)) % ln[pr]; ros[:, len(A)] = TM[pr, i1]; vr += val[ros[:, len(A)]]; t2 = nr == 2; ros[t2, len(A) + 1] = TM[pr[t2], i2[t2]]; vr += np.where(t2, val[TM[pr, i2]], 0)
        ok = np.abs(np.log(vr / vg)) < .05; ros = ros[ok][:10000]
        if len(ros) < 1000: continue
        q = np.where(ros >= 0, pos[ros], -1); sc = lambda v, yv: lineup(np.where(ros >= 0, v[ros], 0), np.where(ros >= 0, yv[ros], 0), q); b0 = lambda v, yv: lineup(v[A][None], yv[A][None], pos[A][None])[0]
        for nm, v in (('own', O), ('24%', K_), ('consensus', C)):
            pro, act = sc(v, v) - b0(v, v), sc(v, Y) - b0(v, Y)
            for n in (100, 1000, len(ros)): j = np.argmax(pro[:n]); res.append((s['season'], lg, nm, {100: 100, 1000: 1000}.get(n, 10000), pro[j], act[j]))
d = pd.DataFrame(res, columns=['season', 'lg', 'by', 'n', 'promised', 'arrived']); by = d.groupby(['by', 'n', 'season'])[['promised', 'arrived']].mean(); R['search'] = {f'{b}, best of {n}': {'promised': float(x.promised.mean()), 'arrived': tci(x.arrived)} for (b, n), x in by.groupby(level=[0, 1])}; w = d[d.n == d.n.max()].pivot_table(index=['season', 'lg'], columns='by', values='arrived'); R['24% minus own, arrived'] = tci((w['24%'] - w['own']).groupby(level=0).mean())
save('a9_curse', R)
