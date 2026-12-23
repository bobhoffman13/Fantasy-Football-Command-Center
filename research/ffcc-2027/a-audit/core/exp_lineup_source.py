"""REAL history, synthetic rosters: what does it cost to set a lineup from dynasty or season ranks
(what the app does when no weekly file applies) instead of this week's ranks?

Step 1 of 2: writes compact point-in-time inputs to /tmp/a-core/lineups/<season>.json (never committed).
Step 2 is exp-lineup-source.mjs, which sets lineups with the app's own optimizer.
  python3 -W ignore research/ffcc-2027/a-audit/core/exp_lineup_source.py
"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../../shared/py'))
import numpy as np, pandas as pd, ffdata as f

OUT = '/tmp/a-core/lineups'; os.makedirs(OUT, exist_ok=True)
NV = f.DATA + '/nflverse/'
FIX = {'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS'}
pages = f.ecr(['weekly-op', 'dynasty-op', 'dynasty-overall', 'redraft-overall', 'redraft-op'])
pages = pages[pages.gsis_id.notna()]
g = f.games(); g = g[g.game_type == 'REG']
pw = f.player_weeks(2020, 2026)
pts = pw.set_index(['season', 'week', 'gsis_id']).pts.groupby(level=[0, 1, 2]).sum()


def snap(page, date, tol=21):
    s = pages[(pages.page_type == page) & (pages.scrape_date <= date)]
    if s.empty: return {}
    d = s.scrape_date.max()
    if (pd.Timestamp(date) - d).days > tol: return {}
    s = s[s.scrape_date == d].sort_values('ecr')
    return {k: i + 1 for i, k in enumerate(s.drop_duplicates('gsis_id').gsis_id)}


for season in range(2020, 2027):
    cal = g[g.season == season].groupby('week').gameday.agg(['min', 'max'])
    kick = cal['min'].iloc[0]
    pre = {p: snap(p, kick, tol=45) for p in ('dynasty-op', 'dynasty-overall', 'redraft-overall', 'redraft-op')}
    if not pre['dynasty-op']:  # 2020: the superflex dynasty archive starts in mid October
        first = pages[(pages.page_type == 'dynasty-op') & (pages.scrape_date.dt.year == season)].scrape_date.min()
        pre = {p: snap(p, first, tol=45) for p in pre}
    inj = pd.read_parquet(f'{NV}injuries_{season}.parquet'); inj = inj[inj.report_status.isin(['Out', 'Doubtful'])]
    rw = pd.read_parquet(f'{NV}roster_weekly_{season}.parquet') if os.path.exists(f'{NV}roster_weekly_{season}.parquet') else pd.read_parquet(f'{NV}roster_{season}.parquet')
    pos = rw.dropna(subset=['gsis_id']).drop_duplicates('gsis_id', keep='last').set_index('gsis_id').position
    pool = sorted(set(list(pre['dynasty-op'])[:340]) | set(list(pre['redraft-overall'])[:240]))
    pool = [p for p in pool if pos.get(p) in ('QB', 'RB', 'WR', 'TE', 'FB')]
    team_wk = rw[['gsis_id', 'week', 'team', 'status']].dropna(subset=['gsis_id']).drop_duplicates(['gsis_id', 'week'], keep='last').set_index(['gsis_id', 'week'])
    # nflverse has no roster rows for a team's bye week: take the player's team from the nearest week before (else after).
    seen = {k: sorted(zip(d.week, d.team)) for k, d in team_wk.reset_index().groupby('gsis_id')}

    def team_at(p, wk):
        h = seen.get(p, []); before = [t for w, t in h if w <= wk]
        return before[-1] if before else (h[0][1] if h else None)

    weeks = []
    for wk, c in cal.iterrows():
        sunday = c['max'] - pd.Timedelta(days=1) if c['max'].dayofweek == 0 else c['max']
        if wk > 17: continue
        w = pages[(pages.page_type == 'weekly-op') & (pages.scrape_date >= c['min'] - pd.Timedelta(days=2)) & (pages.scrape_date < sunday)]
        if w.empty: continue
        d = w.scrape_date.max(); w = w[w.scrape_date == d].sort_values('ecr').drop_duplicates('gsis_id')
        weekly = {k: i + 1 for i, k in enumerate(w.gsis_id)}
        dyn, dyn1, red = snap('dynasty-op', d), snap('dynasty-overall', d), snap('redraft-overall', d)
        gw = g[(g.season == season) & (g.week == wk)]
        playing = set(gw.home_team) | set(gw.away_team)
        early = gw[gw.gameday <= d]; done = set(early.home_team) | set(early.away_team)
        out_ids = set(inj[inj.week == wk].gsis_id)
        rows = []
        for p in pool:
            has = (p, wk) in team_wk.index
            t, st = team_at(p, wk), (team_wk.loc[(p, wk)].status if has else None)
            rows.append([pool.index(p), dyn.get(p), dyn1.get(p), red.get(p), weekly.get(p), round(float(pts.get((season, wk, p), 0.0)), 2),
                         int(p in out_ids or (st in ('RES', 'SUS', 'PUP', 'NFI', 'NON', 'EXE', 'RSN', 'RSR'))),  # what an injury tag would show
                         int(t is not None and t not in playing and (not has or st not in ('CUT', 'RET'))), int(t in done if t is not None else 0), int(t is None or st in ('CUT', 'RET', 'DEV'))])
        weeks.append({'week': int(wk), 'scrape': str(d)[:10], 'rows': rows, 'byeTeams': 32 - len(playing)})
    json.dump({'season': season, 'pos': [('RB' if pos[p] == 'FB' else pos[p]) for p in pool],
               'pre': {k: [v.get(p) for p in pool] for k, v in pre.items()}, 'weeks': weeks}, open(f'{OUT}/{season}.json', 'w'))
    print(season, 'players', len(pool), 'weeks', len(weeks), 'bye flags', sum(r[7] for w in weeks for r in w['rows']), 'expected about', round(sum(w['byeTeams'] for w in weeks) / 32 * len(pool)))
