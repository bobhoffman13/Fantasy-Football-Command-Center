"""Real public fantasy leagues: trades, winning bids, weekly line-ups, standings, drafts. Point-in-time consensus attached.

Sources (raw files stay outside the repository; publish aggregates only, never franchise names or league ids)
  MFL   github.com/dynastyprocess/data-mfl_public, licence CC0 1.0. SafeLeagues: 1,838 league-seasons 2019 to mid 2021,
        almost all 12-team dynasty, most Superflex, about 60% with TE premium, full PPR. Trades Feb 2019 to May 2021.
  BBM   github.com/fantasydatapros/best-ball-data-bowl (Underdog Best Ball Mania 2020 to 2022, no explicit licence, public
        contest data). Half-PPR, 12 teams, 18 rounds, 1QB best ball; every pick with the ADP shown at that moment.

Traps
  * MFL leagues are FULL PPR; managers are paying members of one operator, more engaged than an average home league.
  * Superflex consensus only exists from 2020-10-16. Before that use fmt='1qb' for 1QB leagues, or drop the trade.
  * `DP_r_s` is a pick of the CURRENT league year with a known slot, `FP_team_year_round` a future pick without a slot.
  * A player missing from a consensus page is unranked (deep bench), not unknown: `ranked` is False and value is 0.
  * The archive's 2021 season stops in May (trades) and has no standings.
"""
from __future__ import annotations
import functools, glob, os
import numpy as np
import pandas as pd
import ffdata as f

MFL = os.environ.get('FFCC_MFL', '/home/user/dynastyprocess/data-mfl_public')
BBM = os.environ.get('FFCC_BBM', '/home/user/fantasydatapros/best-ball-data-bowl/data')


def _load(kind: str, root='safeleagues') -> pd.DataFrame:
    files = sorted(glob.glob(f'{MFL}/{root}/{kind}/year=*/*.parquet'))
    return pd.concat([pd.read_parquet(x).assign(year=int(x.split('year=')[1][:4])) for x in files], ignore_index=True)


@functools.lru_cache(maxsize=1)
def leagues() -> pd.DataFrame:
    d = _load('league')
    d['league_id'] = d.league_id.astype(int)
    out = pd.DataFrame({'league_id': d.league_id, 'year': d.year, 'size': d.franchise_count.astype(int), 'sf': d.qb_type.eq('2QB/SF'),
                        'tep': d.scoring_flags.str.contains('TEPrem'), 'best_ball': d.best_ball, 'roster_size': d.roster_size,
                        'dynasty': d.league_name.str.contains('Dynasty|Empire', case=False)})
    return out.drop_duplicates(['league_id', 'year']).reset_index(drop=True)


@functools.lru_cache(maxsize=1)
def _ids() -> pd.DataFrame:
    d = f.ids().dropna(subset=['mfl_id']).drop_duplicates('mfl_id')
    return d[['mfl_id', 'fp_id', 'gsis_id', 'name', 'position', 'birthdate', 'draft_year']].rename(columns={'position': 'pos'})


def _with_ids(d: pd.DataFrame) -> pd.DataFrame:
    d = d.drop(columns=[c for c in ('pos', 'name', 'fp_id', 'gsis_id') if c in d]).merge(_ids(), left_on='player_id', right_on='mfl_id', how='left').drop(columns='mfl_id')
    d['pos'] = d.pos.replace({'FB': 'RB'})
    return d


@functools.lru_cache(maxsize=1)
def trades() -> pd.DataFrame:
    """One row per asset that changed hands: trade_id, ts, league_id, year, giver, receiver, kind
    ('player' | 'pick' = current year with slot | 'future' = later year, no slot | 'money' | 'unknown'), ids, pick fields, league flags."""
    t = _load('transactions')
    t = t[t.type.eq('TRADE') & t.type_desc.eq('traded_away')].copy()
    t = t[~(t.duplicated(['league_id', 'timestamp', 'franchise_id', 'player_id']) & t.player_id.fillna('').ne(''))]  # two trades are recorded twice in the raw files
    t['trade_id'] = t.league_id.astype(str) + '-' + (t.timestamp.astype('int64') // 10 ** 6).astype(str)
    p = t.player_id.fillna('')
    t['kind'] = np.select([p.str.fullmatch(r'\d+'), p.str.startswith('DP_'), p.str.startswith('FP_'), p.str.startswith('BB_')],
                          ['player', 'pick', 'future', 'money'], 'unknown')
    dp, fp = p.str.extract(r'^DP_(\d+)_(\d+)$'), p.str.extract(r'^FP_(\d+)_(\d+)_(\d+)$')
    t['pick_round'] = pd.to_numeric(dp[0]).add(1).fillna(pd.to_numeric(fp[2]))
    t['pick_slot'] = pd.to_numeric(dp[1]).add(1)
    t['pick_season'] = pd.to_numeric(fp[1]).where(t.kind.ne('pick'), t.year.astype(float))
    t['pick_orig'] = fp[0]
    t['money'] = pd.to_numeric(p.str.extract(r'^BB_([\d.]+)$')[0], errors='coerce')
    t = _with_ids(t.rename(columns={'franchise_id': 'giver', 'trade_partner': 'receiver', 'timestamp': 'ts'}))
    t = t.merge(leagues(), on=['league_id', 'year'], how='left')
    return t[['trade_id', 'ts', 'league_id', 'year', 'giver', 'receiver', 'kind', 'player_id', 'fp_id', 'gsis_id', 'name', 'pos', 'birthdate', 'draft_year',
              'pick_season', 'pick_round', 'pick_slot', 'pick_orig', 'money', 'size', 'sf', 'tep', 'best_ball', 'roster_size', 'dynasty']]


@functools.lru_cache(maxsize=2)
def _consensus(fmt: str) -> pd.DataFrame:
    """Dated dynasty consensus: snap date, fp_id, ecr, value. fmt 'sf' (from 2020-10-16) or '1qb' (also from 2020-10-16 here)."""
    if fmt == 'sf':
        d = f.sf_values()[['commit_date', 'fp_id', 'ecr_2qb', 'value_2qb']]
        d.columns = ['snap', 'fp_id', 'ecr', 'value']
        return d.dropna(subset=['fp_id']).drop_duplicates(['snap', 'fp_id'])
    d = f.ecr(['dynasty-overall'])
    d = d[d.pos.isin(f.SKILL)][['scrape_date', 'fp_id', 'ecr']]
    d.columns = ['snap', 'fp_id', 'ecr']
    d['value'] = f.dp_value_from_ecr(d.ecr)
    return d.dropna(subset=['fp_id']).drop_duplicates(['snap', 'fp_id'])


def consensus_at(dates, fp_ids, fmt='sf', max_age_days=21) -> pd.DataFrame:
    """Consensus known at each date (latest snapshot at or before it). Columns snap, ecr, value, ranked.
    No usable snapshot: all NaN. Snapshot exists but the player is not on it: value 0, ranked False."""
    c = _consensus(fmt)
    snaps = np.sort(c.snap.unique())
    d = pd.to_datetime(pd.Series(np.asarray(dates))).dt.tz_localize(None) if getattr(pd.Series(np.asarray(dates)).dtype, 'tz', None) is not None else pd.to_datetime(pd.Series(np.asarray(dates)))
    i = np.searchsorted(snaps, d.values.astype(snaps.dtype), side='right') - 1
    snap = pd.Series(np.where(i >= 0, snaps[np.clip(i, 0, None)], np.datetime64('NaT')))
    snap = pd.to_datetime(snap).where((d - pd.to_datetime(snap)).dt.days <= max_age_days)
    out = pd.DataFrame({'snap': snap, 'fp_id': np.asarray(fp_ids)}).merge(c, on=['snap', 'fp_id'], how='left')
    out['ranked'] = out.ecr.notna()
    out['value'] = np.where(out.snap.isna(), np.nan, out.value.fillna(0.0))
    return out[['snap', 'ecr', 'value', 'ranked']]


@functools.lru_cache(maxsize=1)
def bids() -> pd.DataFrame:
    """Winning blind bids only. Losing bids are not in the archive and must not be inferred."""
    t = _load('transactions')
    t = _with_ids(t[t.type.eq('BBID_WAIVER') & t.type_desc.eq('added')].rename(columns={'timestamp': 'ts', 'bbid_spent': 'amount'}))
    return t[['league_id', 'year', 'ts', 'franchise_id', 'fp_id', 'gsis_id', 'name', 'pos', 'draft_year', 'amount']].merge(leagues(), on=['league_id', 'year'], how='left')


def starters(year: int) -> pd.DataFrame:
    """Every rostered player each week of 2019 or 2020: started, best (hindsight optimum), score in that league's own scoring.
    About 1.5 to 2.7 million compact rows. Exclude best_ball leagues when you study line-up decisions."""
    s = pd.concat([pd.read_parquet(x, columns=['league_id', 'week', 'franchise_id', 'player_id', 'starter_status', 'should_start', 'player_score'])
                   for x in sorted(glob.glob(f'{MFL}/safeleagues/starters/year={year}/*.parquet'))], ignore_index=True)
    ids = _ids().assign(pid=lambda d: pd.to_numeric(d.mfl_id, errors='coerce')).dropna(subset=['pid']).set_index('pid')
    pid = pd.to_numeric(s.player_id, errors='coerce')
    out = pd.DataFrame({'league_id': pd.to_numeric(s.league_id).astype('int32'), 'week': pd.to_numeric(s.week).astype('int8'),
                        'franchise_id': pd.to_numeric(s.franchise_id).astype('int16'), 'player_id': pid.fillna(-1).astype('int32'),
                        'started': s.starter_status.eq('starter'), 'best': pd.to_numeric(s.should_start, errors='coerce').eq(1),
                        'score': pd.to_numeric(s.player_score, errors='coerce').astype('float32')})
    for c in ('fp_id', 'gsis_id', 'pos'):
        out[c] = pid.map(ids[c].replace({'FB': 'RB'})).astype('category')
    return out.merge(leagues().query('year == @year')[['league_id', 'sf', 'tep', 'best_ball', 'size', 'dynasty']], on='league_id', how='left')


@functools.lru_cache(maxsize=1)
def standings() -> pd.DataFrame:
    s = _load('standings').drop(columns=['franchise_name'])
    return s.merge(leagues(), on=['league_id', 'year'], how='left')


@functools.lru_cache(maxsize=1)
def drafts() -> pd.DataFrame:
    """Latest draft of each league-year. startup=True when most early picks are veterans, else a rookie draft."""
    d = _load('draft')
    for c in ('round', 'pick'):
        d[c] = pd.to_numeric(d[c], errors='coerce')
    d = _with_ids(d[['league_id', 'year', 'timestamp', 'round', 'pick', 'overall', 'franchise_id', 'player_id']].rename(columns={'timestamp': 'ts'}))
    vet = pd.to_numeric(d.draft_year, errors='coerce') < d.year
    d['startup'] = vet.where(d['round'].le(3)).groupby([d.league_id, d.year]).transform('mean').gt(0.5)
    return d.merge(leagues(), on=['league_id', 'year'], how='left')


def best_ball(year: int, usecols=None, max_files=None) -> pd.DataFrame:
    """Underdog Best Ball Mania regular-season picks for 2021 or 2022 (large: about 90 MB of text per file)."""
    files = sorted(glob.glob(f'{BBM}/{year}/regular_season/**/part_*.csv', recursive=True))[:max_files]
    cols = usecols or ['draft_id', 'draft_time', 'tournament_entry_id', 'player_name', 'position_name', 'projection_adp', 'pick_order', 'overall_pick_number', 'team_pick_number', 'roster_points', 'playoff_team']
    return pd.concat([pd.read_csv(x, usecols=cols) for x in files], ignore_index=True)
