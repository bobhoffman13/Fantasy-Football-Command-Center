"""Shared helpers for the season-level and dynasty-value studies.

Rules used everywhere
  * A feature for decision date t may only use rows dated before t (games: gameday < t; snapshots: date <= t).
  * A price paid at decision date t comes from snapshots AFTER t (price_panel), so noise in the page that produced the signal
    cannot pay for itself.
  * A training row may only be used for test date t if its label was already known at t (label_end <= t).
  * Intervals: t interval over seasons (few clusters, so the wide one is the honest one) and a bootstrap that resamples whole
    seasons AND whole players. Never rows.
"""
import functools, json, os, sys
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'shared', 'py'))
import ffdata as f  # noqa: E402


def _ecr(pages, first='2019-01-01', last='2026-12-31'):
    """Same rows as ffdata.ecr(), read with pyarrow (already installed with pandas) instead of duckdb. test_season.py compares the two."""
    import pyarrow.dataset as ds
    pages = [pages] if isinstance(pages, str) else list(pages)
    c = ds.field('scrape_date')
    t = ds.dataset(f'{f.DATA}/dp/db_fpecr.parquet').to_table(
        columns=['page_type', 'ecr_type', 'player', 'id', 'pos', 'team', 'ecr', 'sd', 'best', 'worst', 'scrape_date'],
        filter=ds.field('page_type').isin(pages) & (c >= str(first)) & (c <= str(last)))
    d = t.to_pandas().rename(columns={'id': 'fp_id'})
    d['scrape_date'] = pd.to_datetime(d.scrape_date)
    d['gsis_id'] = d.fp_id.map(f.fp_to_gsis())
    return d


f.ecr = _ecr        # used by every loader of this directory, including the shared helpers that call ecr()

TMP = os.environ.get('FFCC_SEASON_TMP', '/tmp/season')
RES = os.path.join(HERE, 'results')
os.makedirs(TMP, exist_ok=True)
os.makedirs(RES, exist_ok=True)

SKILL = ['QB', 'RB', 'WR', 'TE']
METHOD_BREAK = pd.Timestamp('2021-05-01')   # DynastyProcess changed how it builds the 2QB rank between 04-23 and 05-12
TEAM = {'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS', 'OAK': 'LV', 'LVR': 'LV', 'GBP': 'GB', 'KCC': 'KC', 'NEP': 'NE', 'NOS': 'NO', 'SFO': 'SF',
        'TBB': 'TB', 'SD': 'LAC', 'STL': 'LA', 'SL': 'LA', 'ARZ': 'ARI', 'BLT': 'BAL', 'CLV': 'CLE', 'HST': 'HOU'}   # all sources to the stat file's codes
AGE_CUTS = {'QB': (26, 33), 'RB': (24, 26), 'WR': (25, 29), 'TE': (25, 30)}   # young < a <= prime < b <= old


def last_week(season):
    """Last fantasy week used for 'season' totals (week 18 is excluded, as in most leagues)."""
    return 16 if season < 2021 else 17


def save(name, obj):
    def clean(o):
        if isinstance(o, dict):
            return {str(k): clean(v) for k, v in o.items()}
        if isinstance(o, (list, tuple)):
            return [clean(v) for v in o]
        if isinstance(o, (np.floating, float)):
            return None if not np.isfinite(o) else round(float(o), 4)
        if isinstance(o, (np.integer,)):
            return int(o)
        if isinstance(o, (np.bool_,)):
            return bool(o)
        if isinstance(o, pd.Timestamp):
            return str(o.date())
        return o
    p = os.path.join(RES, name)
    with open(p, 'w') as fh:
        json.dump(clean(obj), fh, indent=1)
    print('wrote', os.path.relpath(p, HERE))


# ------------------------------------------------------------------ player facts
@functools.lru_cache(maxsize=1)
def bio():
    """gsis_id -> birth date, draft pick (undrafted = 262), rookie season. Facts fixed before the NFL career starts."""
    p = pd.read_parquet(f'{f.DATA}/nflverse/players.parquet',
                        columns=['gsis_id', 'birth_date', 'draft_pick', 'draft_year', 'rookie_season'])
    p = p.dropna(subset=['gsis_id']).drop_duplicates('gsis_id').set_index('gsis_id')
    i = f.ids().dropna(subset=['gsis_id']).drop_duplicates('gsis_id').set_index('gsis_id')
    b = pd.DataFrame(index=p.index.union(i.index))
    b['birth'] = pd.to_datetime(p.birth_date.reindex(b.index), errors='coerce').fillna(
        pd.to_datetime(i.birthdate.reindex(b.index), errors='coerce'))
    dy = pd.to_numeric(p.draft_year.reindex(b.index), errors='coerce').fillna(
        pd.to_numeric(i.draft_year.reindex(b.index), errors='coerce'))
    b['rookie'] = pd.to_numeric(p.rookie_season.reindex(b.index), errors='coerce').fillna(dy)
    b['pick'] = pd.to_numeric(p.draft_pick.reindex(b.index), errors='coerce').fillna(
        pd.to_numeric(i.draft_ovr.reindex(b.index), errors='coerce')).fillna(262).clip(upper=262)
    return b


def age_group(pos, age):
    a, b = AGE_CUTS[pos]
    return 'young' if age < a else ('old' if age >= b else 'prime')


# ------------------------------------------------------------------ games: actual and expected half-PPR points
@functools.lru_cache(maxsize=1)
def game_log(first=2012, last=2026):
    """One row per player-game (regular season) with date, actual points, expected points and usage shares."""
    path = f'{TMP}/game_log.parquet'
    if os.path.exists(path):
        return pd.read_parquet(path)
    pw = f.player_weeks(first, last, f.HALF)
    g = f.games()[['game_id', 'gameday', 'game_type']]
    out = []
    for y in range(first, last + 1):
        e = pd.read_parquet(f'{f.DATA}/ffo/ep_weekly_{y}.parquet')
        e['season'] = e.season.astype(int)
        e['week'] = e.week.astype(int)
        z = lambda c: e[c].fillna(0)
        e['xpts'] = (z('pass_yards_gained_exp') * .04 + z('pass_touchdown_exp') * 4 - z('pass_interception_exp')
                     + z('rush_yards_gained_exp') * .1 + z('rush_touchdown_exp') * 6 + z('receptions_exp') * .5
                     + z('rec_yards_gained_exp') * .1 + z('rec_touchdown_exp') * 6
                     + 2 * (z('pass_two_point_conv_exp') + z('rush_two_point_conv_exp') + z('rec_two_point_conv_exp')))
        out.append(e[['season', 'week', 'game_id', 'player_id', 'xpts', 'rush_attempt', 'rec_attempt', 'rush_attempt_team',
                      'rec_attempt_team']].rename(columns={'player_id': 'gsis_id'}))
    e = pd.concat(out, ignore_index=True).drop_duplicates(['game_id', 'gsis_id'])
    d = pw.merge(e.drop(columns=['season', 'week']), on=['game_id', 'gsis_id'], how='left').merge(g, on='game_id', how='left')
    d['xpts'] = d.xpts.fillna(0.0)
    d['carries'], d['targets'] = d.carries.fillna(0), d.targets.fillna(0)
    t = d.groupby(['season', 'week', 'team'])
    rb = d.position.eq('RB')
    d['team_targets'] = t.targets.transform('sum')
    d['team_rush'] = t.carries.transform('sum')
    d['opp'] = d.carries + d.targets
    tr = d[rb].groupby(['season', 'week', 'team']).opp.sum().rename('rb_opp').reset_index()
    d = d.merge(tr, on=['season', 'week', 'team'], how='left')
    d['tgt_share'] = d.targets / d.team_targets.where(d.team_targets > 0)
    d['rush_share'] = d.carries / d.team_rush.where(d.team_rush > 0)
    d['rb_share'] = np.where(d.position.eq('RB'), d.opp / d.rb_opp.where(d.rb_opp > 0), np.nan)
    keep = ['gsis_id', 'name', 'position', 'season', 'week', 'game_id', 'gameday', 'team', 'opponent_team', 'pts', 'xpts', 'carries',
            'targets', 'receptions', 'attempts', 'opp', 'rb_opp', 'tgt_share', 'rush_share', 'rb_share', 'wopr', 'air_yards_share']
    d = d[keep].sort_values(['gsis_id', 'gameday']).reset_index(drop=True)
    d.to_parquet(path)
    return d


@functools.lru_cache(maxsize=1)
def team_games():
    """One row per team-game with date (regular season)."""
    g = f.games()
    g = g[g.game_type.eq('REG')]
    a = pd.concat([g[['season', 'week', 'gameday', 'game_id', 'home_team']].rename(columns={'home_team': 'team'}),
                   g[['season', 'week', 'gameday', 'game_id', 'away_team']].rename(columns={'away_team': 'team'})])
    a['team'] = a.team.replace(TEAM)
    return a.reset_index(drop=True)


@functools.lru_cache(maxsize=1)
def snaps():
    """Offensive snaps per player-game with gsis_id (2013 onwards). A listed player with 0 offensive snaps stays in."""
    p = pd.read_parquet(f'{f.DATA}/nflverse/players.parquet', columns=['gsis_id', 'pfr_id']).dropna().drop_duplicates('pfr_id')
    m = dict(zip(p.pfr_id, p.gsis_id))
    i = f.ids().dropna(subset=['pfr_id', 'gsis_id']).drop_duplicates('pfr_id')
    m = {**dict(zip(i.pfr_id, i.gsis_id)), **m}
    out = []
    for y in range(2013, 2027):
        d = pd.read_parquet(f'{f.DATA}/nflverse/snap_counts_{y}.parquet',
                            columns=['season', 'week', 'game_type', 'player', 'pfr_player_id', 'position', 'team', 'offense_snaps', 'offense_pct'])
        out.append(d[(d.game_type == 'REG') & d.position.isin(['QB', 'RB', 'HB', 'FB', 'WR', 'TE'])])
    d = pd.concat(out, ignore_index=True)
    d['gsis_id'] = d.pfr_player_id.map(m)
    d['team'] = d.team.replace(TEAM)
    return d.drop(columns=['game_type', 'pfr_player_id']).reset_index(drop=True)


def production_at(date, days=365, half=None):
    """Per player: points and expected points per game over games with gameday < date (never on the date itself)."""
    g = game_log()
    d = pd.Timestamp(date)
    x = g[(g.gameday < d) & (g.gameday >= d - pd.Timedelta(days=days))]
    a = x.groupby('gsis_id').agg(gp=('pts', 'size'), ppg=('pts', 'mean'), xppg=('xpts', 'mean'), last=('gameday', 'max'))
    # usage trend: expected points in the last 4 games minus the 8 before them
    x = x.sort_values(['gsis_id', 'gameday'])
    r = x.groupby('gsis_id').cumcount(ascending=False)
    l4 = x[r < 4].groupby('gsis_id').xpts.mean()
    p8 = x[(r >= 4) & (r < 12)].groupby('gsis_id').xpts.agg(['mean', 'size'])
    a['trend'] = (l4 - p8['mean'].where(p8['size'] >= 4)).reindex(a.index)
    l8 = x[r < 8].groupby('gsis_id').agg(ppg8=('pts', 'mean'), xppg8=('xpts', 'mean'))
    return a.join(l8)


# ------------------------------------------------------------------ dynasty value series on a monthly grid
def value(ecr):
    """The lab's shared rank-to-value formula (DynastyProcess's exponential), 0 when a player has left the list."""
    return np.where(np.isfinite(ecr), f.dp_value_from_ecr(ecr), 0.0)


def _norm(name):
    import re
    s = re.sub(r"[^a-z ]", '', str(name).lower().replace('-', ' '))
    return re.sub(r'\b(jr|sr|ii|iii|iv|v)\b', '', s).replace(' ', '')


@functools.lru_cache(maxsize=1)
def name_to_gsis():
    """(normalised name, position) -> gsis_id, only where that pair points to exactly one NFL player.
    FantasyPros gives some players a new id or spelling around the draft (Terrace Marshall, Kenny Gainwell, Roman Wilson).
    An id that is not in the crosswalk would make such a player look unranked, that is worthless, later on.
    Pairs shared by two real players (Frank Gore and Frank Gore Jr.) are ambiguous and are never used."""
    e = f.ecr(['dynasty-op', 'dynasty-overall', 'dynasty-offense', 'dynasty-qb', 'dynasty-rb', 'dynasty-wr', 'dynasty-te',
               'redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te', 'redraft-offense'])
    e = e[e.gsis_id.notna() & e.pos.isin(SKILL)][['player', 'pos', 'gsis_id']].drop_duplicates()
    i = f.ids()[['name', 'position', 'gsis_id']].dropna()
    i = i.rename(columns={'name': 'player', 'position': 'pos'})
    x = pd.concat([e, i[i.pos.isin(SKILL)]])
    x['k'] = x.player.map(_norm)
    g = x.groupby(['k', 'pos']).gsis_id.agg(['nunique', 'first'])
    return g[g['nunique'] == 1]['first'].to_dict()


def link(df):
    """One key per player: gsis_id, else the unique name+position match, else the FantasyPros id."""
    m = name_to_gsis()
    g = df.gsis_id.astype(object).where(df.gsis_id.notna(), None)
    miss = g.isna().to_numpy()
    g[miss] = [m.get((_norm(p), q)) for p, q in zip(df.player[miss], df.pos[miss])]
    return g.where(g.notna(), 'fp' + df.fp_id.astype(str) if 'fp_id' in df else 'nm' + df.player.map(_norm))


@functools.lru_cache(maxsize=3)
def series(kind):
    """Long table [date, key, pos, v, ecr, v1, ecr1, sd] of dated dynasty values.
    kind 'dp'  : DynastyProcess 2QB values (the series the lab was asked to use), one row per player and commit day
    kind 'dsf' : the raw FantasyPros superflex dynasty page, Oct 2020 onwards (no method break, no long gaps)
    kind 'oneqb': the raw 1QB dynasty page, Nov 2018 onwards (2019 from the archive folder)"""
    if kind == 'dp':
        d = f.dp_values().drop_duplicates(['commit_date', 'player', 'pos'], keep='first').copy()  # newest commit of the day
        d['key'] = link(d)
        o = pd.DataFrame({'date': d.commit_date, 'key': d.key, 'pos': d.pos, 'ecr': d.ecr_2qb, 'ecr1': d.ecr_1qb,
                          'ecr_pos': d.ecr_pos, 'v': d.value_2qb.astype(float), 'v1': d.value_1qb.astype(float), 'team': d.team})
    elif kind == 'dsf':
        e = f.ecr(['dynasty-op', 'dynasty-overall'])
        a = e[e.page_type == 'dynasty-op']
        b = e[e.page_type == 'dynasty-overall'][['scrape_date', 'fp_id', 'ecr']].rename(columns={'ecr': 'ecr1'})
        a = a.merge(b, on=['scrape_date', 'fp_id'], how='left')
        o = pd.DataFrame({'date': a.scrape_date, 'key': link(a), 'pos': a.pos, 'ecr': a.ecr,
                          'ecr1': a.ecr1, 'sd': a.sd, 'team': a.team})
        o['v'], o['v1'] = value(o.ecr), value(o.ecr1)
    else:
        e = f.ecr(['dynasty-overall', 'dynasty-offense'])
        e = e[e.ecr_type == 'do']
        a = pd.DataFrame({'date': e.scrape_date, 'key': link(e), 'pos': e.pos, 'ecr': e.ecr,
                          'sd': e.sd, 'team': e.team})
        r = pd.read_parquet(f'{TMP}/archive2019.parquet')
        r = r[(r.page == 'dynasty-overall') & (r.date < a.date.min())]
        r = pd.DataFrame({'date': r.date, 'key': link(r), 'pos': r.pos, 'ecr': r.ecr, 'sd': r.sd, 'team': r.team})
        o = pd.concat([r, a], ignore_index=True)
        o['ecr1'] = o.ecr
        o['v'] = o['v1'] = value(o.ecr)
    o = o[o.pos.isin(SKILL) & o.ecr.notna()].sort_values(['date', 'ecr'], kind='stable').drop_duplicates(['date', 'key'], keep='first')
    return o.sort_values(['date', 'ecr']).reset_index(drop=True)


SIGNAL_SCRAPES, TRADE_DAYS = 3, 24


def make_panel(s):
    """Dated values as matrices (snapshot x player) with the two averages every study uses.

    seen[i]  = mean value over the last 3 snapshots up to and including snapshot i (at most 28 days old): what a manager knows
    trade[i] = mean value over the snapshots in the 24 days AFTER snapshot i: the price at which he could really trade
    From September to January only about 4 to 7 experts stand behind the dynasty pages (20 to 30 from March to August), so a single
    snapshot moves by 5 to 10 ranks for no reason. If the same snapshot supplied both signal and price, that noise would look like
    profit from buying low. A player missing from a page counts as value 0."""
    dates = pd.DatetimeIndex(sorted(s.date.unique()))
    keys = np.array(sorted(s.key.unique()))
    di, ki = dates.get_indexer(s.date), pd.Index(keys).get_indexer(s.key)
    shape = (len(dates), len(keys))
    ecr_, sd_, v1 = np.full(shape, np.nan), np.full(shape, np.nan), np.zeros(shape)
    team, pos = np.full(shape, None, object), np.full(shape, None, object)
    ecr_[di, ki], v1[di, ki] = s.ecr, s.v1
    team[di, ki], pos[di, ki] = s.team.replace(TEAM), s.pos
    if 'sd' in s:
        sd_[di, ki] = s.sd
    v = value(ecr_)
    seen, trade, seen1 = np.zeros(shape), np.full(shape, np.nan), np.zeros(shape)
    end = np.full(len(dates), np.datetime64('NaT'), 'datetime64[ns]')
    for i, t in enumerate(dates):
        a = [j for j in range(max(0, i - SIGNAL_SCRAPES + 1), i + 1) if (t - dates[j]).days <= 28]
        b = [j for j in range(i + 1, min(len(dates), i + 8)) if (dates[j] - t).days <= TRADE_DAYS][:SIGNAL_SCRAPES]
        seen[i], seen1[i] = v[a].mean(0), v1[a].mean(0)
        for j in a[:-1][::-1]:                                      # position and team as last seen in those snapshots
            gap = pd.isna(pos[i])
            pos[i][gap], team[i][gap] = pos[j][gap], team[j][gap]
        if b:
            trade[i], end[i] = v[b].mean(0), dates[b[-1]].to_datetime64()
    return {'dates': dates, 'keys': keys, 'ecr': ecr_, 'sd': sd_, 'v': v, 'team': team, 'pos': pos, 'seen': seen, 'seen1': seen1,
            'trade': trade, 'trade_end': end}


@functools.lru_cache(maxsize=3)
def price_panel(kind):
    return make_panel(series(kind))


def same_price_ratio(p0, p1, bw=0.15):
    """For every player: what the OTHER players at about the same price returned, sum(p1) / sum(p0) with a Gaussian weight on the
    log price (sd 0.15, that is about 6 ranks). This is the yardstick of every buy or sell test."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    ok = np.isfinite(p0) & np.isfinite(p1) & (p0 > 0)
    l = np.where(ok, np.log(np.where(ok, p0, 1.0)), np.nan)
    w = np.exp(-.5 * ((l[:, None] - l[None, :]) / bw) ** 2)
    np.fill_diagonal(w, 0.0)
    w = np.where(np.isfinite(w), w, 0.0)
    with np.errstate(invalid='ignore', divide='ignore'):
        return np.where(ok, (w @ np.where(ok, p1, 0)) / (w @ np.where(ok, p0, 0)), np.nan)


def month_grid(dates, tol=10):
    """Month starts mapped to the nearest snapshot within `tol` days. Months without one are left out."""
    d = pd.DatetimeIndex(sorted(pd.unique(pd.Series(dates))))
    out = {}
    for m in pd.date_range(d.min().to_period('M').to_timestamp(), d.max() + pd.Timedelta(days=tol), freq='MS'):
        k = np.abs((d - m).days)
        i = int(np.argmin(k))
        if k[i] <= tol:
            out[m] = d[i]
    return pd.Series(out)


def league_year(ts):
    """League year starts on 1 March: Jan and Feb still belong to the season just played."""
    ts = pd.DatetimeIndex(ts)
    return np.where(ts.month >= 3, ts.year, ts.year - 1)


# ------------------------------------------------------------------ statistics
class TwoWay:
    """Pigeonhole bootstrap: resample seasons and players independently; a row's weight is the product of its draws.

    S(x) returns the weighted sum of column x for the real sample (position 0) and for every draw (positions 1..n).
    All statistics here are functions of such sums, so 2000 draws cost one matrix product instead of 2000 passes."""

    def __init__(self, season, player, n=2000, seed=11):
        s, self.s = np.unique(np.asarray(season), return_inverse=True)
        p, self.p = np.unique(np.asarray(player), return_inverse=True)
        rng = np.random.default_rng(seed)
        self.n, self.ns, self.np_ = n, len(s), len(p)
        self.ws = np.vstack([np.ones(len(s)), rng.multinomial(len(s), np.full(len(s), 1 / len(s)), size=n)]).astype(float)
        self.wp = np.vstack([np.ones(len(p)), rng.multinomial(len(p), np.full(len(p), 1 / len(p)), size=n)]).astype(float)
        self.cell = self.s * len(p) + self.p

    def S(self, x):
        x = np.broadcast_to(np.asarray(x, float), self.cell.shape)
        c = np.bincount(self.cell, weights=x, minlength=self.ns * self.np_).reshape(self.ns, self.np_)
        return ((self.ws @ c) * self.wp).sum(1)

    # ready-made statistics, each returning the vector [estimate, draw 1, ..., draw n]
    def mean(self, x, sel=None):
        sel = np.ones(len(self.cell)) if sel is None else np.asarray(sel, float)
        with np.errstate(invalid='ignore', divide='ignore'):
            return self.S(np.where(sel != 0, x, 0) * sel) / self.S(sel)

    def ratio(self, num, den):
        with np.errstate(invalid='ignore', divide='ignore'):
            return self.S(num) / self.S(den)

    def r2(self, y, yhat, base=0.0):
        return 1 - self.ratio((y - yhat) ** 2, (y - base) ** 2)

    def corr(self, a, b):
        n, sa, sb = self.S(1.0), self.S(a), self.S(b)
        with np.errstate(invalid='ignore', divide='ignore'):
            cab = self.S(a * b) / n - sa * sb / n ** 2
            va, vb = self.S(a * a) / n - (sa / n) ** 2, self.S(b * b) / n - (sb / n) ** 2
            return cab / np.sqrt(va * vb)

    @staticmethod
    def est(v, level=95):
        """[estimate, low, high]"""
        a = (100 - level) / 2
        return [float(v[0]), *(float(q) for q in np.nanpercentile(v[1:], [a, 100 - a]))]

    @staticmethod
    def p(v):
        """Two-sided bootstrap p-value for 'the statistic is zero' (never below 1/n)."""
        d = v[1:][np.isfinite(v[1:])]
        return float(max(2 * min(np.mean(d <= 0), np.mean(d >= 0)), 1 / len(d)))


def season_t(x, level=.95):
    """Mean of one number per season with a t interval and two-sided p-value. With 5 to 7 seasons this is the honest interval."""
    from scipy.stats import t as T
    x = np.asarray([v for v in x if np.isfinite(v)], float)
    n = len(x)
    if n < 2:
        return {'est': float(x.mean()) if n else np.nan, 'ci95': [np.nan, np.nan], 'p': np.nan, 'seasons': n, 'positive': int((x > 0).sum())}
    m, se = x.mean(), x.std(ddof=1) / np.sqrt(n)
    h = T.ppf((1 + level) / 2, n - 1) * se
    return {'est': float(m), 'ci95': [float(m - h), float(m + h)], 'p': float(2 * T.sf(abs(m) / max(se, 1e-12), n - 1)), 'seasons': n, 'positive': int((x > 0).sum())}


def holm_adjust(p):
    """Holm-adjusted p-values (compare with 0.05)."""
    p = np.asarray(p, float)
    o = np.argsort(p)
    q = np.maximum.accumulate(np.minimum(1.0, p[o] * (len(p) - np.arange(len(p)))))
    out = np.empty(len(p))
    out[o] = q
    return out


def group_ranks(x, g):
    """Within-group ranks scaled to mean 0 (so a pooled weighted correlation of ranks is a Spearman within dates)."""
    s = pd.Series(np.asarray(x, float))
    r = s.groupby(np.asarray(g)).rank(pct=True)
    return (r - r.groupby(np.asarray(g)).transform('mean')).to_numpy()


def bh(p, q=0.10):
    """Benjamini-Hochberg: boolean mask of discoveries at false discovery rate q."""
    p = np.asarray(p, float)
    o = np.argsort(p)
    ok = p[o] <= q * np.arange(1, len(p) + 1) / len(p)
    k = np.max(np.nonzero(ok)[0]) + 1 if ok.any() else 0
    m = np.zeros(len(p), bool)
    m[o[:k]] = True
    return m


def holm(p, alpha=0.05):
    p = np.asarray(p, float)
    o = np.argsort(p)
    m = np.zeros(len(p), bool)
    for i, j in enumerate(o):
        if p[j] <= alpha / (len(p) - i):
            m[j] = True
        else:
            break
    return m
