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
SUNDAY = '/tmp/weekly/fp_weekly_history.parquet'  # made by e-models/weekly/extract_weekly_history.py, stays outside the repository


def sunday_ecr():
    """Last consensus committed before Sunday 12:55 New York time, for games that had not kicked off (2021 to 2026).
    The archive used by weekly_ecr() is really from Thursday evening, before Friday's injury news."""
    h = pd.read_parquet(SUNDAY); h['et'] = pd.to_datetime(h.commit_utc, utc=True).dt.tz_convert('America/New_York')
    g = f.games(); g = g[g.game_type == 'REG']; out = []
    for (s, w), x in g[g.season.between(2021, 2026)].groupby(['season', 'week']):
        sun = [d for d in sorted(x.gameday.unique()) if pd.Timestamp(d).dayofweek == 6]
        if not sun: continue
        cut = pd.Timestamp(sun[0]).tz_localize('America/New_York') + pd.Timedelta(hours=12, minutes=55)
        y = h[(h.et <= cut) & (h.et > cut - pd.Timedelta(hours=40))]
        if y.empty: continue
        y = y[y.et == y.et.max()].copy()
        y = y[pd.to_numeric(y.player_game_kickoff_ts, errors='coerce').fillna(9e12) > y.commit_utc.astype('int64') / 1e9] if y.player_game_kickoff_ts.notna().any() else y
        y = y[y.page_pos.str.upper() == y.pos] if 'page_pos' in y and (y.page_pos.str.upper() == y.pos).any() else y
        y['season'], y['week'] = s, w; out.append(y)
    d = pd.concat(out, ignore_index=True); d['gsis_id'] = d.fantasypros_id.astype(str).map(f.fp_to_gsis())
    d['ecr'] = pd.to_numeric(d.ecr, errors='coerce').fillna(pd.to_numeric(d['rank'], errors='coerce'))
    return d.dropna(subset=['gsis_id', 'ecr'])


USE_SUNDAY = '--sunday' in sys.argv; PPR = '--ppr' in sys.argv
START = {'QB': 24, 'RB': 36, 'WR': 48, 'TE': 18}
e = (sunday_ecr() if USE_SUNDAY else f.weekly_ecr(2020, 2026)).sort_values(['season', 'week', 'pos', 'ecr']).drop_duplicates(['season', 'week', 'pos', 'gsis_id'])
e['r'] = e.groupby(['season', 'week', 'pos']).cumcount() + 1
pw = f.player_weeks(2020, 2026, f.PPR if PPR else f.HALF)[['season', 'week', 'gsis_id', 'pts']]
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
res = {'_meta': {'evidence': 'REAL', 'source': 'nflverse results; FantasyPros weekly consensus via the DynastyProcess archive (games already played are removed)', 'seasons': '2020 to 2026 week 15', 'pairs': int(len(q)), 'scoring': 'full PPR' if PPR else 'half-PPR', 'rankTime': 'Sunday morning' if USE_SUNDAY else 'Thursday evening', 'weeks': int(d.groupby(['season', 'week']).ngroups), 'limit': 'Both players active. Pairs within a week overlap, so intervals resample whole seasons. Expert ranks are for full PPR.'}, 'pairs': [], 'needed': []}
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
(OUT / f"power{'_sunday' if USE_SUNDAY else ''}{'_ppr' if PPR else ''}.json").write_text(json.dumps(res, indent=1))
print(pd.DataFrame(res['pairs']).to_string(index=False)); print(pd.DataFrame(res['needed']).to_string(index=False)); print('sd close', sd)
