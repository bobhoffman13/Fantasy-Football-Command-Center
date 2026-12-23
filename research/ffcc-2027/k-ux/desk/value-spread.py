"""REAL, descriptive. What share of his dynasty value did a player keep two years later? Gives the twenty dots in calc.js (LATER) their shape.
Source: FantasyPros Superflex dynasty consensus via DynastyProcess, first snapshot of each month, Oct 2020 to Dec 2026 (sf_values()).
Players worth 3,500 to 9,500 at the start; gone from the list = 0. Every player counts once, however many months he appears.
Output: twenty equally likely outcomes per group, aggregates only. Run: OMP_NUM_THREADS=1 python k-ux/desk/value-spread.py
"""
import json, sys
from pathlib import Path
here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parents[1] / 'shared' / 'py'))
import numpy as np, pandas as pd, ffdata

GROUPS = {'QB': [(20, 24), (24, 30)], 'RB': [(20, 24), (24, 26), (26, 28)], 'WR': [(20, 25), (25, 28)]}
num = lambda s: pd.to_numeric(s, errors='coerce')
born = ffdata.ids()[['fp_id', 'birthdate']].dropna(); born['fp_id'] = num(born.fp_id); born = born.dropna().drop_duplicates('fp_id')
v = ffdata.sf_values().copy(); v['fp_id'] = num(v.fp_id); v['day'] = pd.to_datetime(v.commit_date)
v = v.dropna(subset=['fp_id']).merge(born, on='fp_id'); v['age'] = (v.day - pd.to_datetime(v.birthdate)).dt.days / 365.25; v['m'] = v.day.dt.to_period('M')
m = v.sort_values('day').groupby(['fp_id', 'm']).first().reset_index()[['fp_id', 'm', 'pos', 'age', 'value_2qb', 'ecr_2qb', 'sd']]
later = m[['fp_id', 'm', 'value_2qb']].copy(); later['m'] = later.m - 24
d = m[m.m + 24 <= m.m.max()].merge(later, on=['fp_id', 'm'], how='left', suffixes=('', '_later')); d['kept'] = d.value_2qb_later.fillna(0) / d.value_2qb
at, out = (np.arange(20) + .5) / 20, {}
for pos, spans in GROUPS.items():
    for a, b in spans:
        x = d[(d.pos == pos) & d.age.between(a, b, inclusive='left') & d.value_2qb.between(3500, 9500)].sort_values('kept')
        w = 1 / x.groupby('fp_id').kept.transform('size').to_numpy(); q = np.interp(at, (np.cumsum(w) - w / 2) / w.sum(), x.kept)
        out.setdefault(pos, []).append({'to': b, 'n': int(x.fp_id.nunique()), 'q': [round(float(t), 2) for t in q]})
z = m[m.value_2qb.between(4500, 8000) & m.sd.notna()]; val = lambda e: 10376 * np.exp(-0.02343 * e)
price = float(((val(z.ecr_2qb - z.sd) - val(z.ecr_2qb + z.sd)) / 2 / z.value_2qb).median())
meta = {'label': 'REAL', 'what': __doc__.split('\n')[0], 'months': [str(m.m.min()), str(m.m.max())], 'horizonMonths': 24, 'priceSpread': 'median across players worth 4,500 to 8,000 of one standard deviation between experts, as a share of value'}
(here / 'value-spread.json').write_text(json.dumps({'_meta': meta, 'priceSpread': round(price, 3), 'later': out}, indent=1))
for p, g in out.items():
    for r in g: print(p, 'under', r['to'], 'players', r['n'], 'mean', round(np.mean(r['q']), 2), 'median', round(np.median(r['q']), 2), r['q'])
print('price spread', round(price, 3))
