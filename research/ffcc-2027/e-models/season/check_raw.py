"""Independent replication of the two headline results straight from the raw pages (REAL). Shares no panel, price or yardstick code with s1_*.py.

Usage: python3 -W ignore check_raw.py     -> results/check_raw.json, results/experts_per_page.json   (about 20 seconds)
One snapshot a year (closest to 15 June) against the one a year later. Every old player ranked in the top 100 is compared with the four young players
ranked closest to him; every rookie with the four closest non-rookies. Values: exp(-0.0235 x rank), missing a year later = 0.
"""
import numpy as np, pandas as pd, pyarrow.dataset as ds
from common import f, bio, season_t, save

OLD, YOUNG = {'QB': 33, 'RB': 26, 'WR': 29, 'TE': 30}, {'QB': 26, 'RB': 24, 'WR': 25, 'TE': 25}


def main():
    c = ds.field('page_type')
    t = ds.dataset(f'{f.DATA}/dp/db_fpecr.parquet').to_table(columns=['page_type', 'id', 'pos', 'ecr', 'scrape_date'], filter=c.isin(['dynasty-op', 'dynasty-overall'])).to_pandas()
    t['day'] = pd.to_datetime(t.scrape_date)
    t = t[t.pos.isin(list(OLD))]
    t['g'] = t.id.astype(str).map(f.fp_to_gsis())
    t, b, out = t[t.g.notna()], bio(), {'_meta': {'evidence': 'REAL, separate code, one non-overlapping year per number', 'unit': 'value a year later: comparison group minus player, share of the price', 'interval': 't interval over years'}}
    for page, first in (('dynasty-op', 2021), ('dynasty-overall', 2020)):
        p = t[t.page_type == page]
        days = pd.DatetimeIndex(sorted(p.day.unique()))
        near = lambda y: p[p.day == days[np.argmin(np.abs(days - pd.Timestamp(y, 6, 15)))]].sort_values('ecr').drop_duplicates('g').set_index('g').ecr
        a_, r_, n = {}, {}, [0, 0]
        for y in range(first, 2026):
            x, z = near(y), near(y + 1)
            v = lambda e: np.exp(-.0235 * e)
            d = pd.DataFrame({'e': x[x <= 110]})
            d['pos'] = p.drop_duplicates('g').set_index('g').pos.reindex(d.index)
            d['age'] = (pd.Timestamp(y, 6, 15) - b.birth.reindex(d.index)).dt.days / 365.25
            d['v0'], d['v1'], d['rook'] = v(d.e), v(z.reindex(d.index)).fillna(0), b.rookie.reindex(d.index) == y
            old, yng = d[d.age >= d.pos.map(OLD)], d[d.age < d.pos.map(YOUNG)]
            near4 = lambda q, pool: pool.loc[(pool.e - q.e).abs().sort_values().index[:4]]
            g = [(near4(q, yng).v1.sum() / near4(q, yng).v0.sum() - q.v1 / q.v0, q.v0) for q in old[old.e <= 100].itertuples()]
            k = [(q.v1 / q.v0 - near4(q, d[~d.rook]).v1.sum() / near4(q, d[~d.rook]).v0.sum(), q.v0) for q in d[d.rook & (d.e <= 100)].itertuples()]
            a_[y], r_[y] = (float(np.average([i[0] for i in s], weights=[i[1] for i in s])) for s in (g, k))
            n[0] += len(g); n[1] += len(k)
        out[page] = {'young instead of old': {**season_t(list(a_.values())), 'n': n[0], 'by_year': a_}, 'rookie instead of others': {**season_t(list(r_.values())), 'n': n[1], 'by_year': r_}}
        for m, q in out[page].items():
            print(page, m, q['n'], round(q['est'], 2), np.round(q['ci95'], 2), f'{q["positive"]}/{q["seasons"]}')
    save('check_raw.json', out)


def experts():
    """How many experts stand behind a page? A mean of n whole ranks is a multiple of 1/n: the smallest n that explains 95% of the top 50 averages
    (published with two decimals). An estimate: it is the common divisor, not a published count, and it saturates near 60."""
    pages = {'dynasty-op': 'dynasty Superflex', 'dynasty-overall': 'dynasty 1QB', 'redraft-rb': 'redraft running backs', 'redraft-wr': 'redraft receivers'}
    t = ds.dataset(f'{f.DATA}/dp/db_fpecr.parquet').to_table(columns=['page_type', 'ecr_type', 'ecr', 'scrape_date'], filter=ds.field('page_type').isin(list(pages))).to_pandas()
    t = t[t.ecr_type.isin(['ds', 'do', 'dp', 'rp', 'ro']) | t.page_type.str.startswith('dynasty')]
    rows = []
    for (g, d), z in t.groupby(['page_type', 'scrape_date']):
        x = np.sort(z.ecr.dropna().to_numpy())[:50]
        n = next((k for k in range(1, 61) if np.mean(np.abs(np.round(x * k) / k - x) <= .0051) >= .95), 60)
        rows.append((pages[g], pd.Timestamp(d), n))
    r = pd.DataFrame(rows, columns=['page', 'day', 'n'])
    r['part'] = np.where(r.day.dt.month.between(3, 8), 'March to August', np.where(r.day.dt.month.between(9, 10) & (r.day.dt.day < 10) & (r.day.dt.month == 9), 'early September', 'mid September to February'))
    q = r[r.day >= '2021-03-01'].groupby(['page', 'part']).n.quantile([.25, .5, .75]).unstack()
    out = {'_meta': {'evidence': 'REAL, estimated from the rounding of the published averages', 'values': 'quartiles over snapshots since March 2021'}}
    for (g, k), v in q.iterrows():
        out.setdefault(g, {})[k] = [float(a) for a in v]
    first = r[(r.page == 'dynasty Superflex') & (r.day < '2021-03-01')].groupby(r.day.dt.to_period('M')).n.median()
    out['dynasty Superflex']['first months, median'] = {str(a): float(b) for a, b in first.items()}
    print({g: {k: v for k, v in o.items()} for g, o in out.items() if g != '_meta'})
    save('experts_per_page.json', out)


if __name__ == '__main__':
    main()
    experts()
