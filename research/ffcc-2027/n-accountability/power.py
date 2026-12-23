"""How many decisions does it take to tell skill from luck? REAL data, 2020 to 2026 week 15.

Start/sit: two startable players at the same position, in the same week, close in weekly expert consensus.
We measure the average edge of the higher-ranked player, the spread of the difference, how often he actually
wins, and from that the number of decisions needed to detect a given true edge (80% power, two-sided 5%).
Only weeks where both players recorded a game are used, so this is the edge between two ACTIVE players.
"""
import json, pathlib, sys
import numpy as np, pandas as pd
sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / 'shared' / 'py'))
import ffdata as f
OUT = pathlib.Path(__file__).parent / 'results'
START = {'QB': 24, 'RB': 36, 'WR': 48, 'TE': 18}
e = f.weekly_ecr(2020, 2026).sort_values(['season', 'week', 'pos', 'ecr']).drop_duplicates(['season', 'week', 'pos', 'gsis_id'])
e['r'] = e.groupby(['season', 'week', 'pos']).cumcount() + 1
pw = f.player_weeks(2020, 2026)[['season', 'week', 'gsis_id', 'pts']]
d = e.merge(pw, on=['season', 'week', 'gsis_id'], how='inner')
d = d[d.r <= d.pos.map(START)]
rows = []
for (s, w, p), g in d.groupby(['season', 'week', 'pos']):
    r, y = g.r.to_numpy(), g.pts.to_numpy()
    i, j = np.triu_indices(len(g), 1)
    gap = np.abs(r[j] - r[i]); hi = np.where(r[i] < r[j], i, j); lo = np.where(r[i] < r[j], j, i)
    rows.append(pd.DataFrame({'season': s, 'week': w, 'pos': p, 'gap': gap, 'diff': y[hi] - y[lo]}))
q = pd.concat(rows, ignore_index=True)
q['bucket'] = pd.cut(q.gap, [0, 3, 8, 15, 48], labels=['1-3 spots', '4-8', '9-15', '16+'])
res = {'_meta': {'evidence': 'REAL', 'source': 'nflverse results; FantasyPros weekly consensus via DynastyProcess archive (Thursday games removed)', 'seasons': '2020 to 2026 week 15', 'pairs': int(len(q)), 'scoring': 'half-PPR', 'limit': 'Both players active. Pairs within a week overlap, so intervals resample whole seasons (7).'}, 'pairs': [], 'needed': []}
for (p, b), g in list(q.groupby(['pos', 'bucket'], observed=True)) + [(('All', b), g) for b, g in q.groupby('bucket', observed=True)]:
    m = lambda x: float(x['diff'].mean()); win = lambda x: float(((x['diff'] > 0) + 0.5 * (x['diff'] == 0)).mean())
    per = g.groupby('season')['diff'].agg(['sum', 'size']); wn = g.assign(w=(g['diff'] > 0) + 0.5 * (g['diff'] == 0)).groupby('season').w.agg(['sum', 'size'])
    rng = np.random.default_rng(3); idx = rng.integers(0, len(per), (4000, len(per)))
    ci = lambda t: [round(float(v), 3) for v in np.percentile(t['sum'].to_numpy()[idx].sum(1) / t['size'].to_numpy()[idx].sum(1), [2.5, 97.5])]
    res['pairs'].append({'pos': p, 'rankGap': str(b), 'n': int(len(g)), 'meanEdge': round(m(g), 2), 'edgeCI': ci(per), 'sd': round(float(g['diff'].std()), 2), 'higherRankedWins': round(win(g), 3), 'winCI': ci(wn)})
sd = float(q[q.gap <= 3]['diff'].std())
for edge in (0.25, 0.5, 1.0, 2.0, 3.0):
    n = (2.8 * sd / edge) ** 2
    res['needed'].append({'trueEdgePoints': edge, 'decisions': int(round(n)), 'seasonsAt5LeaguesAnd2CallsAWeek': round(n / (5 * 2 * 17), 1)})
res['sdCloseCall'] = round(sd, 2)
(OUT / 'power.json').write_text(json.dumps(res, indent=1))
print(pd.DataFrame(res['pairs']).to_string(index=False)); print(pd.DataFrame(res['needed']).to_string(index=False)); print('sd close', sd)
