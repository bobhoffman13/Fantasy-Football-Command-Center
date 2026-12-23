"""Claims 2 (real swaps) and 4 (real trades). Own parsing of the raw transactions, own dated 1QB consensus (Superflex trades with a quarterback are valued on
the Superflex page only when it exists). Unit of the intervals: player received x player given x quarter (Poisson weights)."""
from lib1 import *
from a3_age import dyn
I = ids().dropna(subset=['mfl_id']).drop_duplicates('mfl_id').set_index('mfl_id'); CUT = {'QB': (26, 33), 'RB': (24, 26), 'WR': (25, 29), 'TE': (25, 30)}
L = pd.concat([pd.read_parquet(x).assign(year=int(x.split('year=')[1][:4])) for x in glob.glob(f'{M}/league/year=*/*.parquet')]).drop_duplicates(['league_id', 'year'])
T = pd.concat([pd.read_parquet(x).assign(year=int(x.split('year=')[1][:4])) for x in glob.glob(f'{M}/transactions/year=*/*.parquet')], ignore_index=True)
T['league_id'] = T.league_id.astype(int); L['league_id'] = L.league_id.astype(int)
T = T[T.type.eq('TRADE') & T.type_desc.eq('traded_away')].drop_duplicates(['league_id', 'timestamp', 'franchise_id', 'player_id']).merge(L[['league_id', 'year', 'qb_type', 'best_ball', 'franchise_count']], on=['league_id', 'year'], how='left')
T['ts'] = T.timestamp.dt.tz_localize(None); T['tid'] = pd.factorize(T.league_id.astype(str) + '|' + T.timestamp.astype(str) + '|' + [min(a, b) + max(a, b) for a, b in zip(T.franchise_id.astype(str), T.trade_partner.astype(str))])[0]
T = T[(T.best_ball != True) & (T.franchise_count == 12)]; T['sf'] = T.qb_type.eq('2QB/SF'); p = T.player_id.astype(str); T['isp'] = p.str.fullmatch(r'\d+'); T['fut'] = p.str.startswith('FP_'); T['cur'] = p.str.startswith('DP_'); f_ = p.str.extract(r'^FP_(\d+)_(\d+)_(\d+)$'); T['f_y'], T['f_r'] = pd.to_numeric(f_[1]), pd.to_numeric(f_[2])
T['nm'] = [norm(a) + '|' + b if isinstance(a, str) else None for a, b in zip(p.map(I.name), p.map(I.position))]; T['pos'] = p.map(I.position); T['birth'] = pd.to_datetime(p.map(I.birthdate), errors='coerce'); T['age'] = (T.ts - T.birth).dt.days / 365.25; T['dy'] = pd.to_numeric(p.map(I.draft_year), errors='coerce')
e, B, DY = dyn('1qb'); e['key'] = e.nm0; days = np.array(sorted(e.day.unique())); V = e.drop_duplicates(['day', 'key']).pivot(index='day', columns='key', values='ecr').reindex(days); C = {k: j for j, k in enumerate(V.columns)}; E = V.to_numpy(); X = np.nan_to_num(value(E), nan=0.); MK = np.where(np.isfinite(E), market(np.where(np.isfinite(E), E, 1e9), 1.5), 0)
def at(ts, key, how, tab=X):                              # 'before' = last page strictly before the trade day; int = mean of the pages in the 24 days after that many days
    out = np.full(len(ts), np.nan); j = np.array([C.get(k, -1) for k in key]); t = ts.to_numpy('datetime64[D]')
    if how == 'before': i = np.searchsorted(days.astype('datetime64[D]'), t, side='left') - 1; ok = (i >= 0); ok &= (t - days[np.clip(i, 0, None)].astype('datetime64[D]')).astype(int) <= 21; out[ok] = np.where(j[ok] >= 0, tab[i[ok], j[ok]], 0.); return out
    lo, hi = np.searchsorted(days.astype('datetime64[D]'), t + how, side='right'), np.searchsorted(days.astype('datetime64[D]'), t + how + 24, side='right'); c = np.vstack([np.zeros(tab.shape[1]), tab.cumsum(0)])
    ok = hi > lo; out[ok] = np.where(j[ok] >= 0, (c[hi[ok], j[ok]] - c[lo[ok], j[ok]]) / (hi - lo)[ok], 0.); return out
def boot(stat, cl, B_=1000, seed=4):
    rng = np.random.default_rng(seed); fac = [pd.factorize(c)[0] for c in cl]; v = []
    for _ in range(B_):
        w = np.ones(len(fac[0]))
        for q in fac: w = w * rng.poisson(1., q.max() + 1)[q]
        if w.sum() > 0: v.append(stat(w))
    return [float(stat(np.ones(len(fac[0]))))] + [float(z) for z in np.nanpercentile(v, [2.5, 97.5])]
if __name__ == '__main__':
    R = {}; n = T.groupby('tid').agg(n=('isp', 'size'), pl=('isp', 'sum'), fr=('franchise_id', 'nunique'), qb=('pos', lambda s: (s == 'QB').any())); T = T.join(n, on='tid'); R['trades'] = int(T.tid.nunique())
    # ---- one for one, older for younger
    z = T[(T.n == 2) & (T.pl == 2) & (T.fr == 2) & T.pos.isin(SK) & T.age.notna()]; z = z[z.groupby('tid').tid.transform('size') == 2]; z = z[~(z.sf & z.qb)].sort_values(['tid', 'franchise_id']).copy()
    for c, h in (('b', 'before'), ('v0', 0), ('v12', 365), ('v24', 730)): z[c] = at(z.ts, z.nm, h)
    z['m0'], z['m12'] = at(z.ts, z.nm, 0, MK), at(z.ts, z.nm, 365, MK); z['side'] = [('young' if a < CUT[q][0] else 'old' if a >= CUT[q][1] else 'prime') for a, q in zip(z.age, z.pos)]; z['rook'] = z.dy >= z.ts.dt.year - (z.ts.dt.month < 5); z['yr2'] = z.dy >= z.ts.dt.year - (z.ts.dt.month < 5) - 1
    a, b = z.iloc[::2].set_index('tid'), z.iloc[1::2].set_index('tid')
    def swaps(a, b, mask=None):
        y = pd.concat([a[(a.side == 'young') & (b.side == 'old').reindex(a.index)], b[(b.side == 'young') & (a.side == 'old').reindex(b.index)]]); o = pd.concat([b.loc[a.index[(a.side == 'young') & (b.side == 'old')]], a.loc[b.index[(b.side == 'young') & (a.side == 'old')]]]); k = (y.v0 > 0) & (o.v0 > 0) & y.v12.notna(); return y[k], o[k]
    y, o = swaps(a, b); q = y.ts.dt.to_period('Q').astype(str); cl = (y.nm, o.nm); cq = (y.nm, o.nm, q)
    def rep(y, o, c0='v0', c1='v12'):
        k = y[c0].notna().to_numpy() & o[c0].notna().to_numpy() & (o[c0].to_numpy() > 0); y, o = y[k], o[k]
        g = lambda w: (w * (y[c1].to_numpy() - o[c1].to_numpy())).sum() / (w * o[c0].to_numpy()).sum(); d0 = lambda w: (w * (y[c0].to_numpy() - o[c0].to_numpy())).sum() / (w * o[c0].to_numpy()).sum(); ah = lambda w: (w * (y[c1].to_numpy() > o[c1].to_numpy())).sum() / w.sum(); q = y.ts.dt.to_period('Q').astype(str)
        return {'n': len(y), 'young players': int(y.nm.nunique()), 'old players': int(o.nm.nunique()), 'quarters': int(q.nunique()), 'on the day': boot(d0, (y.nm, o.nm)), 'after': boot(g, (y.nm, o.nm)), 'after, quarters resampled too': boot(g, (y.nm, o.nm, q)), 'ahead': boot(ah, (y.nm, o.nm, q))}
    R['old for young, 12 months'] = rep(y, o); R['price of the day before the trade'] = rep(y, o, 'b', 'v12'); R['flatter curve'] = rep(y, o, 'm0', 'm12'); k = ~y.yr2.to_numpy(); R['young side is past his second year'] = rep(y[k], o[k]); k = y.v24.notna().to_numpy(); R['24 months'] = rep(y[k], o[k], 'v0', 'v24')
    g = (y.v12.to_numpy() - o.v12.to_numpy()); tot = g.sum() / o.v0.sum(); top = pd.Series(g, index=y.nm).groupby(level=0).sum().sort_values(ascending=False); k = ~y.nm.isin(top.index[:5]).to_numpy(); R['without the five young players who gained most'] = [tot, float(g[k].sum() / o.v0[k].sum())]; R['by year of trade'] = {int(v): [int((y.ts.dt.year == v).sum()), float(g[(y.ts.dt.year == v).to_numpy()].sum() / o.v0[(y.ts.dt.year == v).to_numpy()].sum())] for v in (2019, 2020, 2021)}
    T.to_pickle(f'{TMP}/T.pkl'); save('a5_swaps', R)
