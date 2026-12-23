"""Shared, point-in-time-aware loaders for the FFCC-2027 research lab.

Raw data is NEVER committed. It lives outside the repository in $FFCC_DATA
(default /home/claude/data) and is re-created by shared/py/fetch_data.sh and
shared/py/extract_dp_history.py.

Sources
  nflverse  stats, snaps, injuries, rosters, schedules, draft, combine  (CC-BY-4.0)
  ffverse   ffopportunity expected fantasy points
  DynastyProcess/data  FantasyPros expert-consensus archive (db_fpecr) and the
            git history of values-players.csv / values-picks.csv

Two leakage traps to know about
  * Weekly consensus snapshots are usually scraped on FRIDAY, after Thursday night's
    game. Use `drop_thursday=True` in weekly_ecr() (the default) for start/sit tests.
  * `values_*_history` rows carry `commit_date`. Only use rows with commit_date <= the
    decision date you are simulating.
"""
from __future__ import annotations
import functools, os
from dataclasses import dataclass, asdict
import numpy as np
import pandas as pd

DATA = os.environ.get('FFCC_DATA', '/home/claude/data')
SKILL = ('QB', 'RB', 'WR', 'TE')


@dataclass(frozen=True)
class Scoring:
    """Sleeper-style scoring. te_bonus is Sleeper's bonus_rec_te (points per TE reception)."""
    pass_yd: float = 0.04
    pass_td: float = 4.0
    pass_int: float = -1.0
    rush_yd: float = 0.1
    rush_td: float = 6.0
    rec: float = 0.5
    rec_yd: float = 0.1
    rec_td: float = 6.0
    fum_lost: float = -2.0
    two_pt: float = 2.0
    te_bonus: float = 0.0


HALF = Scoring()
HALF_TEP = Scoring(te_bonus=0.5)
PPR = Scoring(rec=1.0)


def score(df: pd.DataFrame, s: Scoring = HALF) -> pd.Series:
    g = lambda c: df[c].fillna(0) if c in df else 0.0
    pts = (g('passing_yards') * s.pass_yd + g('passing_tds') * s.pass_td
           + g('passing_interceptions') * s.pass_int
           + g('rushing_yards') * s.rush_yd + g('rushing_tds') * s.rush_td
           + g('receptions') * s.rec + g('receiving_yards') * s.rec_yd + g('receiving_tds') * s.rec_td
           + (g('sack_fumbles_lost') + g('rushing_fumbles_lost') + g('receiving_fumbles_lost')) * s.fum_lost
           + (g('passing_2pt_conversions') + g('rushing_2pt_conversions') + g('receiving_2pt_conversions')) * s.two_pt)
    if s.te_bonus:
        pts = pts + np.where(df['position'].eq('TE'), g('receptions') * s.te_bonus, 0.0)
    return pts


KEEP = ['player_id', 'player_display_name', 'position', 'season', 'week', 'season_type', 'game_id', 'team',
        'opponent_team', 'completions', 'attempts', 'passing_yards', 'passing_tds', 'passing_interceptions',
        'sack_fumbles_lost', 'passing_2pt_conversions', 'carries', 'rushing_yards', 'rushing_tds',
        'rushing_fumbles_lost', 'rushing_2pt_conversions', 'receptions', 'targets', 'receiving_yards',
        'receiving_tds', 'receiving_fumbles_lost', 'receiving_2pt_conversions', 'receiving_air_yards',
        'target_share', 'air_yards_share', 'wopr']


@functools.lru_cache(maxsize=4)
def _weeks_cached(first: int, last: int) -> pd.DataFrame:
    out = []
    for y in range(first, last + 1):
        d = pd.read_parquet(f'{DATA}/nflverse/stats_player_week_{y}.parquet')
        out.append(d[[c for c in KEEP if c in d.columns]])
    df = pd.concat(out, ignore_index=True)
    # FB count as RB; everything else outside the four skill positions is dropped.
    df['position'] = df['position'].replace({'FB': 'RB', 'HB': 'RB'})
    return df[df.position.isin(SKILL)].rename(columns={'player_id': 'gsis_id', 'player_display_name': 'name'})


def player_weeks(first=2012, last=2026, scoring: Scoring = HALF, reg_only=True) -> pd.DataFrame:
    """One row per player-game actually recorded in the stat file, with fantasy points `pts`.
    A player who was active but recorded no stat may be absent: join snap_counts for true zeros."""
    df = _weeks_cached(first, last).copy()
    if reg_only:
        df = df[df.season_type == 'REG']
    df['pts'] = score(df, scoring)
    return df.reset_index(drop=True)


@functools.lru_cache(maxsize=1)
def ids() -> pd.DataFrame:
    d = pd.read_csv(f'{DATA}/dp/db_playerids.csv', dtype=str)
    d = d.rename(columns={'fantasypros_id': 'fp_id'})
    return d


@functools.lru_cache(maxsize=1)
def fp_to_gsis() -> dict:
    d = ids().dropna(subset=['fp_id', 'gsis_id']).drop_duplicates('fp_id')
    return dict(zip(d.fp_id, d.gsis_id))


@functools.lru_cache(maxsize=1)
def games() -> pd.DataFrame:
    g = pd.read_parquet(f'{DATA}/nflverse/games.parquet')
    g['gameday'] = pd.to_datetime(g['gameday'])
    return g


def ecr(pages, first='2019-01-01', last='2026-12-31') -> pd.DataFrame:
    """FantasyPros expert consensus rows for the given page_type value(s), as archived on scrape_date."""
    import duckdb
    if isinstance(pages, str):
        pages = [pages]
    q = ','.join(f"'{p}'" for p in pages)
    df = duckdb.connect().sql(f"""select page_type, ecr_type, player, id as fp_id, pos, team, ecr, sd, best, worst, scrape_date
        from '{DATA}/dp/db_fpecr.parquet' where page_type in ({q})
        and scrape_date between '{first}' and '{last}'""").df()
    df['scrape_date'] = pd.to_datetime(df['scrape_date'])
    df['gsis_id'] = df['fp_id'].map(fp_to_gsis())
    return df


def snapshot_before(df: pd.DataFrame, date) -> pd.DataFrame:
    """Latest snapshot at or before `date` (point-in-time view)."""
    d = pd.Timestamp(date)
    dates = df.loc[df.scrape_date <= d, 'scrape_date']
    return df[df.scrape_date == dates.max()].copy() if len(dates) else df.iloc[0:0].copy()


def week_window(season: int, week: int):
    """(first kickoff date, last game date) of a regular-season week."""
    g = games()
    x = g[(g.season == season) & (g.week == week) & (g.game_type == 'REG')].gameday
    return x.min(), x.max()


def weekly_ecr(first=2020, last=2026, drop_thursday=True) -> pd.DataFrame:
    """Weekly positional consensus joined to (season, week). A snapshot is assigned to the week whose
    games it precedes: the latest scrape after the previous week ended and no later than Saturday."""
    e = ecr(['weekly-qb', 'weekly-rb', 'weekly-wr', 'weekly-te'])
    g = games()
    g = g[(g.game_type == 'REG') & g.season.between(first, last)]
    cal = g.groupby(['season', 'week']).gameday.agg(['min', 'max']).reset_index()
    out = []
    for r in cal.itertuples():
        sunday = r.max - pd.Timedelta(days=1) if r.max.dayofweek == 0 else r.max
        lo, hi = r.min - pd.Timedelta(days=2), sunday - pd.Timedelta(days=1)
        s = e[(e.scrape_date >= lo) & (e.scrape_date <= hi)]
        if s.empty:
            continue
        s = s[s.scrape_date == s.scrape_date.max()].copy()
        s['season'], s['week'] = r.season, r.week
        if drop_thursday:
            early = g[(g.season == r.season) & (g.week == r.week) & (g.gameday <= s.scrape_date.iloc[0])]
            teams = set(early.home_team) | set(early.away_team)
            fix = {'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS'}
            s = s[~s.team.replace(fix).isin(teams)]
        out.append(s)
    d = pd.concat(out, ignore_index=True)
    d['pos'] = d.page_type.str[-2:].str.upper()
    return d


@functools.lru_cache(maxsize=1)
def dp_values() -> pd.DataFrame:
    """Weekly dynasty value snapshots 2020-04..2026-12 (1QB and 2QB). `commit_date` is point-in-time proof."""
    p = pd.read_parquet(f'{DATA}/dp/values_players_history.parquet')
    p = p[p.value_2qb.notna()].copy()
    for c in ['ecr_1qb', 'ecr_2qb', 'ecr_pos', 'value_1qb', 'value_2qb', 'age', 'draft_year']:
        p[c] = pd.to_numeric(p[c], errors='coerce')
    p['commit_date'] = pd.to_datetime(p['commit_date'])
    p['gsis_id'] = p['fp_id'].map(fp_to_gsis())
    return p[['player', 'pos', 'team', 'age', 'draft_year', 'ecr_1qb', 'ecr_2qb', 'ecr_pos', 'value_1qb', 'value_2qb',
              'fp_id', 'gsis_id', 'commit_date']].reset_index(drop=True)


@functools.lru_cache(maxsize=1)
def sf_values() -> pd.DataFrame:
    """PREFERRED Superflex dynasty value series: the raw superflex consensus page, 2020-10-16 to 2026-12-18, mapped to
    values. dp_values() changes method between 2021-04-23 and 2021-05-12 (its earlier 2QB column is modelled from the
    1QB page, quarterbacks 10 to 25 ranks too high), so changes that straddle May 2021 are partly an artefact there."""
    d = ecr(['dynasty-op'])
    d = d[d.pos.isin(SKILL)].rename(columns={'scrape_date': 'commit_date', 'ecr': 'ecr_2qb'})
    d['value_2qb'] = dp_value_from_ecr(d.ecr_2qb)
    return d[['player', 'pos', 'team', 'ecr_2qb', 'sd', 'value_2qb', 'fp_id', 'gsis_id', 'commit_date']].reset_index(drop=True)


def dp_value_from_ecr(e):
    """DynastyProcess's published exponential: value ~ 10500*exp(-0.0235*ecr) (refit on the 2026-12-18 file)."""
    return 10376.0 * np.exp(-0.02343 * np.asarray(e, dtype=float))


@functools.lru_cache(maxsize=1)
def dp_picks() -> pd.DataFrame:
    """Weekly rookie-pick value snapshots. Adds pick_season, round, slot (exact) or bucket (Early/Mid/Late/any)."""
    k = pd.read_parquet(f'{DATA}/dp/values_picks_history.parquet')
    k = k[k.player.notna()].copy()
    for c in ['ecr_1qb', 'ecr_2qb']:
        k[c] = pd.to_numeric(k[c], errors='coerce')
    m = k.player.str.extract(r'^(?P<ps>\d{4}) (?:Pick (?P<r1>\d)\.(?P<slot>\d+)|(?:(?P<bucket>Early|Mid|Late) )?(?P<r2>\d)(?:st|nd|rd|th))$')
    k['pick_season'] = pd.to_numeric(m.ps)
    k['round'] = pd.to_numeric(m.r1.fillna(m.r2))
    k['slot'] = pd.to_numeric(m.slot)
    k['bucket'] = m.bucket.where(m.slot.isna()).fillna('any').where(m.slot.isna())
    k['commit_date'] = pd.to_datetime(k['commit_date'])
    k['value_2qb'] = dp_value_from_ecr(k.ecr_2qb)
    k['value_1qb'] = dp_value_from_ecr(k.ecr_1qb)
    return k[['player', 'pick_season', 'round', 'slot', 'bucket', 'ecr_1qb', 'ecr_2qb', 'value_1qb', 'value_2qb',
              'commit_date']].reset_index(drop=True)


def cluster_bootstrap(df, cluster, stat, n=2000, seed=7):
    """Percentile CI that resamples whole clusters (seasons, players), not rows."""
    rng = np.random.default_rng(seed)
    groups = [g for _, g in df.groupby(cluster)]
    vals = []
    for _ in range(n):
        pick = rng.integers(0, len(groups), len(groups))
        vals.append(stat(pd.concat([groups[i] for i in pick], ignore_index=True)))
    return float(np.percentile(vals, 2.5)), float(np.percentile(vals, 97.5))
