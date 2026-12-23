"""Measure what the free data sources really contain (coverage, gaps, freshness, traps).

Every number quoted as REAL in REPORT.md comes from this script. It writes aggregates only.
Usage:  python3 -W ignore research/ffcc-2027/j-data/coverage_check.py [--fetch]
  --fetch  also downloads the small public GitHub release files that shared/py/fetch_data.sh does not
           (participation, FTN charting, Next Gen Stats, college season files) into $FFCC_TMP.
Raw files stay in $FFCC_DATA (default /home/claude/data) and $FFCC_TMP (default /tmp/j-data).
"""
import glob, json, os, subprocess, sys, datetime as dt
import numpy as np
import pandas as pd

DATA = os.environ.get('FFCC_DATA', '/home/claude/data')
TMP = os.environ.get('FFCC_TMP', '/tmp/j-data')
HERE = os.path.dirname(os.path.abspath(__file__))
NV = 'https://github.com/nflverse/nflverse-data/releases/download'
SDV = 'https://github.com/sportsdataverse/sportsdataverse-data/releases/download'
os.makedirs(TMP, exist_ok=True)
SKILL = ['QB', 'RB', 'WR', 'TE']
OUT = {'_meta': {'label': 'REAL, descriptive', 'run_at_utc': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')}}


def get(url, name):
    """Download once. Returns the path, or None when the file does not exist upstream."""
    p = os.path.join(TMP, name)
    if os.path.exists(p) and os.path.getsize(p) > 200:
        return p
    if '--fetch' not in sys.argv:
        return None
    code = subprocess.run(['curl', '-sS', '-L', '-o', p, '-w', '%{http_code}', '--max-time', '180', url],
                          capture_output=True, text=True).stdout.strip()
    if code != '200':
        if os.path.exists(p):
            os.remove(p)
        return None
    return p


def r(x, n=3):
    return None if x is None or pd.isna(x) else round(float(x), n)


# 1. nflverse weekly files -------------------------------------------------------------------------
cov = {}
for name in ['stats_player_week', 'snap_counts', 'injuries', 'roster_weekly']:
    rows = {}
    for f in sorted(glob.glob(f'{DATA}/nflverse/{name}_[0-9]*.parquet')):
        y = f[-12:-8]
        d = pd.read_parquet(f, columns=['week'])
        rows[y] = {'rows': len(d), 'weeks': int(d.week.nunique()), 'last_week': None if d.empty else int(d.week.max())}
    cov[name] = {'first_with_rows': next(k for k, v in rows.items() if v['rows']), 'latest': max(rows), 'latest_detail': rows[max(rows)],
                 'empty_files': [k for k, v in rows.items() if not v['rows']],
                 'seasons_ending_early': [k for k, v in rows.items() if v['rows'] and int(k) < 2026 and v['last_week'] < (22 if int(k) >= 2021 else 21)]}
OUT['nflverse_weekly'] = cov

# 2. Injury reports: is there a time stamp, and more than one state per player-week? -------------------
inj = {}
for y in range(2009, 2027):
    d = pd.read_parquet(f'{DATA}/nflverse/injuries_{y}.parquet')
    dm = d['date_modified'] if 'date_modified' in d else None
    inj[y] = {'rows': len(d), 'has_timestamp': dm is not None, 'timestamp_filled': r(dm.notna().mean()) if dm is not None else 0.0,
              'game_status_filled': r(d.report_status.notna().mean()),
              'max_rows_per_player_week': int(d.groupby(['season', 'week', 'gsis_id', 'team']).size().max())}
OUT['injuries'] = inj

# 3. Depth charts changed source and shape in 2025 --------------------------------------------------------
dc = {}
for y in (2024, 2025, 2026):
    d = pd.read_parquet(f'{DATA}/nflverse/depth_charts_{y}.parquet')
    dc[y] = {'rows': len(d), 'columns': d.shape[1], 'keyed_by': 'dated snapshot' if 'dt' in d else 'week'}
    if 'dt' in d:
        u = pd.to_datetime(d.dt).dt.normalize().drop_duplicates().sort_values()
        dc[y].update(first=str(u.iloc[0])[:10], last=str(u.iloc[-1])[:10], days=len(u), longest_gap_days=int(u.diff().dt.days.max()),
                     gsis_id_filled=r(d.gsis_id.notna().mean()))
OUT['depth_charts'] = dc

# 4. Schedule, closing lines, weather -------------------------------------------------------------------
g = pd.read_parquet(f'{DATA}/nflverse/games.parquet')
done = g[g.home_score.notna()]
todo = g[(g.season == 2026) & g.home_score.isna()]
OUT['games'] = {
    'games': len(g), 'seasons': [int(g.season.min()), int(g.season.max())],
    'spread_and_total_filled_all_years': r((done.spread_line.notna() & done.total_line.notna()).mean()),
    'moneyline_filled_since_2010': r(done[done.season >= 2010].home_moneyline.notna().mean()),
    'temperature_filled': {int(k): r(v, 2) for k, v in done[done.season >= 2018].groupby('season').temp.apply(lambda s: s.notna().mean()).items()},
    'unplayed_2026_with_line_by_week': {int(w): f'{int(x.spread_line.notna().sum())}/{len(x)}' for w, x in todo.groupby('week')},
    'line_columns_with_history': 0,
}
reg = g[(g.season == 2026) & (g.game_type == 'REG')]
bye = {t: [w for w in range(1, 19) if t not in set(reg[reg.week == w].home_team) | set(reg[reg.week == w].away_team)] for t in set(reg.home_team)}
OUT['games']['teams_with_exactly_one_bye_2026'] = f'{sum(len(b) == 1 for b in bye.values())}/{len(bye)}'

# 5. Participation, FTN charting, Next Gen Stats -----------------------------------------------------------
p = {}
for y in (2016, 2022, 2023, 2024, 2025, 2026):
    f = get(f'{NV}/pbp_participation/pbp_participation_{y}.parquet', f'part_{y}.parquet')
    if f:
        d = pd.read_parquet(f, columns=['route', 'time_to_throw', 'was_pressure', 'offense_players'])
        filled = lambda c: r((d[c].notna() & (d[c].astype(str) != '')).mean(), 2)
        p[y] = {'plays': len(d), 'players_on_field_filled': filled('offense_players'), 'target_route_filled': filled('route'), 'pressure_filled': filled('was_pressure')}
    else:
        p[y] = 'no file (2026 is only published after the post-season)' if y == 2026 else 'not downloaded'
OUT['participation'] = p
ftn = {}
for y in range(2021, 2027):
    f = get(f'{NV}/ftn_charting/ftn_charting_{y}.parquet', f'ftn_{y}.parquet')
    if f:
        d = pd.read_parquet(f, columns=['nflverse_game_id', 'week', 'date_pulled'])
        ftn[y] = {'plays': len(d), 'games': int(d.nflverse_game_id.nunique()), 'last_week': int(d.week.max())}
OUT['ftn_charting'] = ftn
ngs = {}
for t in ('passing', 'receiving', 'rushing'):
    f = get(f'{NV}/nextgen_stats/ngs_{t}.parquet', f'ngs_{t}.parquet')
    if f:
        d = pd.read_parquet(f); w = d[(d.week > 0) & (d.season_type == 'REG')]
        ngs[t] = {'seasons': [int(d.season.min()), int(d.season.max())], 'last_week_2026': int(d[d.season == 2026].week.max()),
                  'players_per_week_since_2020': r(w[w.season >= 2020].groupby(['season', 'week']).size().mean(), 1)}
OUT['next_gen_stats'] = ngs

# 6. Combine participation is falling ----------------------------------------------------------------------
c = pd.read_parquet(f'{DATA}/nflverse/combine.parquet')
c = c[c.pos.isin(SKILL)]
OUT['combine_skill_players'] = {int(y): {'n': len(x), 'forty': r(x.forty.notna().mean(), 2), 'cone': r(x.cone.notna().mean(), 2), 'shuttle': r(x.shuttle.notna().mean(), 2)}
                                for y, x in c[c.season.isin([2015, 2019, 2023, 2024, 2025, 2026])].groupby('season')}

dpk = pd.read_parquet(f'{DATA}/nflverse/draft_picks.parquet', columns=['season']); hc = pd.read_parquet(f'{DATA}/nflverse/historical_contracts.parquet', columns=['otc_id'])
OUT['draft_picks'] = {'rows': len(dpk), 'seasons': [int(dpk.season.min()), int(dpk.season.max())]}; OUT['contracts'] = {'rows': len(hc)}
f = get('https://raw.githubusercontent.com/array-carpenter/nfl-draft-data/master/data/combine_pro_day.csv', 'combine_pro_day.csv')
if f:
    q = pd.read_csv(f, low_memory=False); q = q[q.POS_GP.isin(SKILL) & (q.Year == 2026)]
    OUT['combine_plus_pro_day_2026'] = {'n': len(q), 'forty': r(q['40 Yard'].notna().mean(), 2), 'cone': r(q['3Cone'].notna().mean(), 2), 'shuttle': r(q['Shuttle'].notna().mean(), 2)}
e = {y: pd.read_parquet(f'{DATA}/ffo/ep_weekly_{y}.parquet', columns=['week', 'player_id']) for y in (2006, 2026)}
OUT['ffopportunity'] = {'first_season': 2006, 'rows_2006': len(e[2006]), 'last_week_2026': int(pd.to_numeric(e[2026].week).max()), 'rows_without_player_2026': r(e[2026].player_id.isna().mean())}

# 7. DynastyProcess / FantasyPros archive -----------------------------------------------------------------
import duckdb
con = duckdb.connect(); con.execute('PRAGMA threads=1')
fp = f'{DATA}/dp/db_fpecr.parquet'
n, a, b, k = con.sql(f"select count(*), min(scrape_date), max(scrape_date), count(distinct scrape_date) from '{fp}'").fetchall()[0]
w = pd.to_datetime(con.sql(f"select distinct scrape_date from '{fp}' where page_type='weekly-wr'").df().scrape_date).sort_values()
g['gameday'] = pd.to_datetime(g.gameday)
cal = g[(g.game_type == 'REG') & g.season.between(2020, 2026) & g.home_score.notna()].groupby(['season', 'week']).gameday.agg(['min', 'max']).reset_index()
miss = []
for x in cal.itertuples(index=False):
    lo, hi = x[2] - pd.Timedelta(days=4), x[3]
    if not ((w >= lo) & (w <= hi)).any():
        miss.append(f'{x[0]}w{x[1]}')
v = pd.read_parquet(f'{DATA}/dp/values_players_history.parquet', columns=['commit_date'])
u = pd.to_datetime(v.commit_date).drop_duplicates().sort_values().reset_index(drop=True); gap = u.diff().dt.days
now = pd.read_csv(f'{DATA}/dp/values-players.csv', dtype={'fp_id': str})
allids = pd.read_csv(f'{DATA}/dp/db_playerids.csv', dtype=str, low_memory=False)
rec = allids[allids.position.isin(SKILL) & (pd.to_numeric(allids.draft_year, errors='coerce') >= 2018)]
OUT['player_id_map'] = {'rows': len(allids), 'skill_players_entering_since_2018': len(rec), 'share_filled': {c: r(rec[c].notna().mean()) for c in ('sleeper_id', 'gsis_id', 'espn_id', 'pfr_id', 'fantasypros_id', 'cfbref_id', 'ktc_id')}}
ids = allids.dropna(subset=['fantasypros_id']).drop_duplicates('fantasypros_id').set_index('fantasypros_id')
x = now[(now.value_2qb > 0) & now.ecr_2qb.notna()]
slope, icpt = np.polyfit(x.ecr_2qb, np.log(x.value_2qb), 1)
top = now.sort_values('value_2qb', ascending=False).head(300)
OUT['dynastyprocess'] = {
    'consensus_rows': n, 'consensus_first': a, 'consensus_last': b, 'consensus_snapshots': k,
    'weekly_scrape_weekday': w.dt.day_name().value_counts().to_dict(),
    'regular_weeks_played_since_2020': len(cal), 'weeks_without_weekly_consensus': miss,
    'value_snapshots': len(u), 'value_first': str(u.iloc[0])[:10], 'value_last': str(u.iloc[-1])[:10],
    'value_gaps_over_20_days_since_2021': [{'until': str(u[i])[:10], 'days': int(gap[i])} for i in range(1, len(u)) if gap[i] > 20 and u[i].year >= 2021],
    'value_formula': f'{np.exp(icpt):.0f} * exp({slope:.5f} * consensus_rank)',
    'value_formula_r2_log': r(np.corrcoef(x.ecr_2qb, np.log(x.value_2qb))[0, 1] ** 2, 4),
    'top300_with_sleeper_id': r(top.fp_id.map(ids.sleeper_id).notna().mean()),
}

# 8. College production: does it link to drafted players, and are targets complete? ----------------------
col, rate = {}, {}
for y in range(2017, 2027):
    s = set()
    for t in ('receiving', 'rushing', 'passing'):
        f = get(f'{SDV}/espn_cfb_{t}/cfb_{t}_{y}.parquet', f'cfb_{t}_{y}.parquet')
        if f:
            d = pd.read_parquet(f); s |= set(d.player_id.astype('Int64').astype(str))
            if t == 'receiving':
                rate[y] = r(d.comp.sum() / d.targets.sum())
    col[y] = s
if any(col.values()):
    dp = pd.read_parquet(f'{DATA}/nflverse/draft_picks.parquet'); pl = pd.read_parquet(f'{DATA}/nflverse/players.parquet', columns=['gsis_id', 'espn_id']).dropna().drop_duplicates('gsis_id')
    d = dp[dp.position.isin(SKILL) & dp.season.between(2018, 2026)].merge(pl, on='gsis_id', how='left')
    d['espn'] = d.espn_id.astype(str).str.replace(r'\.0$', '', regex=True)
    link = {}
    for s, q in d.groupby('season'):
        hit = q.espn.isin(col.get(s - 1, set())); early = q['round'] <= 3
        link[int(s)] = {'drafted': len(q), 'linked_to_final_college_season': r(hit.mean()), 'rounds_1_to_3': int(early.sum()), 'rounds_1_to_3_linked': r(hit[early].mean())}
    OUT['college_production'] = {'link_by_draft_year': link, 'receptions_per_target_by_season': rate,
                                 'reading': 'A true catch rate is about 0.65. Values far above it mean incomplete passes were not attributed to a target.'}

# 9. A news feed we can make ourselves: day-to-day depth chart changes at fantasy positions, 2026 season -----
d = pd.read_parquet(f'{DATA}/nflverse/depth_charts_2026.parquet', columns=['dt', 'team', 'gsis_id', 'pos_abb', 'pos_rank'])
d = d[d.pos_abb.isin(SKILL) & d.gsis_id.notna() & (d.dt >= '2026-09-08')]
d = d[d.dt.isin(d.groupby(d.dt.str[:10]).dt.max())]                          # last chart of each day
S = {k: dict(zip(zip(x.team, x.pos_abb, x.gsis_id), x.pos_rank.astype(int))) for k, x in d.groupby('dt')}
ch = []
for a, b in zip(sorted(S), sorted(S)[1:]):
    A, B = S[a], S[b]
    starts = lambda q, v: v <= (3 if q[1] == 'WR' else 1)                    # QB1, RB1, TE1, top-3 WR
    ch.append({'moved': sum(1 for q, v in B.items() if q in A and v != A[q]), 'new_starter': sum(1 for q, v in B.items() if starts(q, v) and not starts(q, A.get(q, 99))), 'players': len(B)})
ch = pd.DataFrame(ch)
OUT['own_wire_depth_chart_changes_2026_season'] = {'days': len(ch), 'players_listed_per_day': int(ch.players.median()), 'median_players_moving_per_day': float(ch.moved.median()),
                                                  'median_new_starters_per_day': float(ch.new_starter.median()), 'mean_new_starters_per_day': r(ch.new_starter.mean(), 2)}

# 10. Freshness stamps published with each nflverse release -------------------------------------------------
if '--fetch' in sys.argv:
    OUT['release_last_updated'] = {}
    for t in ('stats_player', 'snap_counts', 'injuries', 'depth_charts', 'rosters', 'pbp_participation', 'nextgen_stats', 'ftn_charting', 'schedules', 'draft_picks', 'combine', 'contracts', 'trades'):
        s = subprocess.run(['curl', '-sS', '-L', '--max-time', '30', f'{NV}/{t}/timestamp.json'], capture_output=True, text=True).stdout
        try:
            OUT['release_last_updated'][t] = json.loads(s)['last_updated']
        except Exception:
            OUT['release_last_updated'][t] = None

os.makedirs(f'{HERE}/results', exist_ok=True)
json.dump(OUT, open(f'{HERE}/results/coverage.json', 'w'), indent=1, default=str)
print(json.dumps(OUT, indent=1, default=str))
