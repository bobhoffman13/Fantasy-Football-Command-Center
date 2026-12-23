"""Second look at "an injury does not open a trade window" (r-real-leagues/markets/windows.py). Own route, same leagues (REAL, 2019 and 2020).
Two things that test leaves out: (1) the teams that lose a starter traded LESS than the others before the injury, so the change counts, not the level;
(2) a team with a good man on the bench has no hole. hole = points of the lost starter minus the best healthy bench player of his position.
Needs /tmp/r1-markets/windows.parquet and /tmp/behaviour/pw_*.parquet. Run: python -I review/2/moment.py   (no names, prints only)"""
import warnings
import numpy as np, pandas as pd
warnings.filterwarnings('ignore')
POS = {0: 'QB', 1: 'RB', 2: 'WR', 3: 'TE'}; e = pd.read_parquet('/tmp/r1-markets/windows.parquet'); parts = []
for y in (2019, 2020):
    d = pd.read_parquet(f'/tmp/behaviour/pw_{y}.parquet', columns=['lg', 'week', 'fr', 'pid', 'pos', 'started', 'gsis', 'why', 'nv']); d = d[d.pos.isin(POS)].sort_values(['lg', 'fr', 'pid', 'week']); g = d.groupby(['lg', 'fr', 'pid'], sort=False); d['pos'] = d.pos.map(POS)
    d['before'] = g.started.shift(1).fillna(False).astype(bool) & g.week.shift(1).eq(d.week - 1); fit = ~d.why.isin(['reserve or cut', 'out or doubtful', 'bye'])
    bench = d[fit & ~d.before].groupby(['lg', 'week', 'fr', 'pos']).nv.max().rename('bench'); q = e[e.year.eq(y)].merge(d[['lg', 'week', 'fr', 'gsis', 'nv']], on=['lg', 'week', 'fr', 'gsis'], how='left').merge(bench.reset_index(), on=['lg', 'week', 'fr', 'pos'], how='left'); parts.append(q)
e = pd.concat(parts, ignore_index=True); e['hole'] = e.nv - e.bench.fillna(0)
def ci(x, v):  # two-way: injured NFL player and league (variances added, the common part taken off)
    r = v - v.mean(); part = lambda key: float((r.groupby(key).sum() ** 2).sum()); s = np.sqrt(max(part(x.event) + part(x.league) - part([x.event, x.league]), part(x.event))) / len(v); return v.mean() - 1.96 * s, v.mean() + 1.96 * s
def line(name, x):
    if len(x) < 100: return print(name, len(x), 'too few')
    out = []
    for what, k in (('gets that position', 'same'), ('trades at all', 'any')):
        a, b = x[f'after_{k}'] - x[f'c_after_{k}'], x[f'before_{k}'] - x[f'c_before_{k}']; v = 100 * (a - b); lo, hi = ci(x, v); w = 100 * a; l2, h2 = ci(x, w); out.append(f'{what}: he {100 * x[f"after_{k}"].mean():.1f}% others {100 * x[f"c_after_{k}"].mean():.1f}%, level {w.mean():+.1f} [{l2:.1f}, {h2:.1f}], CHANGE {v.mean():+.1f} [{lo:.1f}, {hi:.1f}]')
    print(f'{name:46s} n {len(x):5d}, injured {x.event.nunique():2d} | ' + ' | '.join(out))
print('hole in points: quartiles', e.hole.quantile([.25, .5, .75]).round(1).tolist()); big = e.hole >= 5
line('all', e); line('hole of 5 points or more', e[big]); line('hole smaller', e[~big]); line('top half', e[e.top]); line('top half, hole of 5 or more', e[e.top & big]); line('top half, on the reserve list', e[e.top & e.long]); line('top half, reserve list, hole of 5 or more', e[e.top & e.long & big]); line('bottom half, hole of 5 or more', e[~e.top & big])
for y in (2019, 2020): line(f'top half, hole of 5 or more, {y}', e[e.top & big & e.year.eq(y)])
