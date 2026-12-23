"""Does a self-made news wire (dated depth charts, free licence) run ahead of expert rankings? REAL data.

Idea under test: compare each day's depth chart with the day before and flag players who have just become starters.
If experts take weeks to react, the flag is an edge. If they react by their next update, it is only a convenience.

Event      first day a player is listed as a starter (QB1, RB1, TE1 or top-3 WR) after at least 14 days in which he was not.
Experts    FantasyPros rest-of-season positional consensus, archived weekly by DynastyProcess (Fridays).
Control    the 5 players at the same position ranked closest to him in the same expert list who had no event in the 21 days BEFORE
           and who recorded a stat in the previous 14 days (so injured players do not flatter the comparison).
           (The first version also excluded players with an event in the 21 days AFTER, which peeks into the future.)
Two kinds  'returning' = he was listed as a starter at some earlier date in the data (mostly comebacks from injury, which everybody
           sees coming); 'first time' = never before. The data start in August 2025, so 'first time' is only as good as that.
Check 1    Do the experts keep moving him after their first update? (a list that has caught up should not drift further)
Check 2    Does he beat the points that this week's WEEKLY expert rank implies in his next games? A rest-of-season rank is no
           yardstick for the next game, because many promotions are temporary. Rank-to-points curves come from 2021 to 2024 only.
Interval   95% bootstrap over players. Only two seasons exist (dated depth charts start in August 2025), so treat as a first look.
Usage: python3 -W ignore research/ffcc-2027/m-competitive/wire_vs_experts.py
"""
import json, os, sys
import numpy as np
import pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'shared', 'py'))
import ffdata as f
RNG = np.random.default_rng(5)
POS = ['QB', 'RB', 'WR', 'TE']; CAP = {'QB': 40, 'RB': 90, 'WR': 110, 'TE': 45}
SEASON = {2025: ('2025-09-04', '2025-12-15'), 2026: ('2026-09-08', '2026-12-01')}      # leave room for outcomes

d = pd.concat([pd.read_parquet(f'{f.DATA}/nflverse/depth_charts_{y}.parquet', columns=['dt', 'team', 'gsis_id', 'pos_abb', 'pos_rank']) for y in (2025, 2026)])
d = d[d.pos_abb.isin(POS) & d.gsis_id.notna()]
d['day'] = pd.to_datetime(d.dt.str[:10]); d = d[d.dt.isin(d.groupby('day').dt.max())]
d['starter'] = d.pos_rank.astype(int) <= np.where(d.pos_abb == 'WR', 3, 1)
days = np.array(sorted(d.day.unique()))
events = []
for (g, p), x in d[d.starter].groupby(['gsis_id', 'pos_abb']):
    on = np.array(sorted(x.day.unique()))
    for i, e in enumerate(on):
        prev = on[i - 1] if i else np.datetime64('1900-01-01')
        if (e - prev) / np.timedelta64(1, 'D') <= 14: continue
        if ((days >= e - np.timedelta64(14, 'D')) & (days < e)).sum() < 8: continue       # need a real look-back
        s = next((k for k, (a, b) in SEASON.items() if np.datetime64(a) <= e <= np.datetime64(b)), None)
        if s: events.append({'gsis_id': g, 'pos': p, 'day': pd.Timestamp(e), 'season': s, 'returning': bool(i)})
ev = pd.DataFrame(events)
ros = f.ecr([f'redraft-{p.lower()}' for p in POS], '2025-07-01').dropna(subset=['gsis_id'])
ros['pos'] = ros.page_type.str[-2:].str.upper(); ros = ros.drop_duplicates(['scrape_date', 'pos', 'gsis_id'])
ros['rk'] = ros.groupby(['scrape_date', 'pos']).ecr.rank(method='first')
R = {k: x.set_index('gsis_id').rk for k, x in ros.groupby(['scrape_date', 'pos'])}
scr = np.array(sorted(ros.scrape_date.unique()))
rank = lambda g, p, i: min(R[(pd.Timestamp(scr[i]), p)].get(g, CAP[p]), CAP[p])
near = ev.groupby('gsis_id').day.apply(list).to_dict()

pw = f.player_weeks(2025, 2026); G = f.games(); G = G[G.game_type == 'REG']
long = pd.concat([G[['season', 'week', 'gameday', 'home_team']].rename(columns={'home_team': 'team'}), G[['season', 'week', 'gameday', 'away_team']].rename(columns={'away_team': 'team'})])
P = pw.set_index(['gsis_id', 'season', 'week']).pts.to_dict()
pw = pw.merge(long.drop_duplicates(['season', 'week', 'team']), on=['season', 'week', 'team'], how='left')
played = {g: x.gameday.to_numpy() for g, x in pw.groupby('gsis_id')}
healthy = lambda g, day: g in played and bool(((played[g] < np.datetime64(day)) & (played[g] >= np.datetime64(day - pd.Timedelta(days=14)))).any())

wk = f.weekly_ecr(2021, 2026).dropna(subset=['gsis_id']); wk['rk'] = wk.groupby(['season', 'week', 'pos']).ecr.rank(method='first')
wk = wk.merge(f.player_weeks(2021, 2026)[['season', 'week', 'gsis_id', 'pts']], on=['season', 'week', 'gsis_id'])
curve = {p: np.polyfit(np.log(x.rk), x.pts, 2) for p, x in wk[(wk.season <= 2024) & (wk.rk <= wk.pos.map(CAP))].groupby('pos')}
wk['resid'] = wk.pts - [np.polyval(curve[p], np.log(min(r, CAP[p]))) for p, r in zip(wk.pos, wk.rk)]
wk = wk.merge(G.groupby(['season', 'week']).gameday.max().rename('end').reset_index(), on=['season', 'week'])
W = {g: x.sort_values('end') for g, x in wk[wk.season >= 2025].groupby('gsis_id')}
base_resid = wk[wk.season >= 2025].groupby('pos').resid.mean().to_dict()              # 2025-26 scoring level, removed below
team_on = d.sort_values('day').groupby('gsis_id')[['day', 'team']].apply(lambda x: (x.day.to_numpy(), x.team.to_numpy())).to_dict()


def points_after(g, day, n=4):
    """Mean half-PPR points in the team's next n games after `day`; a missed game counts as zero."""
    if g not in team_on: return np.nan
    dd, tt = team_on[g]; k = np.searchsorted(dd, np.datetime64(day), side='right') - 1
    if k < 0: return np.nan
    w = long[(long.team == tt[k]) & (long.gameday > day) & (long.gameday <= '2026-12-21')].sort_values('gameday').head(n)
    w = w[w.season == w.season.min()] if len(w) else w
    return np.mean([P.get((g, s, k2), 0.0) for s, k2 in zip(w.season, w.week)]) if len(w) >= 2 else np.nan


rows = []
for e in ev.itertuples():
    i0 = np.searchsorted(scr, np.datetime64(e.day), side='right') - 1                  # last list published up to that day
    if i0 < 3 or i0 + 4 >= len(scr): continue
    r0, r1 = rank(e.gsis_id, e.pos, i0), rank(e.gsis_id, e.pos, i0 + 1)
    clean = lambda g: all(not 0 <= (e.day - x).days <= 21 for x in near.get(g, []))
    def controls(i, r):
        s = R[(pd.Timestamp(scr[i]), e.pos)]; s = s[(s <= CAP[e.pos]) & (s.index != e.gsis_id)]
        s = s[[clean(g) and healthy(g, e.day) for g in s.index]]
        return list((s - r).abs().sort_values(kind='stable').index[:5])
    row = {'gsis_id': e.gsis_id, 'pos': e.pos, 'season': e.season, 'r0': r0, 'fantasy_relevant': r0 < CAP[e.pos], 'returning': e.returning}
    c0, c1 = controls(i0, r0), controls(i0 + 1, r1)
    for k in range(-3, 5):
        row[f'k{k}'] = np.log(rank(e.gsis_id, e.pos, i0 + k)) - np.log(r0)
        row[f'c{k}'] = np.mean([np.log(rank(g, e.pos, i0 + k)) - np.log(rank(g, e.pos, i0)) for g in c0])
    row['pts'] = points_after(e.gsis_id, e.day)
    row['pts_c0'] = np.nanmean([points_after(g, e.day) for g in c0]); 
    nxt = pd.Timestamp(scr[i0 + 1]); row['pts_from1'] = points_after(e.gsis_id, nxt); row['pts_c1'] = np.nanmean([points_after(g, nxt) for g in c1])
    row.update(rank_before=rank(e.gsis_id, e.pos, i0 - 3), rank_event=r0, rank_first=r1, rank_fourth=rank(e.gsis_id, e.pos, i0 + 4))
    z = W.get(e.gsis_id); z = z[(z.end > e.day) & (z.season == e.season) & (z.end <= e.day + pd.Timedelta(days=30))] if z is not None else None
    if z is not None and len(z):
        row['weekly_resid_game1'] = z.resid.iloc[0] - base_resid[e.pos]; row['weekly_resid_games_1_4'] = z.resid.iloc[:4].mean() - base_resid[e.pos]; row['weekly_rank_game1'] = z.rk.iloc[0]
    rows.append(row)
q = pd.DataFrame(rows)


def ci(x, col):
    x = x.dropna(subset=[col]); g = [v[col].to_numpy() for _, v in x.groupby('gsis_id')]
    b = [np.concatenate([g[j] for j in RNG.integers(0, len(g), len(g))]).mean() for _ in range(3000)]
    return {'mean': round(float(x[col].mean()), 3), 'lo': round(float(np.percentile(b, 2.5)), 3), 'hi': round(float(np.percentile(b, 97.5)), 3), 'events': len(x), 'players': len(g)}


for k in range(-3, 5): q[f'net{k}'] = q[f'k{k}'] - q[f'c{k}']
q['later'] = q.net4 - q.net1                                                           # movement AFTER the experts' first update
q['edge0'] = q.pts - q.pts_c0; q['edge1'] = q.pts_from1 - q.pts_c1
out = {'_meta': {'label': 'REAL, first look: two seasons', 'negative_means': 'rank change is in log rank against similar players: -0.10 is about 10% better rank', 'events_all': len(q), 'by_season': q.season.value_counts().to_dict()}}
for name, x in [('all', q), ('ranked_by_experts_before', q[q.fantasy_relevant])] + [('ranked_first_time_starters', q[q.fantasy_relevant & ~q.returning]), ('ranked_returning_starters', q[q.fantasy_relevant & q.returning])] + [(p, q[(q.pos == p) & q.fantasy_relevant]) for p in POS]:
    out[name] = {'before_3_updates': ci(x.assign(z=-x['net-3']), 'z'), 'first_update_after': ci(x, 'net1'), 'updates_2_to_4': ci(x, 'later'),
                 'updates_2_to_4_raw_event_players': ci(x.assign(z=x.k4 - x.k1), 'z'), 'updates_2_to_4_raw_controls': ci(x.assign(z=x.c4 - x.c1), 'z'),
                 'next_4_games_points_vs_similar_players_after_first_update': ci(x, 'edge1'),
                 'next_game_points_above_weekly_expert_rank': ci(x, 'weekly_resid_game1'), 'next_4_games_points_above_weekly_expert_rank': ci(x, 'weekly_resid_games_1_4'),
                 'median_rank': {k: float(x[k].median()) for k in ('rank_before', 'rank_event', 'rank_first', 'rank_fourth')}}
os.makedirs(f'{HERE}/results', exist_ok=True); json.dump(out, open(f'{HERE}/results/wire_vs_experts.json', 'w'), indent=1, default=str)
print(json.dumps(out['_meta'], default=str))
for n, x in out.items():
    if n == '_meta': continue
    print('\n', n)
    for k, v in x.items(): print(f"   {k:58s}", f"{v['mean']:7.3f} [{v['lo']:.3f}, {v['hi']:.3f}] events {v['events']} players {v['players']}" if 'mean' in v else v)
