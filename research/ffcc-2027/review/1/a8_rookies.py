"""Claim 6: rookies against veterans of the same price, mid May to mid May, own matching (veterans within 12%, no smoothing curve, prices only), by class; and the edge of the
pick side in real 'next first for one player' trades with whole draft classes as the unit."""
from a5_trades import *
R = {}
def tab(kind):
    e, B, DY = dyn(kind); d = pd.DatetimeIndex(sorted(e.day.unique())); V = e.pivot(index='day', columns='key', values='ecr').reindex(d); return d, V.columns, V.to_numpy(), DY.reindex(V.columns).to_numpy(float), np.array([k.split('|')[1][:2] for k in V.columns]), dict(zip(V.columns, range(V.shape[1])))
TB = {k: tab(k) for k in ('sf', '1qb')}; EXP = {'sf': 1.33, '1qb': 1.5}
def win(kind, a, b, f): d, K, E_, *_ = TB[kind]; m = (d >= pd.Timestamp(a)) & (d <= pd.Timestamp(b)); return np.nan_to_num(f(E_[m]), nan=0.).mean(0) if m.any() else None
for kind, ys in (('sf', range(2021, 2026)), ('1qb', range(2019, 2026))):
    d, K, E_, dy, pos, C_ = TB[kind]; SC = {'lab scale': value, 'flatter curve of real trades': lambda z: np.where(np.isfinite(z), market(np.where(np.isfinite(z), z, 1e9), EXP[kind]), 0), 'straight line in rank': lambda z: np.clip(200 - np.where(np.isfinite(z), z, 999), 0, None)}; o = {}
    for nm, f in SC.items():
        lr, l24, med, n = [], [], [], []
        for y in ys:
            v0, v1, s0 = win(kind, f'{y}-05-12', f'{y}-05-31', f), win(kind, f'{y + 1}-05-12', f'{y + 1}-05-31', f), win(kind, f'{y}-05-12', f'{y}-05-31', value)
            if v0 is None or v1 is None: lr.append(np.nan); l24.append(np.nan); med.append(np.nan); continue
            r = np.flatnonzero((dy == y) & (v0 > 0)); r = r[np.argsort(-s0[r])][:24]; num = {}
            for q, vet in (('all', (dy < y) & (v0 > 0)), ('y24', (dy < y) & (dy >= y - 3) & (v0 > 0))):
                j = np.flatnonzero(vet); m = np.abs(np.log(s0[j])[None] - np.log(s0[r])[:, None]) <= .12; c = m.sum(1); k = c > 0; g_ = (m @ (v1[j] / v0[j]))[k] / c[k]; num[q] = np.log(v1[r[k]].sum() / (v0[r[k]] * g_).sum())
                if q == 'all': w = [np.mean(v1[r[a]] / v0[r[a]] > v1[j[m[a]]] / v0[j[m[a]]]) for a in np.flatnonzero(k)]; med.append(np.mean(w)); n.append(int(k.sum()))
            lr.append(num['all']); l24.append(num['y24'])
        s = pd.Series(lr, index=ys).dropna(); t = tci(s, logs=True); o[nm] = {'times': t, 'by class': np.exp(s).round(2).to_dict(), 'against year 2 to 4': tci(pd.Series(l24).dropna(), logs=True), 'rookie ahead of a random same-price veteran': float(np.nanmean(med))}
        if nm == 'lab scale' or 'flatter' in nm: x = s.index.to_numpy(float) - 2027; import statsmodels.api as sm; fit = sm.OLS(s.to_numpy(), sm.add_constant(x)).fit(); pr = fit.get_prediction([[1., 0.]]).summary_frame(alpha=.05); o[nm]['trend: per year, p, 2027 with range'] = [float(np.expm1(fit.params[1])), float(fit.pvalues[1]), *[float(np.exp(pr[c].iloc[0])) for c in ('mean', 'obs_ci_lower', 'obs_ci_upper')]]
    R[kind] = o
    # ---- how much does the picture depend on the recipe? tolerance, number of rookies, window, points added (their price of a point), veterans allowed
    pw = points(2019, 2026); ib = ids().dropna(subset=['fantasypros_id', 'gsis_id']); nm2g = {norm(a) + '|' + b: c for a, b, c in zip(ib.name, ib.position, ib.gsis_id)}; rep = {'sf': dict(QB=13.6, RB=7.0, WR=6.5, TE=6.8), '1qb': dict(QB=16.6, RB=7.0, WR=6.5, TE=6.8)}[kind]; lam = {'sf': 12.55, '1qb': 16.05}[kind]; G_ = [nm2g.get(k) for k in K]; res = {}
    pw = pw[pw.week <= 17]; pw = pw.assign(par=pw.pts - pw.pos.map(rep)); par = pw.groupby(['season', 'gsis']).par.sum().clip(lower=0)
    for pts_ in (0, 1):
        for tol in (.06, .12, .2):
            for nr in (12, 24, 36):
                for (a_, b_) in (('05-12', '05-31'), ('06-01', '06-30')):
                    for young in (0, 1):
                        lr = {}
                        for y in ys:
                            v0, v1 = win(kind, f'{y}-{a_}', f'{y}-{b_}', value), win(kind, f'{y + 1}-{a_}', f'{y + 1}-{b_}', value)
                            if v0 is None or v1 is None: continue
                            w1 = v1 + pts_ * lam * np.array([par.get((y, g_), 0.) if g_ else 0. for g_ in G_]); r = np.flatnonzero((dy == y) & (v0 > 0)); r = r[np.argsort(-v0[r])][:nr]; j = np.flatnonzero((dy < y) & (v0 > 0) & ((dy >= y - 3) | (not young))); m = np.abs(np.log(v0[j])[None] - np.log(v0[r])[:, None]) <= tol; c = m.sum(1); k = c > 0
                            lr[y] = np.log(w1[r[k]].sum() / (v0[r[k]] * (m @ (w1[j] / v0[j]))[k] / c[k]).sum())
                        q = pd.Series(lr); f_ = sm.OLS(q.to_numpy(), sm.add_constant(q.index.to_numpy(float) - 2027)).fit(); res[(pts_, tol, nr, a_[:2], young)] = [np.exp(q.mean()), np.exp(q.iloc[-1]), np.exp(f_.params[0]), f_.pvalues[1], np.exp((q.iloc[-1] + f_.params[0]) / 2)]
    d_ = pd.DataFrame(res, index=['average', 'class of 2025', 'trend line 2027', 'p of the trend', 'their recipe for 2027']).T; R[kind]['72 recipes: min, median, max'] = {f'points {"in" if a else "out"}': {c: [float(v) for v in d_.loc[a][c].quantile([0, .5, 1])] for c in d_} for a in (0, 1)}; R[kind]['their recipe nearest (points in, 12%, 24 rookies, May)'] = {f'veterans {"year 2 to 4" if a else "all"}': [float(v) for v in d_.loc[(1, .12, 24, '05', a)]] for a in (0, 1)}
# ---- real trades: next year's first for one player. The pick is followed as the average first-rounder of its class (own simplification), the player as himself
T = pd.read_pickle(f'{TMP}/T.pkl'); g = T[(T.n == 2) & (T.fr == 2) & (T.pl == 1)]; a = g[(g.f_r == 1)].set_index('tid')[['f_y', 'ts', 'sf']]; b = g[g.isp].set_index('tid')[['nm', 'pos', 'v_' if 'v_' in g else 'ts']].drop(columns='ts'); z = a.join(b, how='inner').reset_index(); z = z[z.pos.isin(SK) & ~(z.sf & (z.pos == 'QB'))]; rows = []
d, K, E_, dy, pos, C_ = TB['1qb']; Xv = np.nan_to_num(value(E_), nan=0.)
def mean_at(t, j, days_=24): m = (d > pd.Timestamp(t)) & (d <= pd.Timestamp(t) + pd.Timedelta(days=days_)); return Xv[m][:, j].mean(0) if m.any() else np.nan
first = {}
for y in (2019, 2020, 2021, 2022, 2023):                       # first round of the class: the twelve rookies ranked highest at the end of May of that year
    v = win('1qb', f'{y}-05-12', f'{y}-06-05', value)
    if v is not None: r = np.flatnonzero((dy == y) & (v > 0)); first[y] = r[np.argsort(-v[r])][:12]
for r in z.itertuples():
    if r.f_y not in first or r.nm not in C_: continue
    j = C_[r.nm]; p0 = mean_at(r.ts, j)
    if not p0 > 0: continue
    o_ = {'cls': int(r.f_y), 'nm': r.nm, 'p0': p0, 'gap': int(r.f_y) - (r.ts.year + (r.ts.month > 5))}
    for h in (365, 730): t = r.ts + pd.Timedelta(days=h); o_[f'pick{h}'] = mean_at(t, first[r.f_y]).mean() if t > pd.Timestamp(int(r.f_y), 5, 12) else np.nan; o_[f'pl{h}'] = mean_at(t, j)
    rows.append(o_)
z = pd.DataFrame(rows).dropna(subset=['pick730', 'pl730']); e = lambda x, h=730: (x[f'pick{h}'] - x[f'pl{h}']).sum() / x.p0.sum(); cl = z.groupby('cls').apply(lambda x: pd.Series({'n': len(x), 'edge': e(x)})); big = cl
R['pick side of real first-for-player trades, two years on'] = {'n': len(z), 'players': int(z.nm.nunique()), 'edge': boot(lambda w: (w * (z.pick730 - z.pl730).to_numpy()).sum() / (w * z.p0.to_numpy()).sum(), (z.nm, z.cls)), 'only players resampled': boot(lambda w: (w * (z.pick730 - z.pl730).to_numpy()).sum() / (w * z.p0.to_numpy()).sum(), (z.nm,)), 'by class': cl.round(2).to_dict('index'), 'classes as unit': tci(big.edge), 'player side kept': float(z.pl730.sum() / z.p0.sum())}
save('a8_rookies', R)
