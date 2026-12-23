"""REAL noise sizes that the synthetic trade experiments are built on. Aggregates only. Writes results/real_noise.json.

change12        how far a dynasty price moves in 12 months, by price rank (Superflex consensus, quarterly start dates)
expertSpread    how far ONE expert's list sits from the consensus: the realistic size of "my rankings versus the market"
projectionSpread the same for preseason projections, in points per game
pricePerPoint   market points a price loses over the year per point above replacement the player scored in started weeks:
                the market's own exchange rate between this season and next year's price
Reuses b-valuation/py (identity linking, one method for the whole Superflex series). Needs its cached cohorts table.
"""
import json, pathlib, sys
sys.dont_write_bytecode = True
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'b-valuation' / 'py'))
import numpy as np, pandas as pd
from common import f, sf_page, POS
FLOOR = 25.0
BUCKETS = ((1, 12), (13, 24), (25, 48), (49, 84), (85, 120), (121, 180), (181, 260))
Q = [0, 1, 2.5, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 97.5, 99, 100]
rng = np.random.default_rng(3)


def boot(groups, stat, B=2000):
    """95 percent interval that resamples whole years."""
    g = list(groups.values()); v = [stat([g[i] for i in rng.integers(0, len(g), len(g))]) for _ in range(B)]
    return [round(float(x), 3) for x in np.percentile(v, [2.5, 97.5])]


def change12():
    s = sf_page(); M = s.pivot_table(index='date', columns='pid', values='value', aggfunc='first').sort_index(); days = M.index
    at = lambda t: M.iloc[days.searchsorted(t, side='right') - 1]
    starts = [pd.Timestamp(y, m, 15) for y in range(2020, 2026) for m in (2, 5, 8, 11) if pd.Timestamp(y, m, 15) >= days[0] and pd.Timestamp(y, m, 15) + pd.DateOffset(months=12) <= days[-1]]
    rows = []
    for t in starts:
        a = at(t).dropna().sort_values(ascending=False); b = at(t + pd.DateOffset(months=12)).reindex(a.index).fillna(FLOOR).clip(lower=FLOOR)
        rows.append(pd.DataFrame({'t': t, 'year': t.year, 'rank': np.arange(1, len(a) + 1), 'v0': a.clip(lower=FLOOR).to_numpy(), 'v12': b.to_numpy()}))
    d = pd.concat(rows); d['ratio'] = d.v12 / d.v0; out = []
    for lo, hi in BUCKETS:
        q = d[d['rank'].between(lo, hi)]; by = {int(y): g for y, g in q.groupby('year')}
        keep = lambda gs: sum(g.v12.sum() for g in gs) / sum(g.v0.sum() for g in gs)
        x = q.ratio / q.ratio.mean(); l = np.log(q.ratio)
        out.append({'rank': [lo, hi], 'n': len(q), 'keptOnAverage': round(float(keep(by.values())), 3), 'ci': boot(by, keep), 'medianRatio': round(float(q.ratio.median()), 3), 'sdLog': round(float(l.std()), 3), 'robustSdLog': round(float((l - l.median()).abs().median() / .6745), 3),
                    'quantilesPct': Q, 'surpriseQuantiles': [round(float(v), 4) for v in np.percentile(x, Q)]})
    # sanity check against n-accountability: typical gap 12 months later between two players priced within 5 percent (value 800+)
    gaps = []
    for t, g in d[d.v0 >= 800].groupby('t'):
        g = g.sort_values('v0'); v, w = g.v0.to_numpy(), g.v12.to_numpy()
        for i in range(len(v)):
            j = i + 1
            while j < len(v) and v[j] <= 1.05 * v[i]: gaps.append(abs(np.log(w[i] / w[j]))); j += 1
    return {'startDates': len(starts), 'startYears': sorted({t.year for t in starts}), 'byPriceRank': out, 'typicalFactorBetweenEqualPrices': round(float(np.exp(np.median(gaps))), 2), 'pairs': len(gaps)}


def expert_spread():
    d = f.sf_values().sort_values(['commit_date', 'ecr_2qb']); d['rk'] = d.groupby('commit_date').cumcount() + 1; d = d[d.commit_date.dt.month.isin([2, 5, 8, 11])]; out = []
    for lo, hi in BUCKETS:
        q = d[d.rk.between(lo, hi)]; out.append({'rank': [lo, hi], 'sdRank': round(float(q.sd.median()), 1), 'sdLogValue': round(float((0.02343 * q.sd).median()), 3), 'n': len(q)})
    return out


def projection_spread():
    base = json.loads((HERE.parents[1] / 'shared/params/base.json').read_text())['pos']; e = f.ecr(['redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te']); e = e[(e.ecr_type == 'rp') & e.scrape_date.dt.month.eq(8)]; out = {}
    for p, top in (('QB', 24), ('RB', 36), ('WR', 48), ('TE', 18)):
        c = np.array(base[p]['ppgByPreseasonRank']); q = e[(e.pos == p) & (e.ecr <= top)]; r = q.ecr.to_numpy(); at = lambda x: np.interp(x, np.arange(1, len(c) + 1), c)
        spread = np.abs(at(np.maximum(1, r - q.sd)) - at(r + q.sd)) / 2
        out[p] = {'oneExpertSdPpg': round(float(np.median(spread)), 2), 'seasonErrorSdPpg': base[p]['seasonPpgSd'], 'n': len(q), 'ranks': f'1-{top}'}
    return out


def price_per_point():
    p = pathlib.Path('/tmp/b-valuation/cohorts.parquet')
    if not p.exists(): sys.exit('run b-valuation/py/panel.py and cohorts.py first')
    c = pd.read_parquet(p); c = c[(c.kind == 'pre') & c.v12_sf.notna()]; out = {}
    for nm, lo, hi in (('top24', 0, 24), ('rank25to60', 24, 60), ('top60', 0, 60), ('top60 without first-year players', 0, 60)):
        by = {int(s): (lambda g: g[g.exp > 0] if 'without' in nm else g)(g.nlargest(hi, 'm_sf').iloc[lo:]) for s, g in c.groupby('first')}
        r = lambda gs: sum((g.m_sf - g.v12_sf).sum() for g in gs) / sum(g.y_sf_started_1.sum() for g in gs)
        out[nm] = {'marketPointsPerPoint': round(float(r(by.values())), 2), 'ci': boot(by, r), 'seasons': sorted(by), 'perSeason': {s: round(float(r([g])), 1) for s, g in by.items()}, 'n': int(sum(len(g) for g in by.values()))}
    return out


res = {'_meta': {'label': 'REAL', 'source': 'FantasyPros dynasty Superflex and redraft consensus via the DynastyProcess archive; nflverse results', 'interval': 'bootstrap over start years or seasons (5 or 6 of them)', 'floor': FLOOR,
                 'caveat': 'Expert consensus, not trade prices. sd of expert ranks is the spread between experts, not the error of the consensus.'},
       'change12': change12(), 'expertSpread': expert_spread(), 'projectionSpread': projection_spread(), 'pricePerPoint': price_per_point()}
out = HERE.parent / 'results'; out.mkdir(exist_ok=True); (out / 'real_noise.json').write_text(json.dumps(res, indent=1) + '\n')
c = res['change12']; print('equal prices after 12 months: factor', c['typicalFactorBetweenEqualPrices'], 'pairs', c['pairs'], 'dates', c['startDates'])
for x in c['byPriceRank']: print(x['rank'], 'n', x['n'], 'kept', x['keptOnAverage'], x['ci'], 'median', x['medianRatio'], 'sd log', x['sdLog'], 'robust', x['robustSdLog'])
print(res['expertSpread']); print(res['projectionSpread']); print(json.dumps(res['pricePerPoint'], indent=1))
