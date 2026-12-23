"""REAL, descriptive. What share of his dynasty value did a player keep one year later? Gives the dots of "in a year" their shape (later.js).
Source: FantasyPros Superflex dynasty consensus via DynastyProcess, first snapshot of each month, Oct 2020 to Dec 2026 (sf_values()).
Players of the same position, age and price; gone from the list = 0. Every player counts once, however many months he appears. Groups under 10 players are left out.
Also: how far experts disagree about a price, one standard deviation of their ranks as a share of the value (median player of the price band).
Output: twenty equally likely outcomes per group, aggregates only. Run: OMP_NUM_THREADS=1 python k-ux/desk/value-spread.py
"""
import json, sys
from pathlib import Path
here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parents[1] / 'shared' / 'py'))
import numpy as np, pandas as pd, ffdata

AGES = {'QB': [(20, 24), (24, 30), (30, 36)], 'RB': [(20, 24), (24, 26), (26, 29)], 'WR': [(20, 25), (25, 28), (28, 32)], 'TE': [(20, 26), (26, 31)]}
BANDS, MONTHS = [(3500, 99999), (1600, 3500), (700, 1600), (250, 700)], 12
num = lambda s: pd.to_numeric(s, errors='coerce')
born = ffdata.ids()[['fp_id', 'birthdate']].dropna(); born['fp_id'] = num(born.fp_id); born = born.dropna().drop_duplicates('fp_id')
v = ffdata.sf_values().copy(); v['fp_id'] = num(v.fp_id); v['day'] = pd.to_datetime(v.commit_date)
v = v.dropna(subset=['fp_id']).merge(born, on='fp_id'); v['age'] = (v.day - pd.to_datetime(v.birthdate)).dt.days / 365.25; v['m'] = v.day.dt.to_period('M')
m = v.sort_values('day').groupby(['fp_id', 'm']).first().reset_index()[['fp_id', 'm', 'pos', 'age', 'value_2qb', 'ecr_2qb', 'sd']]
later = m[['fp_id', 'm', 'value_2qb']].copy(); later['m'] = later.m - MONTHS
d = m[m.m + MONTHS <= m.m.max()].merge(later, on=['fp_id', 'm'], how='left', suffixes=('', '_later')); d['kept'] = d.value_2qb_later.fillna(0) / d.value_2qb
at, out = (np.arange(20) + .5) / 20, {}
for pos, spans in AGES.items():
    for a, b in spans:
        bands = []
        for lo, hi in BANDS:
            x = d[(d.pos == pos) & d.age.between(a, b, inclusive='left') & d.value_2qb.between(lo, hi, inclusive='left')].sort_values('kept'); n = int(x.fp_id.nunique())
            if n < 10: continue
            w = 1 / x.groupby('fp_id').kept.transform('size').to_numpy(); q = np.interp(at, (np.cumsum(w) - w / 2) / w.sum(), x.kept); bands.append([lo, hi, n, [round(float(t), 2) for t in q]])
            print(pos, a, b, lo, hi, 'players', n, 'mean', round(q.mean(), 2), 'median', round(float(np.median(q)), 2))
        out.setdefault(pos, []).append([a, b, bands])
val, price = (lambda e: 10376 * np.exp(-0.02343 * e)), []
for lo, hi in BANDS:
    z = m[m.value_2qb.between(lo, hi, inclusive='left') & m.sd.notna()]; price.append([lo, hi, round(float(((val(z.ecr_2qb - z.sd) - val(z.ecr_2qb + z.sd)) / 2 / z.value_2qb).median()), 3)])
print('experts disagree by', price)
out['price'] = price
(here / 'later.js').write_text('// REAL, made by value-spread.py: share of his price a player kept after one year, twenty equally likely outcomes by position, age and price. [from age, to age, [[from price, to price, players, outcomes]]]\n'
    '(typeof window === "undefined" ? globalThis : window).DESK_LATER = ' + json.dumps(out, separators=(',', ':')) + ';\n')
