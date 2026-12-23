"""REAL data: how much can go wrong between "yesterday's" injury status and kickoff?

The app keeps Sleeper's player database, injury status included, for up to 24 hours. This measures how often a player
worth starting was still playable on his team's last injury report and then did not dress.

Source: nflverse injuries, weekly rosters, schedule and player stats (CC-BY-4.0). Only aggregates are written.
Worth starting = top 24 QB, 36 RB, 48 WR, 18 TE by half-PPR points per game over his previous 8 games (min. 3).
Also writes the schedule (week -> first and last game day) to /tmp for calendar_fallback.mjs.

    /home/user/ffcc-venv/bin/python -W ignore research/ffcc-2027/a-audit/platform/late_inactives.py
"""
import json, os, sys
from pathlib import Path
import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'shared' / 'py'))
from ffdata import DATA, player_weeks  # noqa: E402

FIRST, LAST = 2021, 2025
TOP = {'QB': 24, 'RB': 36, 'WR': 48, 'TE': 18}
nfl = Path(DATA) / 'nflverse'

games = pd.read_parquet(nfl / 'games.parquet')
reg = games[games.game_type == 'REG']
schedule = reg[reg.season >= 2018].groupby(['season', 'week']).gameday.agg(['min', 'max']).reset_index()
tmp = Path('/tmp/a-platform'); tmp.mkdir(exist_ok=True)
schedule.rename(columns={'min': 'first', 'max': 'last'}).to_json(tmp / 'schedule.json', orient='records')

# Points per game over the previous 8 games, known before the week starts.
pw = player_weeks(FIRST - 1, LAST).sort_values(['gsis_id', 'season', 'week'])
pw['t'] = pw.season * 100 + pw.week
rosters = pd.concat([pd.read_parquet(nfl / f'roster_weekly_{y}.parquet')[['season', 'week', 'game_type', 'team', 'gsis_id', 'position', 'status']]
                     for y in range(FIRST, LAST + 1)])
rosters = rosters[(rosters.game_type == 'REG') & rosters.position.isin(TOP)].dropna(subset=['gsis_id']).drop_duplicates(['season', 'week', 'gsis_id'])
hist = {k: (g.t.to_numpy(), g.pts.to_numpy()) for k, g in pw.groupby('gsis_id')}
def trailing(pid, t):
    if pid not in hist: return np.nan
    ts, p = hist[pid]
    i = np.searchsorted(ts, t)
    last = p[max(0, i - 8):i][ts[max(0, i - 8):i] >= t - 101]  # nothing older than about one season
    return last.mean() if len(last) >= 3 else np.nan
rosters['ppg'] = [trailing(p, s * 100 + w) for p, s, w in zip(rosters.gsis_id, rosters.season, rosters.week)]

# Only teams that play that week; a bye is not a surprise.
plays = pd.concat([reg[['season', 'week', 'home_team']].rename(columns={'home_team': 'team'}), reg[['season', 'week', 'away_team']].rename(columns={'away_team': 'team'})])
rosters = rosters.merge(plays, on=['season', 'week', 'team'])
rosters = rosters[rosters.status.isin(['ACT', 'INA'])].dropna(subset=['ppg'])  # on the 53, so an owner could start him
rosters['rk'] = rosters.groupby(['season', 'week', 'position']).ppg.rank(ascending=False, method='first')
starters = rosters[rosters.rk <= rosters.position.map(TOP)].copy()

inj = pd.concat([pd.read_parquet(nfl / f'injuries_{y}.parquet')[['season', 'week', 'game_type', 'gsis_id', 'report_status']] for y in range(FIRST, LAST + 1)])
inj = inj[inj.game_type == 'REG'].drop_duplicates(['season', 'week', 'gsis_id'], keep='last')
starters = starters.merge(inj[['season', 'week', 'gsis_id', 'report_status']], on=['season', 'week', 'gsis_id'], how='left')
starters['report'] = starters.report_status.where(starters.report_status.isin(['Questionable', 'Doubtful', 'Out']), 'none')
starters['inactive'] = (starters.status == 'INA').astype(int)
# The app starts everybody who is not Out or Doubtful, so these two groups are what a stale copy gets wrong.
starters['surprise'] = starters.inactive * starters.report.isin(['none', 'Questionable'])

rng = np.random.default_rng(7)
seasons = np.arange(FIRST, LAST + 1)
def ci(frame, col):  # resamples whole seasons; only five of them, so treat the range as rough
    s = frame.groupby('season')[col].agg(['sum', 'size']).reindex(seasons)
    b = [s.loc[rng.choice(seasons, len(seasons))].sum() for _ in range(2000)]
    v = [x['sum'] / x['size'] for x in b]
    return [round(float(np.quantile(v, q)), 4) for q in (.025, .975)]
def rate(frame, col='inactive'):
    return {'n': int(len(frame)), 'share': round(float(frame[col].mean()), 4), 'ci95_by_season': ci(frame, col)}

out = {
    '_meta': {'label': 'REAL', 'source': 'nflverse injuries, roster_weekly, games, player stats (CC-BY-4.0)', 'seasons': f'{FIRST}-{LAST}, regular season',
              'worth_starting': 'top 24 QB, 36 RB, 48 WR, 18 TE by half-PPR points per game over the previous 8 games',
              'caveats': 'The final team report is the last one before the game (Friday for Sunday games). Sleeper may show some late scratches earlier through its own news feed. Five seasons only.'},
    'inactive_by_final_report': {k: rate(g) for k, g in starters.groupby('report')},
    'surprise_per_player_week': rate(starters, 'surprise'),
}
share = out['surprise_per_player_week']['share']
out['expected_per_week_for_45_starters'] = round(45 * share, 2)  # five leagues times nine offensive starters
per_week = starters.groupby(['season', 'week']).surprise.sum()
out['surprises_among_126_players_per_week'] = {'median': float(per_week.median()), 'p10': float(per_week.quantile(.1)), 'p90': float(per_week.quantile(.9))}
(HERE / 'results').mkdir(exist_ok=True)
(HERE / 'results' / 'late_inactives.json').write_text(json.dumps(out, indent=1) + '\n')
print(json.dumps(out, indent=1))
