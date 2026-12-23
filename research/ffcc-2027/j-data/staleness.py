"""How much does a stale or substitute ranking file cost? Evidence for the PlayerProfiler fallback order.

PlayerProfiler history is not available to this lab, so the FantasyPros expert consensus archived by
DynastyProcess stands in for "a good expert file". The question is about FRESHNESS and SUBSTITUTES,
not about which expert is best.

Part 1  Dynasty: how far do expert superflex ranks drift as a file gets older? (Oct 2020 to Dec 2026)
Part 2  Weekly: points lost per team-week when something other than Sunday morning's file is used.
Part 3  Within the week: what a later download adds, and what injury knowledge adds.
Part 4  How many top-300 dynasty players make a notable move each week (what an owner would have to read).

All REAL. Rank-to-points curves for season S are fitted on seasons before S only. Intervals resample whole
seasons (6 or 7), so they are rough. Weekly expert pages rank for full PPR; points here are half-PPR (--ppr
switches the scoring as a sensitivity check).

Needs, once:  python3 -W ignore research/ffcc-2027/e-models/weekly/extract_weekly_history.py   (Sunday snapshots)
Usage:        python3 -W ignore research/ffcc-2027/j-data/staleness.py [--ppr]
"""
import json, os, re, sys, unicodedata
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'shared', 'py')]
import ffdata as f
from lineup import lineup

FULL_PPR = '--ppr' in sys.argv
SCORING = f.PPR if FULL_PPR else f.HALF
HISTORY = os.path.join(os.environ.get('FFCC_WORK', '/tmp/weekly'), 'fp_weekly_history.parquet')
RNG = np.random.default_rng(20270101)
POS = ['QB', 'RB', 'WR', 'TE']
FIX = {'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS'}
OUT = {'_meta': {'label': 'REAL', 'proxy': 'FantasyPros expert consensus via DynastyProcess stands in for PlayerProfiler',
                 'scoring': 'full PPR (sensitivity)' if FULL_PPR else 'half-PPR; the weekly expert pages rank for full PPR',
                 'interval': '95% percentile bootstrap over whole seasons'}}


def season_ci(by_season, n=4000):
    """Mean of season means and its bootstrap interval. by_season: {season: mean}."""
    x = np.array(list(by_season.values()), float)
    b = x[RNG.integers(0, len(x), (n, len(x)))].mean(1)
    return {'mean': round(float(x.mean()), 3), 'lo': round(float(np.percentile(b, 2.5)), 3), 'hi': round(float(np.percentile(b, 97.5)), 3), 'seasons': len(x)}


# ------------------------------------------------------------------ Part 1: dynasty drift
def link_ids(v):
    """One id per player although some names and FantasyPros ids change around the NFL Draft."""
    norm = lambda s: re.sub(r'\b(jr|sr|ii|iii|iv|v)\b', '', re.sub(r'[^a-z ]', '', unicodedata.normalize('NFKD', s.lower()).encode('ascii', 'ignore').decode())).replace(' ', '')
    pairs = v[['fp_id', 'player', 'pos']].drop_duplicates(); parent = {}

    def find(a):
        while parent.setdefault(a, a) != a: a = parent[a]
        return a
    for i, n, p in pairs.itertuples(index=False): parent[find(f'id:{i}')] = find(f'nm:{norm(n)}:{p}')
    return v.fp_id.map({i: find(f'id:{i}') for i in pairs.fp_id.unique()})


v = f.sf_values(); v = v[v.fp_id.notna()].copy(); v['pid'] = link_ids(v)
v = v.sort_values('ecr_2qb').drop_duplicates(['commit_date', 'pid'])
v['rank'] = v.groupby('commit_date').ecr_2qb.rank(method='first')
snap = {d: x.set_index('pid')['rank'] for d, x in v.groupby('commit_date')}
dates = pd.DatetimeIndex(sorted(snap))
league_year = lambda d: d.year if d.month >= 3 else d.year - 1        # the league year turns in March


def period(d):
    if d.month <= 2: return 'Jan-Feb'
    if d.month == 3 or (d.month == 4 and d.day < 15): return 'Mar to mid-Apr'
    if d.month in (4, 5): return 'NFL draft window (15 Apr-31 May)'
    return 'Jun-Aug' if d.month <= 8 else 'Sep-Dec'


rows = []
for lag in (7, 14, 28, 56, 91, 182, 364):
    for d in dates:
        want = d - pd.Timedelta(days=lag); i = np.argmin(np.abs((dates - want).days.to_numpy()))
        if abs((dates[i] - want).days) > max(3, lag * 0.05) or dates[i] >= d: continue
        old = snap[dates[i]]; old = old[old <= 200]; new = snap[d].reindex(old.index).fillna(600); moved = np.abs(new - old) >= 12
        rows.append({'lag': lag, 'ly': league_year(d), 'period': period(d), 'moved12': moved.mean(), 'top100': moved[old <= 100].mean()})
dr = pd.DataFrame(rows)
OUT['dynasty_drift_top200'] = {int(lag): {'snapshot_pairs': len(x), 'share_moving_12_or_more_ranks': season_ci(x.groupby('ly').moved12.mean().to_dict()),
                                          'share_of_top100_moving_12_or_more': season_ci(x.groupby('ly').top100.mean().to_dict())} for lag, x in dr.groupby('lag')}
OUT['dynasty_drift_28_days_by_period'] = {p: {'pairs': len(x), 'share_moving_12_or_more_ranks': season_ci(x.groupby('ly').moved12.mean().to_dict())} for p, x in dr[dr.lag == 28].groupby('period')}

# ------------------------------------------------------------------ Weekly data: who knew what, when
pw = f.player_weeks(2019, 2026, SCORING)
g = f.games(); g = g[g.game_type == 'REG'].copy()
sundays = g[g.gameday.dt.dayofweek == 6].groupby(['season', 'week']).gameday.min().to_dict()


def open_teams(s, w):
    """Teams whose game had not started at 12:55 New York time on Sunday (no Thursday to Saturday or morning games)."""
    x = g[(g.season == s) & (g.week == w)]; sun = sundays[(s, w)]
    x = x[(x.gameday > sun) | ((x.gameday == sun) & (x.gametime >= '12:00'))]
    return set(x.home_team) | set(x.away_team)


h = pd.read_parquet(HISTORY, columns=['pos', 'page_pos', 'fantasypros_id', 'ecr', 'rank', 'commit_utc'])
h = h[h.page_pos.str.upper() == h.pos]; h['et'] = pd.to_datetime(h.commit_utc, utc=True).dt.tz_convert('America/New_York')
h['gsis_id'] = h.fantasypros_id.astype(str).map(f.fp_to_gsis()); h['ecr'] = h.ecr.fillna(h['rank'])
h = h.dropna(subset=['gsis_id', 'ecr']); times = pd.DatetimeIndex(sorted(h.et.unique())); by_time = dict(tuple(h.groupby('et')))


def file_at(s, w, days_before, hour, minute, max_age_h=40):
    """Positional ranks in the last snapshot before a moment of that week (days_before Sunday, New York time)."""
    if (s, w) not in sundays: return None
    cut = pd.Timestamp(sundays[(s, w)]).tz_localize('America/New_York') - pd.Timedelta(days=days_before) + pd.Timedelta(hours=hour, minutes=minute)
    k = times[(times <= cut) & (times > cut - pd.Timedelta(hours=max_age_h))]
    if not len(k): return None
    x = by_time[k[-1]]; return x.assign(rk=x.groupby('pos').ecr.rank(method='first')).drop_duplicates('gsis_id').set_index('gsis_id').rk


thu = f.weekly_ecr(2020, 2026, drop_thursday=False); thu['rk'] = thu.groupby(['season', 'week', 'pos']).ecr.rank(method='first')
thu = thu.dropna(subset=['gsis_id']); thu_date = thu.groupby(['season', 'week']).scrape_date.first()
THU = {k: x.drop_duplicates('gsis_id').set_index('gsis_id') for k, x in thu.groupby(['season', 'week'])}


def positional(kind):
    d = f.ecr([f'{kind}-{p.lower()}' for p in POS], '2020-09-01'); d['pos'] = d.page_type.str[-2:].str.upper()
    d['rk'] = d.groupby(['scrape_date', 'pos']).ecr.rank(method='first'); return d.dropna(subset=['gsis_id'])


ros, dyn = positional('redraft'), positional('dynasty')
ep = pd.concat([pd.read_parquet(f'{f.DATA}/ffo/ep_weekly_{y}.parquet', columns=['season', 'week', 'player_id', 'total_fantasy_points_exp', 'receptions_exp']) for y in range(2019, 2027)]).dropna(subset=['player_id'])
ep['season'], ep['week'] = ep.season.astype(int), ep.week.astype(int)
ep['x'] = ep.total_fantasy_points_exp.fillna(0) - (0 if FULL_PPR else 0.5) * ep.receptions_exp.fillna(0)
pw = pw.merge(ep[['season', 'week', 'player_id', 'x']].rename(columns={'player_id': 'gsis_id'}), on=['season', 'week', 'gsis_id'], how='left').fillna({'x': 0.0}).sort_values(['gsis_id', 'season', 'week'])
pts = pw.set_index(['season', 'week', 'gsis_id']).pts.to_dict()
hist = {k: ((x.season * 100 + x.week).to_numpy(), x.pts.to_numpy(), x.x.to_numpy()) for k, x in pw.groupby('gsis_id')}


def trailing(pid, s, w, col):
    """Mean of the last four games before this week, at most one season back. NaN if there are none."""
    z = hist.get(pid)
    if z is None: return np.nan
    x = z[col][(z[0] < s * 100 + w) & (z[0] >= (s - 1) * 100 + 9)][-4:]
    return x.mean() if len(x) else np.nan


known = []
for y in range(2021, 2027):
    ro = pd.read_parquet(f'{f.DATA}/nflverse/roster_weekly_{y}.parquet', columns=['season', 'week', 'gsis_id', 'status', 'game_type'])
    ro = ro[ro.game_type == 'REG'].dropna(subset=['gsis_id'])
    ij = pd.read_parquet(f'{f.DATA}/nflverse/injuries_{y}.parquet', columns=['season', 'week', 'gsis_id', 'report_status', 'game_type'])
    ij = ij[(ij.game_type == 'REG') & ij.report_status.isin(['Out', 'Doubtful'])][['season', 'week', 'gsis_id']].drop_duplicates()
    z = ro.assign(act=ro.status.eq('ACT'), ina=ro.status.eq('INA')).groupby(['season', 'week', 'gsis_id'])[['act', 'ina']].max().reset_index()
    known.append(z.merge(ij.assign(out=True), on=['season', 'week', 'gsis_id'], how='outer'))
known = pd.concat(known); act, ina = (known[c].eq(True) for c in ('act', 'ina'))
known['report'] = known.out.eq(True) | ~(act | ina)                     # final report: Out, Doubtful, or not on the active roster
known['gameday'] = known.report | (ina & ~act)                          # plus the inactive list published before kickoff
K = {k: x.drop_duplicates('gsis_id').set_index('gsis_id') for k, x in known.groupby(['season', 'week'])}

METHODS = {'sunday_file': 'This week\'s expert file, Sunday morning', 'thursday_file': 'This week\'s expert file, Thursday evening',
           'rest_of_season': 'Current season-long expert list', 'blend': 'Season-long list blended with expected points',
           'last_week_filled': 'Last week\'s file, gaps filled from the season-long list',
           'trailing_expected': 'Average expected points, last 4 games (free data)', 'trailing_points': 'Average points, last 4 games',
           'dynasty_list': 'Current expert dynasty list',
           'last_week_file': 'Last week\'s file, unlisted players last (what the app does today)', 'two_weeks_old': 'Two-week-old file, same'}
tab = {}
for (s, w) in sorted(THU):
    teams = open_teams(s, w) if (s, w) in sundays else set()
    R, D = f.snapshot_before(ros, thu_date[(s, w)]), f.snapshot_before(dyn, thu_date[(s, w)])
    b = pd.concat([R[['gsis_id', 'pos', 'team']], THU[(s, w)].reset_index()[['gsis_id', 'pos', 'team']]]).drop_duplicates('gsis_id')
    b['team'] = b.team.replace(FIX); b = b[b.team.isin(teams)].set_index('gsis_id')
    col = lambda t: t.drop_duplicates('gsis_id').set_index('gsis_id').rk
    b['thursday_file'], b['rest_of_season'], b['dynasty_list'] = THU[(s, w)].rk, col(R), col(D)
    files = {'sunday_file': file_at(s, w, 0, 12, 55), 'saturday_file': file_at(s, w, 1, 23, 59), 'friday_file': file_at(s, w, 2, 23, 59),
             'last_week_file': file_at(s, w - 1, 0, 12, 55), 'two_weeks_old': file_at(s, w - 2, 0, 12, 55)}
    for k, x in files.items(): b[k] = x if x is not None else np.nan
    b['trailing_points'] = [trailing(p, s, w, 1) for p in b.index]; b['trailing_expected'] = [trailing(p, s, w, 2) for p in b.index]
    b['pts'] = [pts.get((s, w, p), np.nan) for p in b.index]; b['played'] = b.pts.notna(); b['pts'] = b.pts.fillna(0.0)
    if (s, w) in K:
        for c in ('report', 'gameday'): b[c] = b.index.map(K[(s, w)][c]).fillna(False).astype(bool)
    b.attrs['complete'] = all(x is not None for x in files.values()) and s >= 2021
    tab[(s, w)] = b
OUT['weeks_used'] = {str(y): sum(1 for k, x in tab.items() if k[0] == y and x.attrs['complete']) for y in range(2021, 2027)}

LIMIT = {'QB': 36, 'RB': 80, 'WR': 100, 'TE': 36}


def fit(before, feature, col, extra=None):
    """Expected points of a player who plays, per position, from seasons before `before` only."""
    t = pd.concat([x for (s, _), x in tab.items() if s < before]); t = t[t.played & (t.rest_of_season.fillna(999) <= t.pos.map(LIMIT))]; out = {}
    for p in POS:
        q = t[(t.pos == p) & t[col].notna()]; q = q if extra is None else q[q[extra].notna()]
        X = np.column_stack([np.ones(len(q)), feature(q[col].to_numpy(float))] + ([q[extra].to_numpy(float)] if extra else []))
        out[p] = np.linalg.lstsq(X, q.pts.to_numpy(), rcond=None)[0]
    return out


same = lambda x: x
DEALS = {'deep_roster_22': {'QB': 36, 'RB': 84, 'WR': 108, 'TE': 36},                # 12 teams with 3 QB, 7 RB, 9 WR, 3 TE: dynasty-like
         'short_roster_15': {'QB': 24, 'RB': 60, 'WR': 72, 'TE': 24}}                # 12 teams with 2 QB, 5 RB, 6 WR, 2 TE: redraft-like
FILES = ['sunday_file', 'saturday_file', 'friday_file', 'thursday_file', 'last_week_file', 'two_weeks_old']
res, week_rows = [], []
for season in range(2021, 2027):
    weekly_curve = fit(season, np.log, 'thursday_file')
    curve = {**{c: weekly_curve for c in FILES}, 'rest_of_season': fit(season, np.log, 'rest_of_season'), 'dynasty_list': fit(season, np.log, 'dynasty_list'),
             'trailing_points': fit(season, same, 'trailing_points'), 'trailing_expected': fit(season, same, 'trailing_expected')}
    both = fit(season, np.log, 'rest_of_season', 'trailing_expected')
    for (s, w), b in tab.items():
        if s != season or not b.attrs['complete']: continue
        pp, actual, E = b.pos.to_numpy(), b.pts.to_numpy(), {}

        def expected(c):
            x = b[c].to_numpy(float); A = np.array([curve[c][p] for p in pp]); return A[:, 0] + A[:, 1] * (x if c.startswith('trailing') else np.log(x))
        season_view = np.nan_to_num(expected('rest_of_season'), nan=-9.0)
        for c in curve:
            e = expected(c); E[c] = np.where(np.isnan(e), -5 + 0.01 * season_view, e)     # the app puts unprojected players last, by season rank
        E['last_week_filled'] = np.where(b.last_week_file.isna(), season_view, E['last_week_file'])
        A = np.array([both[p] for p in pp]); e = A[:, 0] + A[:, 1] * np.log(b.rest_of_season.to_numpy(float)) + A[:, 2] * b.trailing_expected.to_numpy(float)
        E['blend'] = np.where(np.isnan(e), season_view, e)
        out = {'nothing': np.zeros(len(b), bool), 'report': b.report.to_numpy(), 'gameday': b.gameday.to_numpy()}
        by_list = b.rest_of_season.fillna(999).to_numpy(); neutral = b.groupby('pos').trailing_points.rank(ascending=False).fillna(999).to_numpy()
        for depth, deal, order_by in [(k, d, by_list) for k, d in DEALS.items()] + [('sensitivity_dealt_by_past_points', DEALS['deep_roster_22'], neutral)]:
            for _ in range(5):
                teams = [[] for _ in range(12)]
                for p, n in deal.items():
                    idx = np.where(pp == p)[0]; idx = idx[np.argsort(order_by[idx] * np.exp(0.15 * RNG.standard_normal(len(idx))))][:n]; seat = RNG.permutation(12)
                    for j, i in enumerate(idx):
                        rd, k = divmod(j, 12); teams[seat[k] if rd % 2 == 0 else seat[11 - k]].append(i)
                for t in map(np.array, teams):
                    play = lambda e, st: lineup(pp[t], np.where(out[st][t], -50.0, e[t]))
                    L = {m: play(E[m], 'gameday') for m in METHODS}
                    row = {'season': s, 'week': w, 'depth': depth, 'best': actual[t][lineup(pp[t], actual[t])].sum(), **{m: actual[t][L[m]].sum() for m in METHODS}}
                    now = E['sunday_file'][t]; row['claimed_gain'] = now[L['sunday_file']].sum() - now[L['rest_of_season']].sum()
                    res.append(row)
                    if not depth.startswith('sens'):
                        week_rows.append({'season': s, 'depth': depth, **{f'{c}|{st}': actual[t][play(E[c], st)].sum() for c in FILES[:4] for st in out}})
res, wr = pd.DataFrame(res), pd.DataFrame(week_rows)
gap = lambda x, a, b: season_ci((x[a] - x[b]).groupby(x.season).mean().to_dict())

# ------------------------------------------------------------------ Part 2: Sunday's file is missing
OUT['sunday_file_missing'] = {depth: {
    'team_weeks': len(x), 'weeks': int(x[['season', 'week']].drop_duplicates().shape[0]), 'mean_points_with_sunday_file': round(x.sunday_file.mean(), 2), 'mean_points_hindsight_best': round(x.best.mean(), 2),
    'injury_knowledge': 'final report and game-day inactive list applied in every row',
    'points_lost_vs_sunday_file': {m: {'what': METHODS[m], **gap(x, 'sunday_file', m)} for m in METHODS if m != 'sunday_file'},
    'blend_minus_season_list': gap(x, 'blend', 'rest_of_season'),
    'sunday_file_claims_over_season_list': {'share_of_team_weeks_under_1_point': season_ci((x.claimed_gain < 1).groupby(x.season).mean().to_dict()), 'share_3_points_or_more': season_ci((x.claimed_gain >= 3).groupby(x.season).mean().to_dict())},
} for depth, x in res.groupby('depth')}

# ------------------------------------------------------------------ Part 3: a later download, or better injury knowledge?
OUT['within_the_week'] = {depth: {
    'team_weeks': len(x), 'points_by_file_and_injury_knowledge': {c: {st: round(x[f'{c}|{st}'].mean(), 2) for st in ('nothing', 'report', 'gameday')} for c in FILES[:4]},
    'injury_checks_with_thursday_file': {'final_report_vs_nothing': gap(x, 'thursday_file|report', 'thursday_file|nothing'), 'gameday_list_vs_final_report': gap(x, 'thursday_file|gameday', 'thursday_file|report')},
    'later_file_with_final_report_only': {'friday_vs_thursday': gap(x, 'friday_file|report', 'thursday_file|report'), 'saturday_vs_friday': gap(x, 'saturday_file|report', 'friday_file|report'), 'sunday_vs_saturday': gap(x, 'sunday_file|report', 'saturday_file|report')},
    'later_file_with_gameday_list': {'friday_vs_thursday': gap(x, 'friday_file|gameday', 'thursday_file|gameday'), 'sunday_vs_friday': gap(x, 'sunday_file|gameday', 'friday_file|gameday')},
    'gameday_list_on_top_of_sunday_file': gap(x, 'sunday_file|gameday', 'sunday_file|nothing')} for depth, x in wr.groupby('depth')}

# ------------------------------------------------------------------ Part 4: how much dynasty news concerns an owner?
x = []
for i in range(1, len(dates)):
    if not 5 <= (dates[i] - dates[i - 1]).days <= 10: continue
    a = snap[dates[i - 1]]; a = a[a <= 300]; n = snap[dates[i]].reindex(a.index).fillna(600)
    x.append({'in_season': dates[i].month >= 9, 'moved': int((np.abs(n - a) >= np.maximum(6, 0.10 * a)).sum())})   # 10% of the rank, at least 6 places
x = pd.DataFrame(x)
OUT['weekly_moves_top300'] = {'weeks': len(x), 'in_season_median': float(x[x.in_season].moved.median()), 'offseason_median': float(x[~x.in_season].moved.median())}

os.makedirs(f'{HERE}/results', exist_ok=True)
json.dump(OUT, open(f"{HERE}/results/staleness{'_ppr' if FULL_PPR else ''}.json", 'w'), indent=1)
print(json.dumps(OUT, indent=1))
