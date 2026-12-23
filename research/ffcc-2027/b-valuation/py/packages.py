"""PART 4 (REAL). Is a package of several lesser players worth one elite player at the same total price?
For every decision date, elite players (top 24 by Superflex value) are matched with random 2- and 3-player packages whose summed consensus
value is r x the elite's value. Both sides join the same real team (12-team league drafted from that day's consensus). The elite side fills
the spare roster spots with the best free agents, so roster spots are paid for. What counts is the realised starting-lineup gain."""
from realleague import *
from cohorts import decision_dates

RATIOS = np.round(np.arange(.8, 2.21, .1), 1); PER = 8; ELITE = 24


def sample(value, e, k, rng, tries=6000, top=220, cap=.8):
    """Random k-player packages; keeps up to PER per price ratio (within 2.5 percent)."""
    pool = np.array([i for i in range(min(top, len(value))) if i != e and value[i] <= cap * value[e]]); d = rng.choice(pool, (tries, k)); d = d[(np.diff(np.sort(d, 1), axis=1) > 0).all(1)]; s = value[d].sum(1) / value[e]; out = []
    for r in RATIOS:
        q = d[np.abs(s - r) <= .025 * r][:PER]; out += [(r, tuple(x)) for x in q]
    return out


def main(leagues=4, seed=5):
    c = pd.read_parquet('/tmp/b-valuation/features.parquet'); rows = []
    for name, _, first in decision_dates():
        years = min(3, LAST_FULL - first + 1); C = Cohort(c, name, years); rng = np.random.default_rng([seed, first, name[0] == 'p']); teams, frees = [], []
        for _ in range(leagues): T, fa = C.draft(rng); teams += T; frees += [fa] * len(T)
        y = [np.stack([C.x[f'y_sf_started_{h}'] for h in range(1, years + 1)]).cumsum(0)][0]; v12, v24 = C.x.v12_sf.to_numpy(), C.x.v24_sf.to_numpy()
        for e in range(ELITE):
            for k in (2, 3):
                for r, p in sample(C.value, e, k, rng):
                    j = rng.integers(len(teams)); asset = set(p) | {e}; base = [i for i in teams[j] if i not in asset]; base = sorted(base, key=lambda i: -C.value[i])[:SIZE - k]; fa = [i for i in frees[j] if i not in asset][:k]
                    tot = lambda ix: C.lineup(ix).reshape(years, 17).sum(1).cumsum(); zero = tot(base + fa); E = tot(base + [e] + fa[:k - 1]) - zero; P = tot(base + list(p)) - zero
                    rows.append({'cohort': name, 'first': first, 'e': e, 'pos': C.pos[e], 'k': k, 'r': r, 'maxPiece': max(C.value[list(p)]) / C.value[e], **{f'E{h + 1}': E[h] for h in range(years)}, **{f'P{h + 1}': P[h] for h in range(years)},
                                 **{f'vorE{h + 1}': y[h][e] for h in range(years)}, **{f'vorP{h + 1}': y[h][list(p)].sum() for h in range(years)}, 'priceE': C.value[e], 'priceP': C.value[list(p)].sum(), 'e12': v12[e], 'p12': v12[list(p)].sum(), 'e24': v24[e], 'p24': v24[list(p)].sum()})
        print(name, len(rows))
    pd.DataFrame(rows).to_parquet('/tmp/b-valuation/packages.parquet')


def breakeven(d, h, a='P', b='E', lo=.8, hi=2.2):
    """Price ratio at which the package's mean realised gain equals the elite's: weighted line through the ratio bins."""
    g = d.groupby('r').agg(p=(f'{a}{h}', 'mean'), e=(f'{b}{h}', 'mean'), n=('r', 'size')); z = (g.p / d[f'{b}{h}'].mean()); s, i = np.polyfit(g.index, z, 1, w=np.sqrt(g.n)); return (1 - i) / s if s > 0 else np.nan


def boot(d, stat, B=600, seed=1):
    rng = np.random.default_rng(seed); g = {k: x for k, x in d.groupby('first')}; ks = list(g); v = [stat(pd.concat([g[ks[i]] for i in rng.integers(0, len(ks), len(ks))])) for _ in range(B)]; return [round(float(x), 3) for x in np.nanpercentile(v, [2.5, 97.5])]


def analyse():
    d = pd.read_parquet('/tmp/b-valuation/packages.parquet'); out = {'atEqualPrice': {}, 'breakEven': {}, 'byElitePosition': {}, 'byEliteRank': {}, 'packageOfDepthOnly': {}, 'resale': {}}
    eq = d[d.r.between(.95, 1.05)]
    for k in (2, 3):
        for h in (1, 2, 3):
            q, a = eq[(eq.k == k) & eq[f'E{h}'].notna()], d[(d.k == k) & d[f'E{h}'].notna()]; share = lambda x: x[f'P{h}'].mean() / x[f'E{h}'].mean(); key = f'{k}for1_years1to{h}'
            out['atEqualPrice'][key] = {'packageGainAsShareOfElite': round(share(q), 3), 'ci': boot(q, share), 'packageBetterShare': round(float((q[f'P{h}'] > q[f'E{h}']).mean()), 3), 'eliteGainPoints': round(float(q[f'E{h}'].mean()), 1), 'packageGainPoints': round(float(q[f'P{h}'].mean()), 1),
                                        'vorSumShare': round(float(q[f'vorP{h}'].mean() / q[f'vorE{h}'].mean()), 3), 'n': len(q), 'seasons': int(q['first'].nunique())}
            out['breakEven'][key] = {'priceRatio': round(breakeven(a, h), 2), 'ci': boot(a, lambda x: breakeven(x, h)), 'vorSumPriceRatio': round(breakeven(a, h, 'vorP', 'vorE'), 2), 'n': len(a)}
            for nm, col, vals in (('byElitePosition', 'pos', POS),): out[nm][key] = {p: {'priceRatio': round(breakeven(a[a[col] == p], h), 2), 'n': int((a[col] == p).sum())} for p in vals if (a[col] == p).sum() > 300}
            out['byEliteRank'][key] = {nm: {'priceRatio': round(breakeven(a[a.e.between(*b)], h), 2), 'ci': boot(a[a.e.between(*b)], lambda x: breakeven(x, h), 300)} for nm, b in (('1-6', (0, 5)), ('7-12', (6, 11)), ('13-24', (12, 23)))}
            z = a[a.maxPiece <= (.6 if k == 2 else .42)]; out['packageOfDepthOnly'][key] = {'priceRatio': round(breakeven(z, h), 2), 'n': len(z), 'note': 'every piece at most %d%% of the elite price' % (60 if k == 2 else 42)}
        for m in (12, 24):
            q = eq[(eq.k == k) & eq[f'e{m}'].notna()]; keep = lambda x: (x[f'p{m}'].sum() / x.priceP.sum()) - (x[f'e{m}'].sum() / x.priceE.sum())
            out['resale'][f'{k}for1_{m}m'] = {'packageKept': round(float(q[f'p{m}'].sum() / q.priceP.sum()), 3), 'eliteKept': round(float(q[f'e{m}'].sum() / q.priceE.sum()), 3), 'difference': round(float(keep(q)), 3), 'ci': boot(q, keep), 'n': len(q)}
    for k, v in out.items(): print(k); [print('  ', a, b) for a, b in v.items()]
    out['_meta'] = {'label': 'REAL', 'design': 'top-24 players by Superflex value on 11 decision dates; random packages of 2 or 3 from the top 220, each piece at most 80% of the elite price; same real team, 29 roster spots, elite side fills the empty spots with the best free agents',
                    'breakEven': 'summed package price / elite price at which realised starting-lineup gains are equal; linear summing assumes 1.0', 'interval': 'bootstrap over outcome seasons (6, 5 and 4 seasons for 1, 2 and 3 years)', 'waiverLevel': WAIVER}
    save('packages.json', out)


if __name__ == '__main__':
    if '--analyse' not in sys.argv: main()
    analyse()
