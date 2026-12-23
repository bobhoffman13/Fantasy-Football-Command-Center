"""REAL. Do first-year players return more than veterans at the same price? August cohorts, matched on price (within 15 percent, same day)."""
from cohorts import *

KEYS = ('y1', 'y2', 'y3', 'v12', 'v24')


def matched(c, fm='sf', top=150, samepos=False):
    """One row per rookie: his outcome and the mean outcome of the same-day veterans at his price. Unfinished seasons are left out."""
    rows = []
    for _, x in c[(c.kind == 'pre') & (c['first'] <= LAST_FULL)].groupby('cohort'):
        x = x.nlargest(top, f'm_{fm}').reset_index(drop=True); s = x['first'][0]
        col = {**{f'y{h}': f'y_{fm}_started_{h}' for h in (1, 2, 3) if s + h - 1 <= LAST_FULL}, 'v12': f'v12_{fm}', 'v24': f'v24_{fm}'}
        for i in x.index[x.rookie == 1]:
            m = x[(x.rookie == 0) & ((x[f'm_{fm}'] / x[f'm_{fm}'][i] - 1).abs() <= .15)]; m = m[m.pos == x.pos[i]] if samepos else m
            if len(m) >= 2: rows.append({'first': s, 'pos': x.pos[i], **{f'{k}_{who}': v for k, c_ in col.items() for who, v in (('r', x[c_][i]), ('v', m[c_].mean()))}})
    return pd.DataFrame(rows)


def ratio(d, k):
    """Ratio of sums, and a t interval on the log ratio over seasons."""
    d = d.dropna(subset=[k + '_r', k + '_v']); r = d[k + '_r'].sum() / d[k + '_v'].sum() if len(d) else np.nan
    by = d.groupby('first')[[k + '_r', k + '_v']].sum(); m, ci = t_ci(np.log((by[k + '_r'] / by[k + '_v']).clip(lower=.05)))
    return {'ratio': round(float(r), 2), 'ci': ci and [round(float(np.exp(z)), 2) for z in ci], 'seasonsAbove1': f"{int((by[k + '_r'] > by[k + '_v']).sum())}/{len(by)}", 'n': len(d)}


if __name__ == '__main__':
    c = pd.read_parquet(TMP / 'cohorts.parquet'); out = {f'{fm}_{"samePosition" if same else "anyPosition"}': {k: ratio(d, k) for k in KEYS} for fm in ('sf', 'oneqb') for same in (False, True) for d in [matched(c, fm, samepos=same)]}
    d = matched(c); out['byPosition_sf'] = {p: {k: ratio(d[d.pos == p], k) for k in KEYS} for p in POS}
    for k, v in out.items(): print(k, v)
    save('rookies.json', {'_meta': {'label': 'REAL', 'what': 'first-year players in the August top 150 against same-day veterans within 15 percent in price; ratio of sums, t interval on the log ratio over seasons', 'keys': 'y1..y3 = value above replacement in year 1..3 (each year alone); v12, v24 = consensus price 12 and 24 months later'}, **out})
