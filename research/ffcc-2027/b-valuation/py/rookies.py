"""REAL. Do first-year players return more than veterans at the same price? August cohorts, matched on price (within 15 percent, same day)."""
from cohorts import *


def matched(c, fm='sf', top=150, samepos=False):
    rows = []
    for q, x in c[c.kind == 'pre'].groupby('cohort'):
        x = x.nlargest(top, f'm_{fm}').reset_index(drop=True); ro, ve = x[x.rookie == 1], x[(x.rookie == 0)]
        for r in ro.itertuples():
            m = ve[(ve[f'm_{fm}'] / getattr(r, f'm_{fm}') - 1).abs() <= .15]; m = m[m.pos == r.pos] if samepos else m
            if len(m) < 2: continue
            o = {'cohort': q, 'first': r.first, 'pos': r.pos}
            for k, f_ in (('y1', lambda z: z[f'y_{fm}_started_1']), ('y2', lambda z: z[f'y_{fm}_started_2']), ('y3', lambda z: z[f'y_{fm}_started_3']), ('v12', lambda z: z[f'v12_{fm}'] * (z[f'm_{fm}'].iloc[0] * 0 + 1)), ('v24', lambda z: z[f'v24_{fm}'])):
                me = x[x.pid == r.pid]; o[k + '_r'], o[k + '_v'] = float(f_(me).iloc[0]), float(f_(m).mean())
            o['p_r'], o['p_v'] = getattr(r, f'm_{fm}'), m[f'm_{fm}'].mean(); rows.append(o)
    return pd.DataFrame(rows)


def ratio(d, k): d = d.dropna(subset=[k + '_r', k + '_v']); return d[k + '_r'].sum() / d[k + '_v'].sum() if len(d) else np.nan


if __name__ == '__main__':
    out = {}; rng = np.random.default_rng(4)
    for nm, fl in (('page', 'cohorts'), ('dp', 'cohorts_dp')):
        c = pd.read_parquet(f'/tmp/b-valuation/{fl}.parquet')
        for fm in ('sf', 'oneqb'):
            if nm == 'dp' and fm == 'oneqb': continue
            for same in (False, True):
                d = matched(c, fm, samepos=same); g = {k: v for k, v in d.groupby('first')}; ks = list(g); o = {'n': len(d), 'seasons': len(ks)}
                for k in ('y1', 'y2', 'y3', 'v12', 'v24'):
                    ok = [z for z in ks if g[z][k + '_r'].notna().any()]; bs = [ratio(pd.concat([g[ok[i]] for i in rng.integers(0, len(ok), len(ok))]), k) for _ in range(1000)]; o[k] = {'ratio': round(ratio(d, k), 2), 'ci': [round(float(q), 2) for q in np.percentile(bs, [2.5, 97.5])], 'seasons': len(ok)}
                out[f'{nm}_{fm}_{"samePosition" if same else "anyPosition"}'] = o; print(nm, fm, same, o)
    c = pd.read_parquet('/tmp/b-valuation/cohorts.parquet'); d = matched(c); print({p: {k: round(ratio(d[d.pos == p], k), 2) for k in ('y1', 'y2', 'y3', 'v12', 'v24')} | {'n': int((d.pos == p).sum())} for p in POS})
    out['byPosition_page_sf'] = {p: {k: round(ratio(d[d.pos == p], k), 2) for k in ('y1', 'y2', 'y3', 'v12', 'v24')} | {'n': int((d.pos == p).sum())} for p in POS}
    save('rookies.json', {'_meta': {'label': 'REAL', 'what': 'first-year players in the August top 150 against same-day veterans within 15 percent in price; ratio of sums', 'keys': 'y1..y3 = value above replacement in year 1..3 (each year alone); v12, v24 = consensus price 12 and 24 months later'}, **out})
