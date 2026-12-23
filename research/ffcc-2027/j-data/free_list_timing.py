"""REAL: when is the free weekly expert list really refreshed? From the commit times of DynastyProcess's public repository.
Usage: python3 -W ignore research/ffcc-2027/j-data/free_list_timing.py     (needs $FFCC_DATA/repos/dpdata)"""
import json, os, subprocess
import pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.environ.get('FFCC_DATA', '/home/claude/data')
log = subprocess.run(['git', '-C', f'{DATA}/repos/dpdata', 'log', '--format=%cI', '--', 'files/fp_latest_weekly.csv'], capture_output=True, text=True, check=True).stdout.split()
t = pd.Series(pd.to_datetime(log, utc=True)).dt.tz_convert('America/New_York'); g = pd.read_parquet(f'{DATA}/nflverse/games.parquet'); g['gameday'] = pd.to_datetime(g.gameday)
g = g[(g.game_type == 'REG') & g.season.between(2021, 2026) & g.home_score.notna()]; out = {}
for s, x in g[g.gameday.dt.dayofweek == 6].groupby('season'):
    r = []
    for d in sorted(x.gameday.unique()):
        d = pd.Timestamp(d, tz='America/New_York'); q = t[(t >= d) & (t < d + pd.Timedelta(hours=24))]; h = (q - d).dt.total_seconds() / 3600; early = h[h < 12.9]
        r.append({'fresh_before_13h': bool(((h >= 6) & (h < 12.9)).any()), 'after_inactives': bool(((h >= 11.5) & (h < 12.9)).any()), 'last_before_kickoff': early.max() if len(early) else None})
    r = pd.DataFrame(r); out[int(s)] = {'sundays': len(r), 'list_from_6_to_13h': int(r.fresh_before_13h.sum()), 'list_after_11h30_when_inactives_are_known': int(r.after_inactives.sum()), 'median_hour_of_last_list_before_13h': None if r.last_before_kickoff.isna().all() else round(float(r.last_before_kickoff.median()), 1), 'sundays_without_any': int(r.last_before_kickoff.isna().sum())}
json.dump({'_meta': {'label': 'REAL', 'clock': 'New York time, regular-season Sundays'}, 'by_season': out}, open(f'{HERE}/results/free_list_timing.json', 'w'), indent=1); print(json.dumps(out))
