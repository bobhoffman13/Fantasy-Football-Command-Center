"""How long until a dynasty trade can be judged? REAL dated Superflex consensus values, Nov 2020 to Dec 2026.

For pairs of players the consensus priced within 5% of each other on a date, how far apart are they 1 to 24
months later, how many such swaps would prove a real edge, and does early movement predict the later result?
Players who drop out of the file count at the floor value (no survivorship filtering).
"""
import json, pathlib, sys
import numpy as np, pandas as pd
sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / 'shared' / 'py'))
import ffdata as f
OUT = pathlib.Path(__file__).parent / 'results'; FLOOR = 25.0
# About 28 players were renamed or changed fp_id around their NFL Draft; link them by id first, then by name and position,
# otherwise the old id looks worthless later and exaggerates the spread.
v = f.sf_values(); v = v[v.pos.isin(f.SKILL)].dropna(subset=['fp_id']).copy()
ALIAS = {'cam ward': 'cameron ward', 'gabe davis': 'gabriel davis', 'tank dell': 'nathaniel dell', 'hollywood brown': 'marquise brown'}
v['nm'] = v.player.str.lower().str.replace(r"[.'’]", '', regex=True).str.replace(r'\s+(jr|sr|ii|iii|iv|v)$', '', regex=True).str.strip().replace(ALIAS)
byname = v.dropna(subset=['gsis_id']).drop_duplicates(['nm', 'pos'], keep='last').set_index(['nm', 'pos']).gsis_id
v['key'] = v.gsis_id.fillna(pd.Series(list(zip(v.nm, v.pos)), index=v.index).map(byname.to_dict())).fillna(v.nm + '|' + v.pos)
v = v.drop_duplicates(['key', 'commit_date'])
M = v.pivot(index='commit_date', columns='key', values='value_2qb').sort_index()
days = M.index
def at(date):
    i = days.searchsorted(date, side='right') - 1
    return M.iloc[i].fillna(FLOOR).clip(lower=FLOOR), days[i]
starts = [pd.Timestamp(y, m, 15) for y in range(2020, 2026) for m in (2, 5, 8, 11) if pd.Timestamp(y, m, 15) >= days[0]]
rng = np.random.default_rng(11); rows = []
for t in starts:
    v0, d0 = at(t)
    if (t - d0).days > 21: continue
    pool = v0[(v0 >= 800)].sort_values()
    ids, x = pool.index.to_numpy(), pool.to_numpy()
    pairs = []
    for i in range(len(x)):
        j = i + 1
        while j < len(x) and x[j] <= x[i] * 1.05: pairs.append((i, j)); j += 1
    if len(pairs) > 400: pairs = [pairs[k] for k in rng.choice(len(pairs), 400, replace=False)]
    fut = {}
    for h in (1, 3, 6, 12, 24):
        tt = t + pd.DateOffset(months=h)
        if tt <= days[-1]: fut[h] = at(tt)[0]
    for i, j in pairs:
        a, b = (ids[i], ids[j]) if rng.random() < .5 else (ids[j], ids[i])
        rows.append({'start': t, 'year': t.year, 'v0': (x[i] + x[j]) / 2, **{f'd{h}': float(np.log(s[a] / s[b])) for h, s in fut.items()}, **{f'raw{h}': float(s[a] - s[b]) for h, s in fut.items()}})
d = pd.DataFrame(rows)
res = {'_meta': {'evidence': 'REAL', 'source': 'FantasyPros superflex dynasty consensus via the DynastyProcess archive, mapped to values (expert consensus, not trades)', 'pairs': int(len(d)), 'startDates': len(d.start.unique()), 'startYears': sorted(int(y) for y in d.year.unique()), 'floor': FLOOR, 'minValue': 800}, 'spread': [], 'earlyVsLate': []}
for h in (1, 3, 6, 12, 24):
    c = d.dropna(subset=[f'd{h}']); s = c[f'd{h}'].std(); mad = c[f'd{h}'].abs().median()
    n = lambda e: int(round((2.8 * s / np.log(1 + e)) ** 2))
    res['spread'].append({'months': h, 'pairs': int(len(c)), 'typicalGap': f'{100 * (np.exp(mad) - 1):.0f}%', 'sdLogRatio': round(float(s), 3), 'swapsToProve10pctEdge': n(.10), 'swapsToProve25pctEdge': n(.25)})
for early in (1, 3, 6, 12):
    c = d.dropna(subset=[f'd{early}', 'd24']); c = c[c[f'd{early}'].abs() > 1e-9]
    r = np.corrcoef(c[f'd{early}'], c.d24)[0, 1]; hit = (np.sign(c[f'd{early}']) == np.sign(c.d24)).mean()
    boots = []
    yrs = c.year.unique()
    for _ in range(1000):
        g = pd.concat([c[c.year == y] for y in rng.choice(yrs, len(yrs))]); boots.append((np.sign(g[f'd{early}']) == np.sign(g.d24)).mean())
    res['earlyVsLate'].append({'monthsAfterTrade': early, 'pairs': int(len(c)), 'corrWith24Months': round(float(r), 2), 'sameWinnerAt24Months': round(float(hit), 3), 'ci': [round(float(x), 3) for x in np.percentile(boots, [2.5, 97.5])]})
(OUT / 'trades_power.json').write_text(json.dumps(res, indent=1)); print(json.dumps(res['_meta'])); print(pd.DataFrame(res['spread']).to_string(index=False)); print(pd.DataFrame(res['earlyVsLate']).to_string(index=False))
