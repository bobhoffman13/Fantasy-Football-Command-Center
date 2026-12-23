"""PART 2 (REAL). Ageing and longevity by position, 1999-2025, with regression to the mean and exits handled explicitly.
Writes shared/params/aging.json (used by other workstreams) and results/aging.json (evidence).

Age a = completed years on 1 September of the season just played (or about to be played).
production[a]  ppg(season at a+1) / ppg(season at a), given >= 6 games in both. Pairs are selected on the AVERAGE of the
               two seasons ("symmetric delta"), so luck in one season does not masquerade as ageing. See aging_estimator_check.py.
survival[a]    P(fantasy-relevant next season | relevant this season).
"""
from common import *

AGES = {'QB': (21, 40), 'RB': (21, 32), 'WR': (21, 35), 'TE': (21, 35)}
APP_CLIFF = {'QB': 34, 'RB': 27, 'WR': 29, 'TE': 30}
BASE_AGE = {'QB': 27, 'RB': 24, 'WR': 25, 'TE': 26}
MIN_GP, B = 6, 1000


def pairs():
    s = season_table()
    t = s[s.gp >= MIN_GP]; t = t[t.rk_ppg == t.pos.map(RELEVANT_N)].set_index(['season', 'pos']).ppg.rename('thr')
    s = s.join(t, on=['season', 'pos']); s['y'] = s.ppg / s.env; s['idx'] = s.ppg / s.thr
    keep = s[['gsis_id', 'season', 'pos', 'age', 'gp', 'y', 'idx', 'relevant', 'pts', 'env']]
    m = keep[keep.season < LAST_FULL]
    for h in range(1, 6):
        nx = s[['gsis_id', 'season', 'gp', 'y', 'idx', 'relevant']].copy(); nx['season'] -= h
        m = m.merge(nx.rename(columns={c: f'{c}{h}' for c in ('gp', 'y', 'idx', 'relevant')}), on=['gsis_id', 'season'], how='left')
        m[f'relevant{h}'] = np.where(m.season + h <= LAST_FULL, m[f'relevant{h}'].fillna(False).astype(float), np.nan)
        m[f'gp{h}'] = np.where(m.season + h <= LAST_FULL, m[f'gp{h}'].fillna(0), np.nan)
    m['age'] = m.age.astype(int)
    return s, m


def kern(ages, grid, bw):
    k = np.exp(-.5 * ((grid[:, None] - ages[None, :]) / bw) ** 2)
    return k


def smooth_ratio(d, grid, bw, num, den, weights=None):
    w = np.ones(len(d)) if weights is None else weights
    k = kern(d.age.to_numpy(float), grid, bw) * w
    return (k @ d[num].to_numpy()) / (k @ d[den].to_numpy())


def pick_bw(d, num, den, grid=(0.4, 0.7, 1.0, 1.5, 2.0, 3.0, 50.0)):
    """Leave-one-season-out: which amount of smoothing predicts unseen seasons best? 50 = no age effect at all."""
    err = {}
    for bw in grid:
        e = 0
        for y in d.season.unique():
            tr, te = d[d.season != y], d[d.season == y]
            m = smooth_ratio(tr, te.age.to_numpy(float), bw, num, den)
            e += (((te[num] - m * te[den]) ** 2) / te[den].clip(lower=.05)).sum()
        err[bw] = e / len(d)
    best = min(err, key=err.get)
    return best, {str(k): round(v, 5) for k, v in err.items()}


def boot(d, grid, bw, num, den, rng):
    code, u = pd.factorize(d.gsis_id); k = kern(d.age.to_numpy(float), grid, bw); a, b = d[num].to_numpy(), d[den].to_numpy(); out = []
    for _ in range(B):
        c = np.bincount(rng.integers(0, len(u), len(u)), minlength=len(u))[code]
        out.append(((k * c) @ a) / np.maximum((k * c) @ b, 1e-9))
    return np.percentile(out, [2.5, 97.5], axis=0)


def fit_until(last):
    """Production multiplier, chance of playing and forecast spread using only transitions that ended by season `last` (for the backtest)."""
    s, m = pairs(); m = m[m.season + 1 <= last]; both = m[(m.gp >= MIN_GP) & (m.gp1 >= MIN_GP)].copy(); both['w'] = 2 / (1 / both.gp + 1 / both.gp1)
    both['num'], both['den'] = both.w * both.y1, both.w * both.y; out = {}
    for pos in POS:
        lo, hi = AGES[pos]; grid = np.arange(lo, hi + 1).astype(float); q = both[both.pos == pos]; rel = m[(m.pos == pos) & m.relevant].copy()
        rel['one'] = 1.0; rel['p1'] = (rel.gp1 > 0).astype(float); sd = {}
        for h in range(1, 6):
            z = rel[(rel.season + h <= last) & (rel[f'gp{h}'] >= MIN_GP)]; sd[h] = float(((z[f'y{h}'] - z.y * 0.93 ** h) * z.env).std())
        out[pos] = {'lo': lo, 'hi': hi, 'prod': smooth_ratio(q[(q.idx + q.idx1) / 2 >= 1], grid, 1.0 if pos != 'QB' else 2.0, 'num', 'den'), 'plays': smooth_ratio(rel, grid, 1.5, 'p1', 'one'), 'sd': sd}
    return out


def value_pairs():
    """Consensus Superflex value now and 12 months later; one snapshot per calendar month, vanished players count as 0."""
    v = f.dp_values(); v = v[v.gsis_id.notna()]
    v = v.sort_values('value_2qb', ascending=False).drop_duplicates(['commit_date', 'gsis_id'])
    days = pd.Series(sorted(v.commit_date.unique())); first = days.groupby(days.dt.to_period('M')).min(); out = []
    for d in first:
        later = days[(days >= d + pd.Timedelta(days=351)) & (days <= d + pd.Timedelta(days=379))]
        if later.empty: continue
        e = later.iloc[(later - (d + pd.Timedelta(days=365))).abs().argmin()]
        a = v[(v.commit_date == d) & (v.value_2qb >= 300)]; b = v[v.commit_date == e].set_index('gsis_id')
        x = a[['gsis_id', 'pos', 'value_2qb', 'value_1qb']].copy(); x['d'] = d
        x['v12'] = x.gsis_id.map(b.value_2qb).fillna(0); x['v12_1qb'] = x.gsis_id.map(b.value_1qb).fillna(0); out.append(x)
    x = pd.concat(out); x['age_exact'] = (x.d.to_numpy() - x.gsis_id.map(births().birth_date).to_numpy()) / np.timedelta64(1, 'D') / 365.25
    x['age'] = np.floor(x.age_exact); return x[x.age.notna() & x.pos.isin(POS)]


def main():
    rng = np.random.default_rng(7); s, m = pairs(); vp = value_pairs()
    out, ev = {}, {}
    both = m[(m.gp >= MIN_GP) & (m.gp1 >= MIN_GP)].copy(); both['w'] = 2 / (1 / both.gp + 1 / both.gp1)
    both['num'], both['den'] = both.w * both.y1, both.w * both.y
    for pos in POS:
        lo, hi = AGES[pos]; grid = np.arange(lo, hi + 1).astype(float); q = both[both.pos == pos]
        sym = q[(q.idx + q.idx1) / 2 >= 1]; sel = q[q.relevant]; rr = q[q.relevant & (q.relevant1 == 1)]
        bw, cv = pick_bw(sym, 'num', 'den'); bw = min(bw, 2.0)
        prod = smooth_ratio(sym, grid, bw, 'num', 'den'); ci = boot(sym, grid, bw, 'num', 'den', rng)
        naive_t = smooth_ratio(sel, grid, bw, 'num', 'den')
        prr = smooth_ratio(rr, grid, max(bw, 1.5), 'num', 'den')
        rel = m[(m.pos == pos) & m.relevant].copy(); rel['one'] = 1.0; rel['plays1'] = (rel.gp1 > 0).astype(float); rel['plays6'] = (rel.gp1 >= 6).astype(float)
        rel['g1'] = np.where(rel.gp1 > 0, rel.gp1 / np.where(rel.season + 1 < 2021, 16, 17), 0)
        sbw, scv = pick_bw(rel, 'relevant1', 'one'); sbw = min(max(sbw, 1.0), 2.5)
        surv = smooth_ratio(rel, grid, sbw, 'relevant1', 'one'); sci = boot(rel, grid, sbw, 'relevant1', 'one', rng)
        plays = smooth_ratio(rel, grid, sbw, 'plays1', 'one')
        # tiers: does a star survive longer than a depth player of the same age?
        rk = s.set_index(['gsis_id', 'season']).rk_ppg; rel['rk'] = [rk.get((a, b), np.nan) for a, b in zip(rel.gsis_id, rel.season)]
        cut = {'QB': 12, 'RB': 15, 'WR': 24, 'TE': 8}[pos]
        tier = {k: smooth_ratio(z, grid, max(sbw, 2.0), 'relevant1', 'one') for k, z in (('top', rel[rel.rk <= cut]), ('rest', rel[~(rel.rk <= cut)]))}
        # multi-year persistence: compounding one-year survival versus what happened
        multi = {}
        for h in range(1, 6):
            z = rel[rel[f'relevant{h}'].notna()]
            comp = []
            for a in z.age.clip(lo, hi):
                comp.append(np.prod([surv[int(min(a + j, hi) - lo)] for j in range(h)]))
            multi[str(h)] = {'observed': round(float(z[f'relevant{h}'].mean()), 3), 'compounded': round(float(np.mean(comp)), 3), 'n': int(len(z))}
        gone = rel[(rel.relevant1 == 0) & rel.relevant2.notna()]
        # naive cross-section of whoever is still playing
        z = s[(s.pos == pos) & (s.gp >= MIN_GP)].copy(); z['age'] = z.age.astype(int); z['one'] = 1.0
        lvl = smooth_ratio(z, np.arange(lo, hi + 2).astype(float), 1.0, 'y', 'one'); naive = lvl[1:] / lvl[:-1]
        x = vp[vp.pos == pos]; ret, retm, vn = [], [], []
        for a in grid:
            k = x[(x.age >= a - .5 - .5 * (a in (lo, hi))) & (x.age < a + 1.5)] if len(x[x.age == a]) < 40 else x[x.age == a]
            ok = len(k) >= 25
            ret.append(float((k.v12 / k.value_2qb).median()) if ok else None); retm.append(float(k.v12.sum() / k.value_2qb.sum()) if ok else None)
            vn.append(int(k.gsis_id.nunique()))
        last = next(v for v in reversed(ret) if v is not None); lastm = next(v for v in reversed(retm) if v is not None)
        ret = [last if v is None else v for v in ret]; retm = [lastm if v is None else v for v in retm]
        key = lambda arr, nd=3: {str(int(a)): round(float(v), nd) for a, v in zip(grid, arr)}
        nraw = sym.groupby('age').size(); nrel = rel.groupby('age').size()
        out[pos] = {'production': key(prod), 'survival': key(surv), 'valueRetention': key(ret),
                    'plays': key(plays), 'productionIfRelevant': key(prr), 'valueRetentionMean': key(retm),
                    'survivalTop': key(tier['top']), 'survivalRest': key(tier['rest']),
                    'multiYearRelevance': multi, 'returnAfterMiss': round(float(gone.relevant2.mean()), 3),
                    'ci95': {'production': {str(int(a)): [round(float(l), 3), round(float(h), 3)] for a, l, h in zip(grid, *ci)},
                             'survival': {str(int(a)): [round(float(l), 3), round(float(h), 3)] for a, l, h in zip(grid, *sci)}},
                    'n': {'production': {str(int(a)): int(nraw.get(int(a), 0)) for a in grid}, 'survival': {str(int(a)): int(nrel.get(int(a), 0)) for a in grid},
                          'valueRetentionPlayers': {str(int(a)): n for a, n in zip(grid, vn)}}}
        b0, ages = BASE_AGE[pos], np.arange(lo, hi + 1)
        cum = lambda step: {str(int(a + 1)): round(float(np.prod(step[(ages >= b0) & (ages <= a)])), 3) for a in ages if a >= b0}
        ev[pos] = {'bandwidth': {'production': bw, 'survival': sbw}, 'cvProduction': cv, 'cvSurvival': scv, 'baseAge': b0,
                   'cumulativeFromBaseAge': {'naiveCrossSection': cum(naive), 'deltaSelectedOnSeasonT': cum(naive_t), 'symmetricDelta': cum(prod), 'symmetricDeltaWithExits': cum(prod * plays), 'relevantProduction': cum(prr * surv)},
                   'overallRatio': {'symmetric': round(float(sym.num.sum() / sym.den.sum()), 3), 'selectedOnSeasonT': round(float(sel.num.sum() / sel.den.sum()), 3)}, 'nPairs': int(len(sym)), 'nPlayers': int(sym.gsis_id.nunique())}
        print(pos, 'bw', bw, sbw, '\n prod', out[pos]['production'], '\n surv', out[pos]['survival'], '\n ret ', out[pos]['valueRetention'], '\n retM', out[pos]['valueRetentionMean'], '\n multi', multi, out[pos]['returnAfterMiss'])
        print(' cum', {k: list(v.items())[::3] for k, v in ev[pos]['cumulativeFromBaseAge'].items()})
    meta = {'source': 'nflverse weekly player stats 1999-2025 (production, survival); DynastyProcess archive of FantasyPros dynasty consensus Apr 2020-Dec 2026 (valueRetention)',
            'seasons': [1999, 2025], 'scoring': 'half-PPR, no TE premium, normalised by each season\'s positional scoring level', 'label': 'REAL',
            'age': 'completed years on 1 September of the season',
            'relevant': {'definition': 'top N at the position by total points, or by points per game with at least 6 games', 'N': RELEVANT_N},
            'method': {'production': 'symmetric delta: pairs of consecutive seasons with 6+ games in both, chosen on the average of the two seasons, ratio of games-weighted sums, Gaussian smoothing over age, player-clustered bootstrap',
                       'survival': 'share of relevant players who are relevant again next season (exits and lost seasons count as no)', 'valueRetention': 'median of value(+12 months)/value over month-start snapshots, players with value >= 300, vanished players = 0'},
            'howToUse': ['Expected points per game next season, exits counted as zero = ppg x production[a] x plays[a].',
                         'Apply production to a PROJECTION (already regressed), not to last season\'s raw average: raw averages fall another 4 to 10 percent by regression alone.',
                         'survival[a] is a one-year average over all relevant players. Stars survive longer (survivalTop) and depth players shorter (survivalRest).',
                         'Do not simply compound survival: some players return, so multi-year relevance is higher than the product (multiYearRelevance: observed versus compounded).',
                         'productionIfRelevant is conditional on being relevant in both seasons: pair it with survival. production is conditional on playing 6+ games: pair it with plays.'],
            'caveats': ['Cells past the last age with 10+ pairs are smoothed extrapolations (see n).', 'The estimator is slightly pessimistic (about -0.03 per year in a simulated world) because lucky seasons keep careers alive.',
                        'valueRetention rests on six years of expert rankings, not trades, and those years overlap.', 'Averages by age do not see injury history, role or talent.']}
    (LAB / 'shared/params/aging.json').write_text(json.dumps({'_meta': meta, 'pos': out}, indent=1) + '\n'); print('wrote aging.json')
    save('aging.json', {'_meta': {**meta, 'appConstants': APP_CLIFF}, 'pos': ev})


if __name__ == '__main__':
    main()
