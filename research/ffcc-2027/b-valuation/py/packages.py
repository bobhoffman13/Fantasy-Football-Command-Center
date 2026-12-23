"""PART 4 (REAL). Is a package of several lesser players worth one elite player at the same total price?
For every decision date, elite players (top 24 by Superflex value) are matched with random 2- and 3-player packages whose summed consensus
value is r x the elite's value. Both sides join the same real team (12-team league drafted from that day's consensus). The elite side fills
the spare roster spots with the best free agents, so roster spots are paid for. What counts is the realised starting-lineup gain."""
from realleague import *
from cohorts import decision_dates

RATIOS = np.round(np.arange(.5, 2.01, .1), 1); PER = 8; ELITE = 24


def sample(value, e, k, rng, tries=6000, top=220, cap=.8):
    """Random k-player packages; keeps up to PER per price ratio (within 2.5 percent)."""
    pool = np.array([i for i in range(min(top, len(value))) if i != e and value[i] <= cap * value[e]]); d = rng.choice(pool, (tries, k)); d = d[(np.diff(np.sort(d, 1), axis=1) > 0).all(1)]; s = value[d].sum(1) / value[e]; out = []
    for r in RATIOS:
        q = d[np.abs(s - r) <= .025 * r][:PER]; out += [(r, tuple(x)) for x in q]
    return out


def main(leagues=4, seed=5):
    c = pd.read_parquet(TMP / 'features.parquet'); rows = []
    for name, _, first in decision_dates():
        if first > LAST_FULL: continue
        years = min(3, LAST_FULL - first + 1); C = Cohort(c, name, years); rng = np.random.default_rng([seed, first, name[0] == 'p']); teams, frees = [], []
        for _ in range(leagues): T, fa = C.draft(rng); teams += T; frees += [fa] * len(T)
        y = [np.stack([C.x[f'y_sf_started_{h}'] for h in range(1, years + 1)]).cumsum(0)][0]; v12, v24 = C.x.v12_sf.to_numpy(), C.x.v24_sf.to_numpy()
        for e in range(ELITE):
            for k in (2, 3):
                for r, p in sample(C.value, e, k, rng):
                    j = rng.integers(len(teams)); asset = set(p) | {e}; base = [i for i in teams[j] if i not in asset]; base = sorted(base, key=lambda i: -C.value[i])[:SIZE - k]; fa = [i for i in frees[j] if i not in asset][:k]
                    tot = lambda ix: C.lineup(ix).reshape(years, 17).sum(1).cumsum(); zero = tot(base + fa); E = tot(base + [e] + fa[:k - 1]) - zero; P = tot(base + list(p)) - zero
                    rows.append({'cohort': name, 'first': first, 'e': e, 'pos': C.pos[e], 'k': k, 'r': r, 'maxPiece': max(C.value[list(p)]) / C.value[e], 'pieces': [float(z) for z in C.value[list(p)]], **{f'E{h + 1}': E[h] for h in range(years)}, **{f'P{h + 1}': P[h] for h in range(years)},
                                 **{f'vorE{h + 1}': y[h][e] for h in range(years)}, **{f'vorP{h + 1}': y[h][list(p)].sum() for h in range(years)}, 'priceE': C.value[e], 'priceP': C.value[list(p)].sum(), 'e12': v12[e], 'p12': v12[list(p)].sum(), 'e24': v24[e], 'p24': v24[list(p)].sum()})
        print(name, len(rows))
    pd.DataFrame(rows).to_parquet('/tmp/b-valuation/packages.parquet')


def breakeven(d, h, a='P', b='E', x='r'):
    """Price ratio at which the package's mean realised gain equals the elite's: line through ratio bins. None when the answer lies outside the tested range."""
    d = d.assign(bin=(d[x] * 10).round() / 10); d = d[d.bin.between(.5, 2)]; g = d.groupby('bin').agg(p=(f'{a}{h}', 'mean'), n=('r', 'size')); g = g[g.n >= 20]
    if len(g) < 5: return np.nan
    s, i = np.polyfit(g.index, g.p / d[f'{b}{h}'].mean(), 1, w=np.sqrt(g.n)); v = (1 - i) / s if s > 0 else np.nan
    return v if .4 <= v <= 2.1 else np.nan


def jack(d, stat):
    """Estimate and t interval by leaving out one outcome season at a time (4 to 6 seasons): honest for ratios, no resampling of rows."""
    ks = d['first'].unique(); n = len(ks); full = stat(d); v = np.array([stat(d[d['first'] != k]) for k in ks])
    if n < 3 or np.isnan(full) or np.isnan(v).any(): return (None if np.isnan(full) else round(float(full), 2)), None
    h = tdist.ppf(.975, n - 1) * np.sqrt((n - 1) / n * ((v - v.mean()) ** 2).sum()); return round(float(full), 2), [round(float(full - h), 2), round(float(full + h), 2)]


# ---- formulas people use, written as "price-equivalent of the package divided by the price of the star"
FORMULAS = {'sum': (lambda v, t: v.sum(1), [0]), 'flat tax per extra player': (lambda v, t: v.sum(1) * (1 - t * (v.shape[1] - 1)), np.arange(-.3, .41, .02)),
            'power law': (lambda v, t: (v ** t).sum(1) ** (1 / t), np.arange(.7, 2.01, .05)), 'roster-spot cost': (lambda v, t: v.sum(1) - t * (v.shape[1] - 1), np.arange(-1000, 1501, 100))}


def groups(d):
    """Six kinds of package: 2 or 3 players, one big piece or evenly split, and stars from the very top or further down."""
    big = np.where(d.k == 2, d.maxPiece / d.r > .62, d.maxPiece / d.r > .47); return d.k.astype(str) + np.where(big, ' lopsided', ' even') + np.where(d.e < 8, ' top-8 star', ' star 9-24')


def formula_table(d, h):
    """For each formula: the setting that fits best, tested on seasons it was not fitted on. error = typical distance (in % of price) between
    'fair by the formula' and 'equal realised gain', over the eight kinds of package."""
    d = d[d[f'E{h}'].notna()].copy(); d['g'] = groups(d); out = {}; ks = d['first'].unique(); two = {k: (d.k == k).to_numpy() for k in (2, 3)}
    def parity(x): return np.array([breakeven(q, h, x='z') for _, q in x.groupby('g')])
    def score(fn, t):
        z = np.zeros(len(d)); [z.__setitem__(m, fn(np.array(d.pieces[m].tolist()), t)) for m in two.values()]; return z / d.priceE.to_numpy()
    for nm, (fn, grid) in FORMULAS.items():
        Z = {float(t): score(fn, t) for t in grid}; loss = lambda x: float(np.sqrt(np.nanmean(np.log(np.clip(parity(x), .3, 3)) ** 2))); held, used = [], []
        for k in ks:
            tr, te = d['first'] != k, d['first'] == k; t = min(Z, key=lambda t: loss(d[tr].assign(z=Z[t][tr.to_numpy()]))) if len(Z) > 1 else 0.; used.append(t); held.append(loss(d[te].assign(z=Z[t][te.to_numpy()])))
        t = min(Z, key=lambda t: loss(d.assign(z=Z[t]))) if len(Z) > 1 else 0.; par = {g: breakeven(q, h, x='z') for g, q in d.assign(z=Z[t]).groupby('g')}
        out[nm] = {'bestSetting': round(t, 2), 'settingRange': [round(min(used), 2), round(max(used), 2)], 'errorInSample': round(loss(d.assign(z=Z[t])), 3), 'errorUnseenSeason': round(float(np.mean(held)), 3), 'parity': {g: None if np.isnan(v) else round(float(v), 2) for g, v in par.items()}}
    return out


def analyse():
    d = pd.read_parquet(TMP / 'packages.parquet'); out = {'atEqualPrice': {}, 'breakEven': {}, 'byEliteRank': {}, 'depthOnly': {}, 'resale': {}, 'formulas': {}}; eq = d[d.r.between(.95, 1.05)]
    for k in (2, 3):
        for h in (1, 2, 3):
            q, a, key = eq[(eq.k == k) & eq[f'E{h}'].notna()], d[(d.k == k) & d[f'E{h}'].notna()], f'{k}for1_years1to{h}'; share, ci = jack(q, lambda x: x[f'P{h}'].mean() / x[f'E{h}'].mean()); b, bci = jack(a, lambda x: breakeven(x, h))
            out['atEqualPrice'][key] = {'packageGainOverStarGain': share, 'ci': ci, 'packageBetterShare': round(float((q[f'P{h}'] > q[f'E{h}']).mean()), 3), 'starGainPoints': round(float(q[f'E{h}'].mean()), 1), 'packageGainPoints': round(float(q[f'P{h}'].mean()), 1), 'n': len(q), 'seasons': int(q['first'].nunique())}
            out['breakEven'][key] = {'priceRatio': b, 'ci': bci, 'n': len(a)}
            out['byEliteRank'][key] = {nm: dict(zip(('priceRatio', 'ci'), jack(a[a.e.between(*z)], lambda x: breakeven(x, h)))) for nm, z in (('1-6', (0, 5)), ('7-12', (6, 11)), ('13-24', (12, 23)))}
            z = a[a.maxPiece / a.r <= (.56 if k == 2 else .4)]; out['depthOnly'][key] = {**dict(zip(('priceRatio', 'ci'), jack(z, lambda x: breakeven(x, h)))), 'n': len(z)}
        for m in (12, 24):
            q = eq[(eq.k == k) & eq[f'e{m}'].notna()]; rel, ci = jack(q, lambda x: (x[f'e{m}'].sum() / x.priceE.sum()) / (x[f'p{m}'].sum() / x.priceP.sum()))
            out['resale'][f'{k}for1_{m}m'] = {'packageKept': round(float(q[f'p{m}'].sum() / q.priceP.sum()), 3), 'starKept': round(float(q[f'e{m}'].sum() / q.priceE.sum()), 3), 'priceRatioForEqualResale': rel, 'ci': ci, 'n': len(q)}
    for h in (1, 3): out['formulas'][f'years1to{h}'] = formula_table(d, h)
    for k, v in out.items(): print(k); [print('  ', a, b) for a, b in v.items()]
    out['_meta'] = {'label': 'REAL', 'design': 'top-24 players by Superflex consensus price on 11 decision dates (2020-2025); random packages of 2 or 3 from the top 220, each piece at most 80% of the star; same real team, 29 roster spots, star side fills the empty spots with the best free agents',
                    'breakEven': 'summed package price / star price at which realised starting-lineup gains are equal, on the DynastyProcess value scale; 1.0 = plain summing is right', 'interval': 'leave one outcome season out (6, 5, 4 seasons for 1, 2, 3 years), t interval', 'waiverLevel': WAIVER,
                    'notAPrice': 'This is what the pieces PRODUCED, not what managers accept. Prices paid in real trades are in r-real-leagues/markets.', 'depthOnly': 'no piece above 56% (2-for-1) or 40% (3-for-1) of the package'}
    save('packages.json', out)


if __name__ == '__main__':
    from scipy.stats import t as tdist
    if '--analyse' not in sys.argv: main()
    analyse()
