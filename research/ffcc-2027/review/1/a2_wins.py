"""Where do differences in wins come from? Second route: persistence between odd and even weeks, a schedule lottery, and the preseason roster. Plus the play-off number of the audit."""
from lib1 import *
from a1_lineups import load, avail, allplay, I, W
R = {}; S = pd.concat([pd.read_parquet(x).assign(year=int(x.split('year=')[1][:4])) for x in glob.glob(f'{M}/standings/year=*/*.parquet')])
S['lg'], S['fr'] = S.league_id.astype(int), S.franchise_id.astype(int); g_ = S.h2h_wins + S.h2h_losses + S.h2h_ties; S['w'] = (S.h2h_wins + .5 * S.h2h_ties) / g_; R['h2h_games'] = g_.value_counts().head(3).to_dict()
def dm(s): return s - s.groupby(level=0).transform('mean')
def curve():
    e = pages(['redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te'], ['rp']); g = games(); p = points(2021, 2025, rec=1., passtd=6., te=.5); i = ids().dropna(subset=['fantasypros_id', 'gsis_id']).drop_duplicates('fantasypros_id').set_index('fantasypros_id').gsis_id; o = []
    for y in range(2021, 2026):
        k = g[g.season == y].gameday.min(); z = e[(e.day < k) & (e.day > k - pd.Timedelta(days=30))]; z = z[z.day == z.day.max()].sort_values('ecr').drop_duplicates('id'); z['rk'] = z.groupby('pos').cumcount() + 1; z['g'] = z.id.map(i); t = p[(p.season == y) & (p.week <= 13)].groupby('gsis').pts.sum() / 13; z['ppw'] = z.g.map(t).fillna(0); o.append(z[z.rk <= 90])
    z = pd.concat(o); return {q: np.polyfit(np.log(x.rk + 3), x.ppw, 1) for q, x in z.groupby('pos')}
C = curve()
for y in (2019, 2020):
    t = pd.read_parquet(f'{TMP}/tw_{y}.parquet').sort_values(['lg', 'week', 'fr']); A = t.A.to_numpy().reshape(-1, 12); t['ap'] = allplay(A, A).reshape(-1); s = t.groupby(['lg', 'fr']).agg(A=('A', 'mean'), ap=('ap', 'mean')); s['o'] = t[t.week % 2 == 1].groupby(['lg', 'fr']).ap.mean(); s['e'] = t[t.week % 2 == 0].groupby(['lg', 'fr']).ap.mean()
    s = s.join(S[S.year == y].set_index(['lg', 'fr']).w, how='inner').dropna()
    if y == 2020:                                                                # preseason roster by expert ranks, own curve
        e = pages(['redraft-offense'], ['rp']); e = e[(e.day <= '2020-09-10')]; e = e[e.day == e.day.max()].sort_values('ecr').drop_duplicates('id'); e['rk'] = e.groupby('pos').cumcount() + 1; w1 = pd.read_parquet(f'{TMP}/w1_2020.parquet'); w1['rk'] = w1.fp.map(e.set_index('id').rk).fillna(150)
        w1['v'] = [max(np.polyval(C[p], np.log(r + 3)), 0) for p, r in zip(w1.pos, w1.rk)]; w1 = w1.sort_values('v', ascending=False); n = w1.groupby(['lg', 'fr', 'pos']).st.transform('sum'); w1['k'] = w1.groupby(['lg', 'fr', 'pos']).cumcount(); s['pre'] = w1[w1.k < n].groupby(['lg', 'fr']).v.sum()
        x = pd.read_parquet(f'{TMP}/tw_2020.parquet'); x['own'] = x.A - x.experts_inside_position; s['own'] = x.groupby(['lg', 'fr']).own.mean()
    s = dm(s).dropna(); vw = (s.w ** 2).sum(); c = (s.A * s.ap).sum() / (s.A ** 2).sum(); lg = pd.factorize(s.index.get_level_values(0))[0]; nl = lg.max() + 1; rng = np.random.default_rng(2)
    rows = {'schedule (wins minus all-play)': (s.w - s.ap) * s.w, 'persistent team strength (odd x even weeks)': s.o * s.e}
    if y == 2020: rows |= {'line-up choices against experts inside a position': c * s.own * s.w}
    o = {}
    for k, v in rows.items():
        a, b = np.bincount(lg, v, nl), np.bincount(lg, s.w ** 2, nl); q = rng.multinomial(nl, np.ones(nl) / nl, 1000); o[k] = [a.sum() / b.sum(), *np.percentile((q @ a) / (q @ b), [2.5, 97.5])]
    o['week-to-week luck in the points (rest)'] = 1 - o['schedule (wins minus all-play)'][0] - o['persistent team strength (odd x even weeks)'][0]
    if y == 2020: o['preseason roster: r2 with wins / with points'] = [np.corrcoef(s.pre, s.w)[0, 1] ** 2, np.corrcoef(s.pre, s.A)[0, 1] ** 2]
    R[f'split_{y}'] = {'teams': len(s), **o}
# ---- play-offs: teams outside the first six when week w is about to be played, real scores, random schedules (own code)
def rr(rng):
    p = rng.permutation(12); out = []
    for w in range(13):
        if w == 11: p = rng.permutation(12)
        q = np.r_[p[0], np.roll(p[1:], w % 11)]; out.append(np.c_[q[:6], q[6:][::-1]])
    return out
rng = np.random.default_rng(5); told, made, tied = np.zeros(14), np.zeros(14), [0, 0]; perl = []
for y in (2019, 2020):
    t = pd.read_parquet(f'{TMP}/tw_{y}.parquet').sort_values(['lg', 'week', 'fr']); A = t.A.to_numpy().reshape(-1, 13, 12)
    for a in A:
        l0 = [0, 0]
        for _ in range(4):
            win = np.zeros((14, 12)); pf = np.zeros((14, 12))
            for w, m in enumerate(rr(rng)):
                win[w + 1], pf[w + 1] = win[w], pf[w] + a[w]; d = a[w][m[:, 0]] - a[w][m[:, 1]]; win[w + 1][m[:, 0]] += (d > 0) + .5 * (d == 0); win[w + 1][m[:, 1]] += (d < 0) + .5 * (d == 0)
            rk = lambda w: (-(win[w] * 1e5 + pf[w])).argsort().argsort(); fin = rk(13) < 6
            for w in range(8, 14):
                r = rk(w - 1); out = r >= 6; told[w] += out.sum(); made[w] += (out & fin).sum(); l0[0] += out.sum(); l0[1] += (out & fin).sum(); cut = win[w - 1][r == 5][0]; ti = out & (win[w - 1] == cut); tied[0] += ti.sum(); tied[1] += (ti & fin).sum()
        perl.append(l0)
R['playoffs'] = {'leagues': len(perl), 'told_all': float(made.sum() / told.sum()), 'by_week': {w: float(made[w] / told[w]) for w in range(8, 14)}, 'level_on_wins_with_last_seed': tied[1] / tied[0]}
save('a2_wins', R)
