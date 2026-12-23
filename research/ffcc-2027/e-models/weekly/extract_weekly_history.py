"""Extract dated weekly expert-consensus snapshots from the public DynastyProcess git history.

Why: shared/py/ffdata.weekly_ecr() uses files/db_fpecr.parquet, whose "Friday" scrape_date is a UTC date.
The commits are stamped Thursday 20:00-23:59 New York time (2021-2025), so that consensus predates Friday's
practice report and game designations. The same repository also committed files/fp_latest_weekly.csv up to
twice a day from Aug 2021, including Sunday morning. That is the consensus a manager really uses.

The commit time is kept on every row (point-in-time proof). Output stays OUTSIDE the repository because it
holds player-level expert rankings: $FFCC_WORK/fp_weekly_history.parquet (default /tmp/weekly).
Same source and method as shared/py/extract_dp_history.py. No login, no other site.
"""
import io, os, subprocess, sys, time
import pandas as pd
import numpy as np

DATA = os.environ.get('FFCC_DATA', '/home/claude/data')
WORK = os.environ.get('FFCC_WORK', '/tmp/weekly')
REPO = f'{DATA}/repos/dpdata'
PATH = 'files/fp_latest_weekly.csv'
KEEP = ['page', 'page_pos', 'scrape_date', 'fantasypros_id', 'player_name', 'pos', 'team', 'rank', 'ecr', 'sd', 'best',
        'worst', 'player_opponent', 'player_game_kickoff_ts', 'player_game_status', 'pos_rank', 'start_sit_grade', 'r2p_pts',
        'player_owned_avg']   # share of public leagues in which he is rostered, on that day


def git(*a):
    return subprocess.run(['git', '-C', REPO, *a], capture_output=True, text=True, check=True).stdout


def main():
    os.makedirs(WORK, exist_ok=True)
    log = [l.split('|') for l in git('log', '--format=%H|%cI', '--', PATH).splitlines()]
    d = pd.DataFrame(log, columns=['h', 'utc'])
    d['utc'] = pd.to_datetime(d.utc, utc=True)
    d['et'] = d.utc.dt.tz_convert('America/New_York')
    # in-season only (Sep..Jan 12), Thursday to Monday morning
    m = d.et.dt.month
    d = d[(m >= 9) | ((m == 1) & (d.et.dt.day <= 12))]
    d = d[d.et.dt.dayofweek.isin([2, 3, 4, 5, 6])].sort_values('utc')
    cache = f'{WORK}/fp_blobs'; os.makedirs(cache, exist_ok=True)
    out, bad, t0 = [], 0, time.time()
    for r in d.itertuples():
        fn = f'{cache}/{r.h}.csv'
        if not os.path.exists(fn):
            try:
                txt = git('show', f'{r.h}:{PATH}')
            except subprocess.CalledProcessError:
                bad += 1; continue
            with open(fn, 'w') as fh:
                fh.write(txt)
        try:
            x = pd.read_csv(fn, dtype=str)
        except Exception:
            bad += 1; continue
        x = x[[c for c in KEEP if c in x.columns]].copy()
        x = x[x['pos'].isin(['QB', 'RB', 'WR', 'TE'])] if 'pos' in x else x
        x['commit_utc'] = r.utc
        out.append(x)
        if time.time() - t0 > float(os.environ.get('MAX_S', 540)):
            print('time limit, rerun to continue; done', len(out)); return
    h = pd.concat(out, ignore_index=True)
    for c in ['rank', 'ecr', 'sd', 'best', 'worst', 'r2p_pts', 'player_game_kickoff_ts', 'player_owned_avg']:
        if c in h:
            h[c] = pd.to_numeric(h[c], errors='coerce')
    h.to_parquet(f'{WORK}/fp_weekly_history.parquet.part')
    os.replace(f'{WORK}/fp_weekly_history.parquet.part', f'{WORK}/fp_weekly_history.parquet')   # other workstreams read it
    print('snapshots', len(out), 'bad', bad, 'rows', len(h), h.commit_utc.min(), h.commit_utc.max())


if __name__ == '__main__':
    main()
