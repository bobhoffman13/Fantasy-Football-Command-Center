"""PART 3 (REAL + arithmetic). Quarterback scarcity by format, the true size of the TE premium, and what counting it twice costs."""
from cohorts import *
from replacement import fill

BONUS = (0, .25, .5, .75, 1.0, 1.5)


def realise(F, seasons=(2020, 2025)):
    """Season value above replacement for one format (same rule as cohorts.realised) plus the replacement levels used."""
    d = load(); d = d[d.available & d.season.between(*seasons)].copy(); te = d.pos == 'TE'; R = level_table(d, F).groupby('pos').repl.mean(); d['p'] = d.pts + np.where(te, F['tep'] * d.rec, 0); d['q'] = d.fc + np.where(te, F['tep'] * d.fc_rec, 0); r = d.pos.map(R)
    d['y'] = np.where(d.q >= r, d.p - r, 0.0); return d.groupby(['gsis_id', 'season']).y.sum().clip(lower=0), R.to_dict()


def attach(c, Y, name):
    for h in (1, 2, 3): yr = c['first'] + h - 1; c[f'{name}{h}'] = np.where(yr <= LAST_FULL, Y.reindex(pd.MultiIndex.from_arrays([c.gsis_id, yr])).fillna(0).to_numpy(), np.nan)
    c[name] = c[[f'{name}{h}' for h in (1, 2, 3)]].mean(axis=1); return c


def price_curve(x, y):
    """Expected yearly value above replacement for a given price (Poisson regression, quadratic in log price): the exchange rate between points and price."""
    from sklearn.linear_model import PoissonRegressor
    lv = lambda v: np.column_stack([np.log(np.maximum(v, 30)) - 7, (np.log(np.maximum(v, 30)) - 7) ** 2]); m = PoissonRegressor(alpha=1e-4, max_iter=1000).fit(lv(x), y); g = np.geomspace(60, 30000, 400); return g, np.maximum.accumulate(m.predict(lv(g)))


def multiplier(c, name, tiers=((1, 6), (7, 12), (13, 24))):
    """How many times his price would an RB/WR have to cost to return what this tight end tier returns?"""
    rw = c[c.pos.isin(['RB', 'WR']) & c[name].notna()]; g, e = price_curve(rw.m_sf.to_numpy(), rw[name].to_numpy()); out = {}
    for a, b in tiers: t = c[(c.pos == 'TE') & c.terank.between(a, b) & c[name].notna()]; out[f'TE{a}-{b}'] = np.interp(t[name].mean(), e, g) / t.m_sf.mean()
    return out


def main():
    rng = np.random.default_rng(6); base = dict(n=12, QB=1, RB=2, WR=3, TE=1, FLEX=2, SF=1); out = {'quarterback': {}, 'tePremium': {}, 'doubleCounting': {}}
    # quarterbacks: points above replacement by preseason rank, 1QB versus Superflex, same scoring
    for nm, F in (('oneqb12', {**base, 'SF': 0, 'tep': 0}), ('sf12', {**base, 'tep': 0}), ('sf10', {**base, 'n': 10, 'tep': 0}), ('sf14', {**base, 'n': 14, 'tep': 0})):
        Y, R = realise(F); d = load(); d = d[(d.week == 1) & (d.season <= LAST_FULL) & d.prank.notna()] if False else load().query('season>=2020 and season<=2025').drop_duplicates(['gsis_id', 'season']); d = d[d.prank.notna()]; d['y'] = Y.reindex(pd.MultiIndex.from_arrays([d.gsis_id, d.season])).fillna(0).to_numpy()
        tot = d.groupby(['season', 'pos']).y.sum().unstack().pipe(lambda z: z.div(z.sum(1), axis=0)); band = lambda p, a, b: round(float(d[(d.pos == p) & d.prank.between(a, b)].groupby('season').y.mean().mean()), 1)
        out['quarterback'][nm] = {'replacementPpg': {p: round(float(v), 2) for p, v in R.items()}, 'shareOfLeagueValue': {p: round(float(v), 3) for p, v in tot.mean().items()}, 'seasonValueByPreseasonRank': {p: {f'{a}-{b}': band(p, a, b) for a, b in ((1, 6), (7, 12), (13, 18), (19, 24), (25, 32))} for p in POS}}
        print(nm, out['quarterback'][nm])
    q1, q2 = out['quarterback']['oneqb12']['seasonValueByPreseasonRank']['QB'], out['quarterback']['sf12']['seasonValueByPreseasonRank']['QB']; out['quarterback']['superflexMinus1qb'] = {k: round(q2[k] - q1[k], 1) for k in q1}
    # tight ends: points and price
    c = pd.read_parquet('/tmp/b-valuation/cohorts.parquet'); c['terank'] = c[c.pos == 'TE'].groupby('cohort').m_sf.rank(ascending=False); levels = {}
    for b in BONUS: Y, levels[b] = realise({**base, 'tep': b}); c = attach(c, Y, f'b{b}_')
    m0 = multiplier(c, 'b0_'); seasons = c['first'].unique(); boots = {b: [] for b in BONUS}
    for _ in range(300):
        s = pd.concat([c[c['first'] == k] for k in rng.choice(seasons, len(seasons))]); z = multiplier(s, 'b0_')
        for b in BONUS[1:]: q = multiplier(s, f'b{b}_'); boots[b].append([q[k] / z[k] for k in z])
    for b in BONUS:
        te = c[(c.pos == 'TE') & c.terank.le(24)]; gain = {f'TE{a}-{z}': round(float((te[te.terank.between(a, z)][f'b{b}_'] - te[te.terank.between(a, z)]['b0_']).mean()), 1) for a, z in ((1, 6), (7, 12), (13, 24))}; m = multiplier(c, f'b{b}_'); ci = np.percentile(np.array(boots[b]), [2.5, 97.5], axis=0) if b else None
        out['tePremium'][str(b)] = {'replacementPpg': {p: round(float(v), 2) for p, v in levels[b].items()}, 'seasonValueGain': gain, 'priceMultiplier': {k: round(m[k] / m0[k], 2) for k in m}, 'ci': {k: [round(float(ci[0][i]), 2), round(float(ci[1][i]), 2)] for i, k in enumerate(m)} if b else None}
        print('bonus', b, out['tePremium'][str(b)])
    out['tePremium']['tightEndPriceEfficiencyWithoutBonus'] = {k: round(v, 2) for k, v in m0.items()}
    # what counting it once, twice or never does to choices in a league with a 0.5 bonus
    true = {k: v / m0[k] for k, v in multiplier(c, 'b0.5_').items()}; c['mult'] = np.where(c.pos == 'TE', np.select([c.terank <= 6, c.terank <= 12], [true['TE1-6'], true['TE7-12']], true['TE13-24']), 1.0)
    for nm, k in (('ignored', 0), ('counted once', 1), ('counted twice', 2)):
        r = []
        for q, x in c[c['b0.5_'].notna()].groupby('cohort'):
            v = (x.m_sf * x.mult ** k).to_numpy(); y = x['b0.5_'].to_numpy(); o = np.argsort(-v)[:48]; best = np.sort(y)[::-1][:48].sum(); w = np.argsort(-v)[:100]; te = (x.pos == 'TE').to_numpy()
            i, j = np.triu_indices(150, 1); top = np.argsort(-x.m_sf.to_numpy())[:150]; i, j = top[i], top[j]; s = te[i] != te[j]; i, j = i[s], j[s]; a, b2 = np.where(te[i], i, j), np.where(te[i], j, i); e = np.abs(v[a] / v[b2] - 1) <= .05
            r.append((x['first'].iloc[0], y[o].sum() / best, te[o].sum(), (y[a][e].mean() / max(1e-9, y[b2][e].mean())) if e.any() else np.nan))
        r = pd.DataFrame(r, columns=['s', 'cap', 'nte', 'ratio']).groupby('s').mean(); out['doubleCounting'][nm] = {'capture48': round(float(r['cap'].mean()), 4), 'bySeason': [round(float(v), 3) for v in r['cap']], 'tightEndsInTop48': round(float(r.nte.mean()), 1), 'tightEndReturnPerEqualAdjustedPrice': round(float(r.ratio.mean()), 2)}; print(nm, out['doubleCounting'][nm])
    save('scarcity.json', {'_meta': {'label': 'REAL', 'format': '12 teams, QB RB2 WR3 TE FLEX2 (+SF), half-PPR; value = season points above replacement in started weeks', 'tePremium': 'priceMultiplier = how much more a tight end is worth on the price scale because of the bonus alone, using the points-per-price rate of RB and WR, average of years 1 to 3', 'interval': 'bootstrap over 6 outcome seasons'}, **out})


if __name__ == '__main__': main()
