"""Build the point-in-time weekly panel used by every experiment in this folder (REAL data).

One row per (season, week, player) for QB/RB/WR/TE in regular-season weeks 2013-2026.
A row exists if the player played, was ranked by weekly consensus, or was on that week's injury report.

Point-in-time rule
  Every history feature is attached with merge_asof(..., allow_exact_matches=False) on key = season*100+week,
  so a row for week w can only see games from weeks < w. Things that are known before kickoff in week w
  (schedule, injury report, reserve list, betting line, consensus snapshot) are kept in separate column groups
  so they can be switched on and off. `build(raw, cutoff)` can be re-run on data truncated at a cutoff week;
  test_weekly.py checks that nothing changes.

Output: $FFCC_WORK/panel.parquet (outside the repository: it contains player-level expert rankings).
"""
from __future__ import annotations
import os, pathlib, sys, time
import numpy as np
import pandas as pd

HERE = pathlib.Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / 'shared' / 'py')]
import ffdata as f  # noqa: E402
from harness import rank_curve  # noqa: E402

DATA, WORK = f.DATA, os.environ.get('FFCC_WORK', '/tmp/weekly')
POS = ['QB', 'RB', 'WR', 'TE']
FIRST, LAST = 2013, 2026          # panel seasons
HIST0 = 2009                      # history starts here (for last-season features)
TEAM = {'OAK': 'LV', 'SD': 'LAC', 'STL': 'LA', 'ARZ': 'ARI', 'BLT': 'BAL', 'CLV': 'CLE', 'HST': 'HOU', 'SL': 'LA',
        'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS'}
fixt = lambda s: s.replace(TEAM)
key = lambda season, week: season.astype(int) * 100 + week.astype(int)

# feature groups (used for ablations)
G_FORM = ['std_n', 'std_pts', 'ew2_pts', 'ew4_pts', 'ew8_pts', 'last_pts', 'prev_ppg', 'prev_g', 'career_g', 'gap_weeks']
G_PRIOR = ['prior', 'prior_is_cons']
G_USAGE = ['ew8_rec', 'ew2_tgt', 'ew4_tgt', 'ew4_tshare', 'ew4_ashare', 'ew2_car', 'ew4_car', 'ew4_cshare', 'ew4_patt', 'ew8_tshare', 'ew8_cshare',
           'std_tshare', 'std_cshare']
G_SNAP = ['ew2_snap', 'ew4_snap', 'last_snap', 'trend_snap']
G_XFP = ['std_xfp', 'ew2_xfp', 'ew4_xfp', 'ew8_xfp', 'last_xfp', 'ew4_xrush', 'ew4_xpass', 'ew4_xrec', 'ew8_fpoe', 'std_fpoe']
G_TEAM = ['tm_xfp4', 'tm_pts4', 'tm_patt4', 'tm_ratt4']
G_OPP = ['opp_allow', 'opp_allow_x', 'home', 'rest', 'week']
G_VEGAS = ['implied', 'spread', 'total']
G_INJ = ['inj_q', 'inj_d', 'inj_o', 'prac_full', 'prac_lim', 'prac_dnp', 'listed', 'vac_same', 'vac_all', 'ret_same', 'qb1_out']
G_BIO = ['age', 'exp', 'draft_pick']
GROUPS = dict(form=G_FORM, prior=G_PRIOR, usage=G_USAGE, snaps=G_SNAP, xfp=G_XFP, team=G_TEAM, opp=G_OPP, vegas=G_VEGAS,
              injury=G_INJ, bio=G_BIO)


def half_xfp(d: pd.DataFrame) -> pd.DataFrame:
    """Half-PPR, 4-point-passing-TD expected points from ffopportunity components (its own total is full PPR)."""
    g = lambda c: d[c].fillna(0).astype(float) if c in d else 0.0
    out = pd.DataFrame(index=d.index)
    out['xpass'] = g('pass_yards_gained_exp') * .04 + g('pass_touchdown_exp') * 4 - g('pass_interception_exp') + 2 * g('pass_two_point_conv_exp')
    out['xrec'] = g('rec_yards_gained_exp') * .1 + g('rec_touchdown_exp') * 6 + .5 * g('receptions_exp') + 2 * g('rec_two_point_conv_exp')
    out['xrush'] = g('rush_yards_gained_exp') * .1 + g('rush_touchdown_exp') * 6 + 2 * g('rush_two_point_conv_exp')
    out['xfp'] = out.xpass + out.xrec + out.xrush
    out['xreceptions'] = g('receptions_exp')
    return out


def load_raw(first=HIST0, last=LAST) -> dict:
    raw = {}
    ps = f.player_weeks(first, last, f.HALF).copy()
    ps['team'], ps['opponent_team'] = fixt(ps.team), fixt(ps.opponent_team)
    ps['pts_ppr'] = f.score(ps, f.PPR)
    ps['rec'] = ps.receptions.fillna(0)
    raw['stats'] = ps[['gsis_id', 'name', 'position', 'season', 'week', 'team', 'opponent_team', 'pts', 'pts_ppr', 'rec', 'targets', 'carries',
                       'attempts', 'target_share', 'air_yards_share', 'receiving_air_yards']]
    ep = []
    for y in range(first, last + 1):
        d = pd.read_parquet(f'{DATA}/ffo/ep_weekly_{y}.parquet')
        x = half_xfp(d)
        x['gsis_id'], x['season'], x['week'] = d.player_id, d.season.astype(int), d.week.astype(int)
        ep.append(x)
    ep = pd.concat(ep, ignore_index=True).dropna(subset=['gsis_id'])
    raw['xfp'] = ep.groupby(['gsis_id', 'season', 'week'], as_index=False).sum()
    pl = pd.read_parquet(f'{DATA}/nflverse/players.parquet')
    p2g = dict(pl.dropna(subset=['pfr_id', 'gsis_id']).drop_duplicates('pfr_id')[['pfr_id', 'gsis_id']].values)
    i = f.ids()
    p2g2 = dict(i.dropna(subset=['pfr_id', 'gsis_id']).drop_duplicates('pfr_id')[['pfr_id', 'gsis_id']].values)
    sn = pd.concat([pd.read_parquet(f'{DATA}/nflverse/snap_counts_{y}.parquet') for y in range(2013, last + 1)], ignore_index=True)
    sn = sn[(sn.game_type == 'REG') & sn.position.isin(POS + ['FB', 'HB'])].copy()
    sn['gsis_id'] = sn.pfr_player_id.map(p2g).fillna(sn.pfr_player_id.map(p2g2))
    sn['team'] = fixt(sn.team)
    sn['position'] = sn.position.replace({'FB': 'RB', 'HB': 'RB'})
    raw['snaps'] = sn.dropna(subset=['gsis_id'])[['gsis_id', 'season', 'week', 'team', 'position', 'offense_snaps', 'offense_pct']].drop_duplicates(['gsis_id', 'season', 'week'])
    pl['pos'] = pl.position.replace({'FB': 'RB', 'HB': 'RB'})
    raw['players'] = pl[['gsis_id', 'birth_date', 'rookie_season', 'draft_pick', 'pos']].dropna(subset=['gsis_id']).drop_duplicates('gsis_id')
    inj = []
    for y in range(2013, last + 1):
        d = pd.read_parquet(f'{DATA}/nflverse/injuries_{y}.parquet')
        d = d[d.game_type == 'REG']
        d['date_modified'] = d['date_modified'] if 'date_modified' in d else pd.NaT
        inj.append(d[['season', 'week', 'team', 'gsis_id', 'position', 'report_status', 'practice_status', 'report_primary_injury', 'practice_primary_injury', 'date_modified']])
    inj = pd.concat(inj, ignore_index=True)
    inj['season'], inj['week'], inj['team'] = inj.season.astype(int), inj.week.astype(int), fixt(inj.team)
    inj['position'] = inj.position.replace({'FB': 'RB', 'HB': 'RB'})
    raw['injuries'] = inj.dropna(subset=['gsis_id']).drop_duplicates(['gsis_id', 'season', 'week'], keep='last')
    ro = []
    for y in range(2013, last + 1):
        d = pd.read_parquet(f'{DATA}/nflverse/roster_weekly_{y}.parquet')
        ro.append(d[d.position.isin(POS + ['FB', 'HB'])][['season', 'week', 'team', 'gsis_id', 'position', 'status', 'game_type']])
    ro = pd.concat(ro, ignore_index=True)
    ro = ro[ro.game_type == 'REG'].dropna(subset=['gsis_id'])
    ro['team'] = fixt(ro.team)
    raw['roster'] = ro.drop_duplicates(['gsis_id', 'season', 'week'], keep='last')
    g = f.games()
    g = g[(g.game_type == 'REG') & g.season.between(first, last)].copy()
    g['home_team'], g['away_team'] = fixt(g.home_team), fixt(g.away_team)
    g['kick'] = pd.to_datetime(g.gameday.dt.strftime('%Y-%m-%d') + ' ' + g.gametime.fillna('13:00')).dt.tz_localize('America/New_York')
    raw['games'] = g
    raw['cons_thu'] = load_thursday()
    raw['cons_sun'] = load_sunday(g)
    raw['pre'] = load_preseason(g)
    raw['ros'] = load_ros(g)
    return raw


def main_slate(g: pd.DataFrame) -> pd.DataFrame:
    """Kickoff with the most games in each week (normally Sunday 1 pm ET)."""
    c = g.groupby(['season', 'week', 'kick']).size().reset_index(name='n').sort_values(['season', 'week', 'n', 'kick'], ascending=[True, True, False, True])
    return c.drop_duplicates(['season', 'week'])[['season', 'week', 'kick']].rename(columns={'kick': 'main_kick'})


def _posrank(d, by='ecr'):
    d = d.sort_values(['season', 'week', 'pos', by]).copy()
    d['prank'] = d.groupby(['season', 'week', 'pos']).cumcount() + 1
    return d


def load_thursday() -> pd.DataFrame:
    """Contract loader (db_fpecr). Its Friday scrape_date is UTC: Thursday 20:00-23:59 New York time."""
    w = f.weekly_ecr(2020, LAST, drop_thursday=False)
    w = w.dropna(subset=['gsis_id']).drop_duplicates(['season', 'week', 'pos', 'gsis_id'])
    w = _posrank(w)
    w['team'] = fixt(w.team)
    return w[['season', 'week', 'pos', 'gsis_id', 'team', 'ecr', 'sd', 'best', 'worst', 'prank', 'scrape_date']]


def load_sunday(g: pd.DataFrame, lag_min=30, max_age_h=40) -> pd.DataFrame:
    """Last snapshot committed at least `lag_min` minutes before the week's main slate."""
    p = f'{WORK}/fp_weekly_history.parquet'
    if not os.path.exists(p):
        raise FileNotFoundError(f'{p}: run extract_weekly_history.py first')
    h = pd.read_parquet(p)
    h['gsis_id'] = h.fantasypros_id.map(f.fp_to_gsis())
    h['team'] = fixt(h.team)
    ms = main_slate(g[g.season >= 2021])
    snaps = pd.DataFrame({'commit_utc': np.sort(h.commit_utc.unique())})
    out = []
    for r in ms.itertuples():
        lim = r.main_kick.tz_convert('UTC')
        c = snaps[(snaps.commit_utc <= lim - pd.Timedelta(minutes=lag_min)) & (snaps.commit_utc >= lim - pd.Timedelta(hours=max_age_h))]
        if c.empty:
            continue
        s = h[h.commit_utc == c.commit_utc.max()].copy()
        s['season'], s['week'] = r.season, r.week
        s['age_h'] = (lim - c.commit_utc.max()).total_seconds() / 3600
        out.append(s)
    d = pd.concat(out, ignore_index=True)
    d = d.dropna(subset=['gsis_id']).drop_duplicates(['season', 'week', 'pos', 'gsis_id'])
    d = _posrank(d)
    return d[['season', 'week', 'pos', 'gsis_id', 'team', 'ecr', 'sd', 'best', 'worst', 'prank', 'commit_utc', 'age_h', 'player_opponent', 'r2p_pts', 'player_owned_avg']]


def load_ros(g: pd.DataFrame) -> pd.DataFrame:
    """Rest-of-season positional consensus (redraft pages, archived Thursday evening New York time). A snapshot belongs to
    week w if it was made after the last game of week w-1 and before the Saturday of week w."""
    e = f.ecr(['redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te'], '2020-10-01')
    e['pos'] = e.page_type.str[-2:].str.upper()
    e = e.dropna(subset=['gsis_id'])
    cal = g[g.season >= 2020].groupby(['season', 'week']).gameday.agg(['min', 'max']).reset_index()
    out = []
    for r in cal.itertuples():
        s = e[(e.scrape_date >= r.min - pd.Timedelta(days=2)) & (e.scrape_date <= r.min + pd.Timedelta(days=2))]
        if s.empty:
            continue
        s = s[s.scrape_date == s.scrape_date.max()]
        out.append(s.assign(season=r.season, week=r.week))
    d = pd.concat(out, ignore_index=True).drop_duplicates(['season', 'week', 'pos', 'gsis_id'])
    d = _posrank(d)
    d['team'] = fixt(d.team)
    return d[['season', 'week', 'pos', 'gsis_id', 'team', 'ecr', 'sd', 'prank', 'scrape_date']].rename(columns={'prank': 'ros_rank', 'ecr': 'ros_ecr', 'sd': 'ros_sd'})


def load_preseason(g: pd.DataFrame) -> pd.DataFrame:
    kick = g[g.week == 1].groupby('season').gameday.min()
    pre = f.ecr(['redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te', 'redraft-offense'])
    rows = []
    for s in range(2020, LAST + 1):
        for pos in POS:
            x = pre[(pre.pos == pos) & (pre.ecr_type == 'rp') & (pre.scrape_date < kick[s]) & (pre.scrape_date > kick[s] - pd.Timedelta(days=45))]
            x = x[x.page_type.isin([f'redraft-{pos.lower()}', 'redraft-offense'])]
            x = x[x.scrape_date == x.scrape_date.max()].sort_values('ecr').drop_duplicates('fp_id')
            x = x.assign(pre_rank=np.arange(1, len(x) + 1), season=s, pos=pos).dropna(subset=['gsis_id'])
            rows.append(x[['season', 'pos', 'gsis_id', 'pre_rank']])
    return pd.concat(rows, ignore_index=True).drop_duplicates(['season', 'gsis_id'])


# ------------------------------------------------------------------ history and as-of joins

def game_history(raw) -> pd.DataFrame:
    """One row per game played (snap or stat), all seasons, sorted by player and time."""
    st = raw['stats'].drop_duplicates(['gsis_id', 'season', 'week'])
    h = st.merge(raw['snaps'].rename(columns={'team': 'team_s', 'position': 'pos_s'}), on=['gsis_id', 'season', 'week'], how='outer')
    h['played'] = h.pts.notna() | (h.offense_snaps.fillna(0) > 0)
    h = h[h.played].copy()
    h['team'] = h.team.fillna(h.team_s)
    h['position'] = h.position.fillna(h.pos_s)
    h = h.merge(raw['xfp'], on=['gsis_id', 'season', 'week'], how='left')
    for c in ['pts', 'pts_ppr', 'rec', 'targets', 'carries', 'attempts', 'target_share', 'air_yards_share', 'xpass', 'xrec', 'xrush', 'xfp', 'xreceptions']:
        h[c] = h[c].fillna(0.0)
    h['snap'] = np.where(h.season >= 2013, h.offense_pct, np.nan)
    tot = h.groupby(['season', 'week', 'team']).carries.transform('sum')
    h['cshare'] = np.where(tot > 0, h.carries / tot, 0.0)
    h['fpoe'] = h.pts - h.xfp
    h['k'] = key(h.season, h.week)
    return h.sort_values(['gsis_id', 'k']).reset_index(drop=True)


def player_asof(h: pd.DataFrame) -> pd.DataFrame:
    """Rolling summaries AFTER each game; later attached to the next weeks with a strict as-of join."""
    g = h.groupby('gsis_id', sort=False)
    o = h[['gsis_id', 'season', 'week', 'k', 'team']].copy()
    ew = {2: ['pts', 'targets', 'carries', 'snap', 'xfp'], 4: ['pts', 'targets', 'target_share', 'air_yards_share', 'carries', 'cshare', 'attempts', 'snap', 'xfp', 'xrush', 'xpass', 'xrec', 'fpoe'],
          8: ['pts', 'rec', 'target_share', 'cshare', 'xfp', 'fpoe']}
    nm = {'pts': 'pts', 'rec': 'rec', 'targets': 'tgt', 'target_share': 'tshare', 'air_yards_share': 'ashare', 'carries': 'car', 'cshare': 'cshare', 'attempts': 'patt',
          'snap': 'snap', 'xfp': 'xfp', 'xrush': 'xrush', 'xpass': 'xpass', 'xrec': 'xrec', 'fpoe': 'fpoe'}
    for hl, cols in ew.items():
        e = g[cols].ewm(halflife=hl, ignore_na=True).mean().reset_index(level=0, drop=True).reindex(h.index)
        for c in cols:
            o[f'ew{hl}_{nm[c]}'] = e[c]
    gs = h.groupby(['gsis_id', 'season'], sort=False)
    o['std_n'] = gs.cumcount() + 1
    for c in ['pts', 'xfp', 'fpoe', 'target_share', 'cshare']:
        o[f'std_{nm[c]}'] = gs[c].cumsum() / o.std_n
    o['std_var'] = gs.pts.expanding().var().reset_index(level=[0, 1], drop=True).reindex(h.index)
    o['last_pts'], o['last_xfp'], o['last_snap'] = h.pts, h.xfp, h.snap
    o['l3_pts'] = g.pts.rolling(3, min_periods=1).mean().reset_index(level=0, drop=True).reindex(h.index)
    o['career_g'] = g.cumcount() + 1
    return o


def season_summary(h: pd.DataFrame) -> pd.DataFrame:
    s = h.groupby(['gsis_id', 'season'], as_index=False).agg(ppg=('pts', 'mean'), xppg=('xfp', 'mean'), g=('pts', 'size'), rec=('rec', 'mean'), position=('position', 'last'), team=('team', 'last'))
    return s


def own_prior(h: pd.DataFrame, players: pd.DataFrame, req: pd.DataFrame) -> pd.DataFrame:
    """Preseason points-per-game prior from public facts only: last two seasons (shrunk), age, draft slot.
    Fitted per position on earlier seasons only (expanding window), predicted for every requested
    (gsis_id, season, pos). Requesting rows explicitly matters: an earlier version only produced a prior for
    players who later played that season, which the point-in-time check caught."""
    s = season_summary(h)
    p = players.set_index('gsis_id')
    l1 = s.assign(season=s.season + 1)[['gsis_id', 'season', 'ppg', 'xppg', 'g']].rename(columns={'ppg': 'p1', 'xppg': 'x1', 'g': 'g1'})
    l2 = s.assign(season=s.season + 2)[['gsis_id', 'season', 'ppg', 'g']].rename(columns={'ppg': 'p2', 'g': 'g2'})
    X = ['s1', 'sx1', 's2', 'm1', 'm2', 'lp', 'young', 'lp_young', 'age_c', 'age2']

    def feats(d):
        d = d.merge(l1, how='left', on=['gsis_id', 'season']).merge(l2, how='left', on=['gsis_id', 'season'])
        bd = pd.to_datetime(d.gsis_id.map(p.birth_date), errors='coerce')
        age = d.season + 0.67 - bd.dt.year - bd.dt.dayofyear / 365
        rook = (d.season - pd.to_numeric(d.gsis_id.map(p.rookie_season), errors='coerce')).clip(0, 20).fillna(3)
        d['lp'] = np.log(pd.to_numeric(d.gsis_id.map(p.draft_pick), errors='coerce').fillna(260))
        for c in ('g1', 'g2'):
            d[c] = d[c].fillna(0)
        d['m1'], d['m2'] = d.g1 / (d.g1 + 4), d.g2 / (d.g2 + 4)       # shrink to zero with few games
        d['s1'], d['sx1'], d['s2'] = d.p1.fillna(0) * d.m1, d.x1.fillna(0) * d.m1, d.p2.fillna(0) * d.m2
        d['young'] = np.exp(-rook / 1.5)
        d['lp_young'] = d.lp * d.young
        d['age_c'] = (age.fillna(26) - 26).clip(-5, 12)
        d['age2'] = d.age_c.clip(lower=0) ** 2
        return d

    s0 = int(s.season.min())
    base = feats(s[['gsis_id', 'season', 'position', 'ppg', 'g']].rename(columns={'ppg': 'y', 'g': 'gy', 'position': 'pos'}))
    req = feats(req[['gsis_id', 'season', 'pos']].drop_duplicates(['gsis_id', 'season']).reset_index(drop=True))
    out = []
    for (sn, pos), te in req.groupby(['season', 'pos']):
        tr = base[(base.season < sn) & (base.season > s0) & (base.pos == pos)]
        if len(tr) < 60:
            continue
        mu, sg = tr[X].mean(), tr[X].std().replace(0, 1)
        w = np.sqrt(np.minimum(tr.gy.to_numpy(float), 12))
        A = np.c_[np.ones(len(tr)), ((tr[X] - mu) / sg).to_numpy()] * w[:, None]
        R = np.eye(A.shape[1]) * 20.0; R[0, 0] = 0
        b = np.linalg.solve(A.T @ A + R, A.T @ (tr.y.to_numpy() * w))
        yh = np.c_[np.ones(len(te)), ((te[X] - mu) / sg).to_numpy()] @ b
        out.append(pd.DataFrame({'gsis_id': te.gsis_id.to_numpy(), 'season': int(sn), 'prior_pos': pos, 'prior_own': np.maximum(yh, 0.3)}))
    return pd.concat(out, ignore_index=True)


def preseason_prior(h, raw, req) -> pd.DataFrame:
    """prior = points per game implied by preseason consensus rank (2020+, curve from earlier seasons only),
    otherwise the own prior. For 2020 (no earlier consensus) the curve comes from own-prior ranks 2013-2019."""
    past = season_summary(h)[['gsis_id', 'season', 'position']].rename(columns={'position': 'pos'})
    past = past[past.season < max(req.season.max(), 2020)]
    own = own_prior(h, raw['players'], pd.concat([req, past], ignore_index=True))
    s = season_summary(h).rename(columns={'ppg': 'y', 'g': 'gy'})[['gsis_id', 'season', 'y', 'gy']]
    own = own.merge(s, how='left', on=['gsis_id', 'season'])
    own['orank'] = own.sort_values('prior_own', ascending=False).groupby(['season', 'prior_pos']).cumcount() + 1
    pre = raw['pre'].merge(s, how='left', on=['gsis_id', 'season'])
    nmax = {'QB': 45, 'RB': 100, 'WR': 130, 'TE': 60}
    out = []
    for sn in sorted(pre.season.unique()):
        for pos in POS:
            tr = pre[(pre.season < sn) & (pre.pos == pos) & (pre.pre_rank <= nmax[pos]) & (pre.gy >= 4)]
            if tr.empty:
                o = own[(own.season < sn) & (own.prior_pos == pos) & (own.orank <= nmax[pos]) & (own.gy >= 4)]
                fn = rank_curve(o.orank, o.y, o.gy)
            else:
                fn = rank_curve(tr.pre_rank, tr.y, tr.gy)
            te = pre[(pre.season == sn) & (pre.pos == pos)]
            out.append(pd.DataFrame({'gsis_id': te.gsis_id.to_numpy(), 'season': sn, 'prior_cons': fn(te.pre_rank)}))
    pc = pd.concat(out, ignore_index=True).drop_duplicates(['gsis_id', 'season'])
    return own[['gsis_id', 'season', 'prior_own']].merge(pc, how='outer', on=['gsis_id', 'season'])


def asof(left: pd.DataFrame, right: pd.DataFrame, by, cols) -> pd.DataFrame:
    """Strictly-earlier as-of join on key k."""
    l = left.reset_index().sort_values('k')
    r = right.sort_values('k')
    m = pd.merge_asof(l, r[[*np.atleast_1d(by), 'k', *cols]], on='k', by=by, allow_exact_matches=False, direction='backward')
    return m.set_index('index').sort_index()


def build(raw: dict, cutoff: int | None = None, first=FIRST) -> pd.DataFrame:
    """cutoff = season*100+week: outcomes of that week and later are removed before anything is computed."""
    if cutoff is not None:
        raw = dict(raw)
        for t in ('stats', 'snaps', 'xfp'):
            raw[t] = raw[t][key(raw[t].season, raw[t].week) < cutoff]
        for t in ('injuries', 'roster', 'cons_thu', 'cons_sun', 'ros'):
            raw[t] = raw[t][key(raw[t].season, raw[t].week) <= cutoff]
        g = raw['games'].copy()
        late = key(g.season, g.week) >= cutoff
        for c in ('home_score', 'away_score', 'result', 'total'):
            g.loc[late, c] = np.nan
        raw['games'] = g
    h = game_history(raw)
    g = raw['games']
    # ---- row universe
    tg = pd.concat([g[['season', 'week', 'home_team', 'away_team', 'kick', 'spread_line', 'total_line', 'home_rest']].set_axis(['season', 'week', 'team', 'opp', 'kick', 'spread', 'total', 'rest'], axis=1).assign(home=1),
                    g[['season', 'week', 'away_team', 'home_team', 'kick', 'spread_line', 'total_line', 'away_rest']].set_axis(['season', 'week', 'team', 'opp', 'kick', 'spread', 'total', 'rest'], axis=1).assign(home=0, spread=lambda d: -d.spread)])
    tg = tg.merge(main_slate(g), on=['season', 'week'])
    u1 = h[['season', 'week', 'gsis_id', 'position', 'team']]
    ct = raw['cons_thu'].rename(columns={'pos': 'pos_t', 'team': 'team_t', 'ecr': 'ecr_t', 'sd': 'esd_t', 'best': 'best_t', 'worst': 'worst_t', 'prank': 'prank_t'}).drop(columns='scrape_date')
    cs = raw['cons_sun'].rename(columns={'pos': 'pos_s', 'team': 'team_s', 'ecr': 'ecr_s', 'sd': 'esd_s', 'best': 'best_s', 'worst': 'worst_s', 'prank': 'prank_s', 'r2p_pts': 'r2p_s', 'player_owned_avg': 'owned_s'}).drop(columns=['commit_utc', 'player_opponent', 'age_h'])
    # a player can sit on two position pages: keep the page where he ranks best
    ct = ct.sort_values('prank_t').drop_duplicates(['season', 'week', 'gsis_id'])
    cs = cs.sort_values('prank_s').drop_duplicates(['season', 'week', 'gsis_id'])
    rs = raw['ros'].sort_values('ros_rank').drop_duplicates(['season', 'week', 'gsis_id'])[['season', 'week', 'gsis_id', 'ros_rank', 'ros_sd']]
    ij = raw['injuries']
    ij = ij[ij.position.isin(POS)]
    k3 = ['season', 'week', 'gsis_id']
    d = pd.concat([u1[k3], ct[k3], cs[k3], ij[k3]]).drop_duplicates()
    if cutoff is not None:   # the decision week itself: everybody on the roster who has history or a ranking
        r0 = raw['roster']; r0 = r0[key(r0.season, r0.week) == cutoff]
        d = pd.concat([d, r0[k3]]).drop_duplicates()
    d = d[d.season >= first].reset_index(drop=True)
    d['season'], d['week'] = d.season.astype(int), d.week.astype(int)
    d = d.merge(u1.rename(columns={'team': 'team_h', 'position': 'pos_h'}), how='left', on=k3)
    d = d.merge(ct, how='left', on=k3).merge(cs, how='left', on=k3).merge(rs, how='left', on=k3)
    ro = raw['roster'].rename(columns={'team': 'team_r', 'position': 'pos_r', 'status': 'rstatus'})[k3 + ['team_r', 'pos_r', 'rstatus']]
    d = d.merge(ro, how='left', on=k3).merge(ij.rename(columns={'team': 'team_i', 'position': 'pos_i'}), how='left', on=k3)
    d['pos_r'] = d.pos_r.replace({'FB': 'RB', 'HB': 'RB'})
    # position known before the game: consensus page, roster, injury report; the box score only as a last resort
    d['pos'] = d.pos_s.fillna(d.pos_t).fillna(d.pos_r.where(d.pos_r.isin(POS))).fillna(d.pos_i).fillna(d.pos_h)
    d['team'] = d.team_h.fillna(d.team_r).fillna(d.team_s).fillna(d.team_t).fillna(d.team_i)
    d = d[d.pos.isin(POS)]
    d = d.merge(tg, how='inner', on=['season', 'week', 'team'])       # drops byes
    d['k'] = key(d.season, d.week)
    d['after_main'] = d.kick >= d.main_kick
    # ---- outcomes
    d = d.merge(h[['season', 'week', 'gsis_id', 'pts', 'pts_ppr', 'rec', 'offense_snaps', 'snap', 'xfp', 'played']].rename(columns={'snap': 'snap_now', 'xfp': 'xfp_now'}), how='left', on=k3)
    d['played'] = d.played.fillna(False).astype(bool)
    # ---- player history (strictly earlier)
    pa = player_asof(h)
    cols = [c for c in pa.columns if c not in ('gsis_id', 'k', 'week')]
    pa = pa.rename(columns={'season': 'h_season', 'team': 'h_team'})
    pa['h_week'] = pa.k % 100
    cols = ['h_season', 'h_week', 'h_team'] + [c for c in cols if c not in ('season', 'team')]
    d = asof(d, pa, 'gsis_id', cols)
    same = d.h_season == d.season
    for c in [c for c in cols if c.startswith('std_')]:
        d.loc[~same, c] = np.nan
    d['std_n'] = d.std_n.fillna(0)
    d['gap_weeks'] = np.where(same, d.week - d.h_week, 20)
    d['trend_snap'] = d.last_snap - d.ew4_snap
    d['career_g'] = d.career_g.fillna(0)
    ss = season_summary(h)
    pv = ss.assign(season=ss.season + 1)[['gsis_id', 'season', 'ppg', 'g']].rename(columns={'ppg': 'prev_ppg', 'g': 'prev_g'})
    d = d.merge(pv, how='left', on=['gsis_id', 'season'])
    d['prev_g'] = d.prev_g.fillna(0)
    pr = preseason_prior(h, raw, d[['gsis_id', 'season', 'pos']])
    d = d.merge(pr, how='left', on=['gsis_id', 'season'])
    floor = {'QB': 8.0, 'RB': 3.0, 'WR': 3.0, 'TE': 2.5}
    d['prior'] = d.prior_cons.fillna(d.prior_own).fillna(d.pos.map(floor))
    d['prior_is_cons'] = d.prior_cons.notna().astype(float)
    # ---- team and opponent form
    h2 = h[h.season >= first - 1]
    tm = h2.groupby(['team', 'season', 'week', 'k'], as_index=False).agg(xfp=('xfp', 'sum'), pts=('pts', 'sum'), patt=('attempts', 'sum'), ratt=('carries', 'sum')).sort_values('k')
    e = tm.groupby('team')[['xfp', 'pts', 'patt', 'ratt']].ewm(halflife=4).mean().reset_index(level=0, drop=True).reindex(tm.index)
    tm[['tm_xfp4', 'tm_pts4', 'tm_patt4', 'tm_ratt4']] = e.to_numpy()
    d = asof(d, tm, 'team', ['tm_xfp4', 'tm_pts4', 'tm_patt4', 'tm_ratt4'])
    # points allowed to a position, relative to what those players normally score (their own 8-game average)
    hh = asof(h2.assign(pos=h2.position), pa[['gsis_id', 'k', 'ew8_pts', 'ew8_xfp']], 'gsis_id', ['ew8_pts', 'ew8_xfp'])
    opp = tg[['season', 'week', 'team', 'opp']]
    hh = hh.merge(opp, on=['season', 'week', 'team'], how='inner')
    al = hh.groupby(['opp', 'pos', 'k'], as_index=False).agg(a=('pts', 'sum'), ax=('xfp', 'sum'), e=('ew8_pts', 'sum'), ex=('ew8_xfp', 'sum')).sort_values('k')
    al['d'], al['dx'] = al.a - al.e, al.ax - al.ex
    q = al.groupby(['opp', 'pos'])[['d', 'dx']].ewm(halflife=6).mean().reset_index(level=[0, 1], drop=True).reindex(al.index)
    al['opp_allow'], al['opp_allow_x'] = q.d, q.dx
    d = asof(d, al, ['opp', 'pos'], ['opp_allow', 'opp_allow_x'])
    # ---- betting line (closing: later than any consensus snapshot)
    d['implied'] = (d.total + d.spread) / 2
    # ---- injury report and vacated or returning usage
    d['listed'] = d.report_status.notna().astype(int) | d.practice_status.fillna('').str.contains('Practice').astype(int)
    st = d.report_status.fillna('')
    d['inj_q'], d['inj_d'], d['inj_o'] = (st == 'Questionable').astype(int), (st == 'Doubtful').astype(int), (st == 'Out').astype(int)
    ps = d.practice_status.fillna('')
    d['prac_full'], d['prac_lim'], d['prac_dnp'] = ps.str.startswith('Full').astype(int), ps.str.startswith('Limited').astype(int), ps.str.startswith('Did Not').astype(int)
    d = vacated(d, raw, pa, tg)
    # ---- bio
    p = raw['players'].set_index('gsis_id')
    bd = pd.to_datetime(d.gsis_id.map(p.birth_date), errors='coerce')
    d['age'] = (pd.to_datetime(d.season.astype(str) + '-09-05') - bd).dt.days / 365.25 + d.week / 52
    d['exp'] = (d.season - pd.to_numeric(d.gsis_id.map(p.rookie_season), errors='coerce')).clip(0, 20)
    d['draft_pick'] = pd.to_numeric(d.gsis_id.map(p.draft_pick), errors='coerce').fillna(260)
    drop = [c for c in d.columns if c.endswith(('_h', '_r', '_i')) and c != 'team_h'] + ['pos_t', 'pos_s', 'team_t', 'team_s']
    return d.drop(columns=[c for c in drop if c in d]).sort_values(['season', 'week', 'pos', 'gsis_id']).reset_index(drop=True)


def vacated(d, raw, pa, tg) -> pd.DataFrame:
    """Expected usage of same-team players who are out this week but played recently (vac_*), or who missed the
    last team game and are not ruled out now (ret_same). Uses the injury report and the reserve list only.
    Game-day inactives (status INA) are NOT used: they are announced 90 minutes before kickoff."""
    ro = raw['roster'][['season', 'week', 'gsis_id', 'team', 'position', 'status']].copy()
    ro['position'] = ro.position.replace({'FB': 'RB', 'HB': 'RB'})
    ro = ro[ro.position.isin(POS)]
    ro['k'] = key(ro.season, ro.week)
    ro = asof(ro, pa, 'gsis_id', ['h_season', 'h_week', 'ew4_xfp', 'ew4_snap'])
    ij = raw['injuries'][['season', 'week', 'gsis_id', 'report_status']]
    ro = ro.merge(ij, how='left', on=['season', 'week', 'gsis_id'])
    ro = ro[ro.h_season == ro.season]
    # team's previous game week
    t = tg[['season', 'week', 'team']].drop_duplicates().sort_values(['team', 'season', 'week'])
    t['prev_w'] = t.groupby(['team', 'season']).week.shift(1)
    ro = ro.merge(t, on=['season', 'week', 'team'], how='inner')
    out = ro.report_status.isin(['Out', 'Doubtful']) | ro.status.isin(['RES', 'SUS', 'PUP', 'RSN', 'NWT', 'EXE'])
    recent = ro.h_week >= ro.prev_w - 1          # played one of the last two team games
    missed_last = ro.h_week < ro.prev_w
    ro['v'] = np.where(out & recent, ro.ew4_xfp.fillna(0), 0.0)
    ro['r'] = np.where(~out & missed_last & (ro.week - ro.h_week <= 8), ro.ew4_xfp.fillna(0), 0.0)
    g1 = ro.groupby(['season', 'week', 'team', 'position'], as_index=False)[['v', 'r']].sum().rename(columns={'position': 'pos', 'v': 'vac_same', 'r': 'ret_same'})
    fl = ro[ro.position != 'QB'].groupby(['season', 'week', 'team'], as_index=False).v.sum().rename(columns={'v': 'vac_all'})
    qb = ro[(ro.position == 'QB')].copy()
    qb['q'] = np.where(out[qb.index] & recent[qb.index] & (qb.ew4_snap > .6), 1, 0)
    q1 = qb.groupby(['season', 'week', 'team'], as_index=False).q.max().rename(columns={'q': 'qb1_out'})
    d = d.merge(g1, how='left', on=['season', 'week', 'team', 'pos']).merge(fl, how='left', on=['season', 'week', 'team']).merge(q1, how='left', on=['season', 'week', 'team'])
    d[['vac_same', 'vac_all', 'ret_same', 'qb1_out']] = d[['vac_same', 'vac_all', 'ret_same', 'qb1_out']].fillna(0)
    # a player's own usage is not vacated for himself
    own = d.merge(ro.assign(own_v=ro.v, own_r=ro.r)[['season', 'week', 'gsis_id', 'own_v', 'own_r']].drop_duplicates(['season', 'week', 'gsis_id']), how='left', on=['season', 'week', 'gsis_id'])
    d['vac_same'] = (d.vac_same - own.own_v.fillna(0).to_numpy()).clip(lower=0)
    d['vac_all'] = (d.vac_all - np.where(d.pos == 'QB', 0, own.own_v.fillna(0))).clip(lower=0)
    d['ret_same'] = (d.ret_same - own.own_r.fillna(0).to_numpy()).clip(lower=0)
    return d


def main():
    t0 = time.time()
    raw = load_raw()
    pd.to_pickle(raw, f'{WORK}/raw.pkl')
    print('raw', round(time.time() - t0, 1), {k: len(v) for k, v in raw.items()})
    d = build(raw)
    d.to_parquet(f'{WORK}/panel.parquet')
    print('panel', d.shape, round(time.time() - t0, 1), 's')
    print(d.groupby('season').agg(n=('pts', 'size'), played=('played', 'mean'), thu=('ecr_t', lambda s: s.notna().sum()), sun=('ecr_s', lambda s: s.notna().sum())))


if __name__ == '__main__':
    main()
