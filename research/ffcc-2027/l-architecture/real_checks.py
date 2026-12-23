"""REAL data for three questions about Sunday. Writes results/sunday.json (aggregates only).
1. In which kick-off window do startable players drop out late? -> how many looks at the phone does a week need?
2. Would a clever alarm stay quiet more often than a plain one?   
3. How often would GitHub's schedule, as measured, have started a check in the minutes that matter?

    /home/user/ffcc-venv/bin/python -W ignore research/ffcc-2027/l-architecture/real_checks.py
"""
import json, sys
from pathlib import Path
import numpy as np
import pandas as pd
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'shared' / 'py'))
from ffdata import DATA, player_weeks  # noqa: E402
FIRST, LAST = 2021, 2025
TOP = {'QB': 24, 'RB': 36, 'WR': 48, 'TE': 18}   # same definition of "worth starting" as a-audit/platform/late_inactives.py
nfl = Path(DATA) / 'nflverse'
rng = np.random.default_rng(11)

# --- 1. late drop-outs by kick-off window
games = pd.read_parquet(nfl / 'games.parquet')
g = games[(games.game_type == 'REG') & games.season.between(FIRST, LAST)].copy()
hour = g.gametime.str.slice(0, 2).astype(int)
g['window'] = np.select([g.weekday.isin(['Thursday', 'Wednesday', 'Friday', 'Saturday']), (g.weekday == 'Sunday') & (hour < 12), (g.weekday == 'Sunday') & (hour < 15),
                         (g.weekday == 'Sunday') & (hour < 19), g.weekday == 'Sunday'], ['before Sunday', 'Sunday 9:30 New York', 'Sunday 13:00', 'Sunday 16:05 and 16:25', 'Sunday night'], 'Monday, Tuesday')
plays = pd.concat([g[['season', 'week', 'home_team', 'window']].rename(columns={'home_team': 'team'}), g[['season', 'week', 'away_team', 'window']].rename(columns={'away_team': 'team'})])
pw = player_weeks(FIRST - 1, LAST).sort_values(['gsis_id', 'season', 'week']); pw['t'] = pw.season * 100 + pw.week
hist = {k: (x.t.to_numpy(), x.pts.to_numpy()) for k, x in pw.groupby('gsis_id')}
def trailing(pid, t):
    if pid not in hist: return np.nan
    ts, p = hist[pid]; i = np.searchsorted(ts, t); last = p[max(0, i - 8):i][ts[max(0, i - 8):i] >= t - 101]
    return last.mean() if len(last) >= 3 else np.nan
r = pd.concat([pd.read_parquet(nfl / f'roster_weekly_{y}.parquet')[['season', 'week', 'game_type', 'team', 'gsis_id', 'position', 'status']] for y in range(FIRST, LAST + 1)])
r = r[(r.game_type == 'REG') & r.position.isin(TOP)].dropna(subset=['gsis_id']).drop_duplicates(['season', 'week', 'gsis_id'])
r['ppg'] = [trailing(p, s * 100 + w) for p, s, w in zip(r.gsis_id, r.season, r.week)]
r = r.merge(plays, on=['season', 'week', 'team']); r = r[r.status.isin(['ACT', 'INA'])].dropna(subset=['ppg'])
r['rk'] = r.groupby(['season', 'week', 'position']).ppg.rank(ascending=False, method='first'); s = r[r.rk <= r.position.map(TOP)].copy()
inj = pd.concat([pd.read_parquet(nfl / f'injuries_{y}.parquet')[['season', 'week', 'game_type', 'gsis_id', 'report_status']] for y in range(FIRST, LAST + 1)])
inj = inj[inj.game_type == 'REG'].drop_duplicates(['season', 'week', 'gsis_id'], keep='last')
s = s.merge(inj[['season', 'week', 'gsis_id', 'report_status']], on=['season', 'week', 'gsis_id'], how='left')
s['late'] = ((s.status == 'INA') & ~s.report_status.isin(['Out', 'Doubtful'])).astype(int)
seasons = np.arange(FIRST, LAST + 1)
def by_season(f):   # whole seasons are drawn again; only five of them, so the ranges are rough
    parts = {y: s[s.season == y] for y in seasons}
    v = [f(pd.concat([parts[y] for y in rng.choice(seasons, len(seasons))])) for _ in range(300)]
    return [round(float(np.quantile(v, q)), 3) for q in (.025, .975)]
late = s[s.late == 1]
def share(names): return lambda x: float(x[x.late == 1].window.isin(names).mean())
looks = {'one look, Sunday 85 minutes before 13:00 New York': ['Sunday 13:00', 'Sunday 9:30 New York'][:1],
         'two looks, also before 16:05': ['Sunday 13:00', 'Sunday 16:05 and 16:25'],
         'three looks, also before Sunday night': ['Sunday 13:00', 'Sunday 16:05 and 16:25', 'Sunday night'],
         'four looks, also on Monday': ['Sunday 13:00', 'Sunday 16:05 and 16:25', 'Sunday night', 'Monday, Tuesday']}
out = {'_meta': {'label': 'REAL', 'seasons': f'{FIRST}-{LAST}, regular season', 'source': 'nflverse (CC-BY-4.0), a-audit/platform/results/exposure.json',
                 'worth_starting': 'top 24 QB, 36 RB, 48 WR, 18 TE by half-PPR points per game over the previous 8 games', 'interval': '95%, resampling whole seasons (only five)'},
       'late_dropouts': {'n': int(len(late)), 'startable_player_weeks': int(len(s)), 'share_by_window': {k: {'share': round(float((late.window == k).mean()), 3), 'n': int((late.window == k).sum()), 'ci95': by_season(share([k]))} for k in plays.window.unique()},
                         'caught_by': {k: {'share': round(share(v)(s), 3), 'ci95': by_season(share(v))} for k, v in looks.items()}}}

# --- 2. a clever alarm rings only if one of 45 starters drops out. Real weekly rates; the 45 are treated as independent (ASSUMED).
wk = s.groupby(['season', 'week']).late.mean(); quiet = (1 - wk) ** 45
sun = s[s.window.isin(looks['two looks, also before 16:05'])]; frac = len(sun) / len(s); wk2 = sun.groupby(['season', 'week']).late.mean(); quiet2 = (1 - wk2) ** (45 * frac)
out['clever_alarm'] = {'starters': 45, 'late_dropouts_per_week': round(float(45 * wk.mean()), 2), 'share_of_weeks_without_any': round(float(quiet.mean()), 3), 'share_of_weeks_without_any_in_the_two_sunday_afternoon_windows': round(float(quiet2.mean()), 3), 'weeks': int(len(wk)), 'assumption': '45 starting places, drop-outs independent of each other'}

# --- 3. GitHub's schedule. Chance that a run starts inside a window of W minutes = E[min(gap, W)] / E[gap] (renewal process with the measured gaps).
q = json.loads((HERE.parent / 'a-audit/platform/results/exposure.json').read_text())['alert_job']['minutes_between_runs']
gaps = np.interp((np.arange(20000) + .5) / 20000, [0, .1, .5, .9, 1], [15, q['p10'], q['median'], q['p90'], q['longest']])
out['github_schedule'] = {'measured_gaps_minutes': q, 'method': 'straight lines between the measured quantiles; 361 runs in June and July 2026',
                          'chance_of_a_run_in_the_85_minutes_between_final_list_and_kickoff': round(float(np.minimum(gaps, 85).mean() / gaps.mean()), 3),
                          'chance_with_15_minutes_left_to_react': round(float(np.minimum(gaps, 70).mean() / gaps.mean()), 3),
                          'chance_that_no_run_starts_in_the_4_hours_before': round(float(np.maximum(gaps - 240, 0).mean() / gaps.mean()), 3)}
(HERE / 'results').mkdir(exist_ok=True); (HERE / 'results/sunday.json').write_text(json.dumps(out, indent=1) + '\n'); print(json.dumps({k: v for k, v in out.items() if k != '_meta'}, indent=1))
