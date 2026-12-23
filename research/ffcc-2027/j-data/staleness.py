"""How much does a stale or substitute ranking file cost? Evidence for the PlayerProfiler fallback order.

PlayerProfiler history is not available to this lab, so the FantasyPros expert consensus archived by
DynastyProcess stands in for "a good expert file". The question is about FRESHNESS and SUBSTITUTES,
not about which expert is best.

Part 1  Dynasty: how far do expert dynasty ranks drift as the file gets older? (weekly snapshots 2020-2026)
Part 2  Weekly: points lost per team-week when this week's file is missing and something else is used.
Part 3  How many top-300 dynasty players make a notable move each week (news volume an owner would have to read).
(How many decisions it takes to judge a record is answered in ../n-accountability, not here.)

All REAL. Chronology: rank-to-points curves for season S are fitted on seasons before S only.
Intervals resample whole seasons (6 or 7 clusters, so they are rough).
The weekly expert pages rank for full PPR, points here are half-PPR: the same handicap for every method compared.
Usage: python3 -W ignore research/ffcc-2027/j-data/staleness.py
"""
import json, os, sys
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'shared', 'py'))
import ffdata as f

RNG = np.random.default_rng(20270101)
SIM = np.random.default_rng(20270102)                                    # rosters: own stream, so that other parts cannot change them
POS = ['QB', 'RB', 'WR', 'TE']
OUT = {'_meta': {'label': 'REAL', 'proxy': 'FantasyPros expert consensus via DynastyProcess stands in for PlayerProfiler', 'interval': '95% percentile bootstrap over whole seasons'}}


def season_ci(by_season, n=4000):
    """Mean of season means and its bootstrap interval. by_season: {season: mean}."""
    x = np.array(list(by_season.values()), float)
    b = x[RNG.integers(0, len(x), (n, len(x)))].mean(1)
    return {'mean': round(float(x.mean()), 3), 'lo': round(float(np.percentile(b, 2.5)), 3), 'hi': round(float(np.percentile(b, 97.5)), 3), 'seasons': len(x)}


# ---------------------------------------------------------------- Part 1: dynasty drift
v = f.sf_values()                                                       # raw Superflex consensus page. dp_values() changes its method in May 2021.
v = v[v.pos.isin(POS)].drop_duplicates(['commit_date', 'fp_id'])
v['rank'] = v.groupby('commit_date').ecr_2qb.rank(method='first')
snap = {d: x.set_index('fp_id')['rank'] for d, x in v.groupby('commit_date')}
dates = pd.DatetimeIndex(sorted(snap))
league_year = lambda d: d.year if d.month >= 3 else d.year - 1        # the league year turns in March
PERIODS = {'Jan-Feb': (1, 2), 'Mar to mid-Apr': None, 'NFL draft window (15 Apr-31 May)': None, 'Jun-Aug': (6, 8), 'Sep-Dec': (9, 12)}


def period(d):
    if d.month <= 2: return 'Jan-Feb'
    if d.month == 3 or (d.month == 4 and d.day < 15): return 'Mar to mid-Apr'
    if d.month in (4, 5): return 'NFL draft window (15 Apr-31 May)'
    return 'Jun-Aug' if d.month <= 8 else 'Sep-Dec'


rows = []
for lag in (7, 14, 28, 56, 91, 182, 364):
    for d in dates:
        want = d - pd.Timedelta(days=lag)
        i = np.argmin(np.abs((dates - want).days.to_numpy()))
        if abs((dates[i] - want).days) > max(3, lag * 0.05) or dates[i] >= d:
            continue
        old = snap[dates[i]]; old = old[old <= 200]
        new = snap[d].reindex(old.index).fillna(600)
        rows.append({'lag': lag, 'date': d, 'ly': league_year(d), 'period': period(d),
                     'spearman': old.corr(new, method='spearman'), 'moved12': float((np.abs(new - old) >= 12).mean()),
                     'moved24': float((np.abs(new - old) >= 24).mean()), 'top100_moved12': float((np.abs(new - old)[old <= 100] >= 12).mean())})
dr = pd.DataFrame(rows)
OUT['dynasty_drift_top200'] = {}
for lag, x in dr.groupby('lag'):
    OUT['dynasty_drift_top200'][int(lag)] = {
        'snapshot_pairs': len(x), 'spearman': season_ci(x.groupby('ly').spearman.mean().to_dict()),
        'share_moving_12_or_more_ranks': season_ci(x.groupby('ly').moved12.mean().to_dict()),
        'share_of_top100_moving_12_or_more': season_ci(x.groupby('ly').top100_moved12.mean().to_dict())}
OUT['dynasty_drift_28_days_by_period'] = {p: {'pairs': len(x), 'share_moving_12_or_more_ranks': season_ci(x.groupby('ly').moved12.mean().to_dict())}
                                         for p, x in dr[dr.lag == 28].groupby('period')}
OUT['dynasty_drift_by_period_and_age_of_the_list'] = {p: {int(l): {c: season_ci(y.groupby('ly')[c].mean().to_dict()) for c in dr.columns if str(c).startswith('moved')} for l, y in x[x.lag <= 56].groupby('lag')} for p, x in dr.groupby('period')}

# ---------------------------------------------------------------- Part 2: the weekly file is missing
pw = f.player_weeks(2019, 2026)
pw = pw.sort_values(['gsis_id', 'season', 'week'])
pts = pw.set_index(['season', 'week', 'gsis_id']).pts
g = f.games(); g = g[g.game_type == 'REG']
kick = g.groupby(['season', 'week']).gameday.min()

fresh = f.weekly_ecr(2020, 2026, drop_thursday=True)
full = f.weekly_ecr(2020, 2026, drop_thursday=False)
rank_in = lambda d: d.assign(rk=d.groupby(['season', 'week', 'pos']).ecr.rank(method='first')).dropna(subset=['gsis_id'])
fresh, full = rank_in(fresh), rank_in(full)
scrape = fresh.groupby(['season', 'week']).scrape_date.first()

ros = f.ecr(['redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te'], '2020-09-01'); ros['pos'] = ros.page_type.str[-2:].str.upper()
dyn = f.ecr(['dynasty-qb', 'dynasty-rb', 'dynasty-wr', 'dynasty-te'], '2020-09-01'); dyn['pos'] = dyn.page_type.str[-2:].str.upper()
for d in (ros, dyn):
    d['rk'] = d.groupby(['scrape_date', 'pos']).ecr.rank(method='first')
ros, dyn = ros.dropna(subset=['gsis_id']), dyn.dropna(subset=['gsis_id'])

ep = []
for y in range(2019, 2027):
    o = pd.read_parquet(f'{f.DATA}/ffo/ep_weekly_{y}.parquet', columns=['season', 'week', 'player_id', 'total_fantasy_points_exp', 'receptions_exp'])
    ep.append(o.dropna(subset=['player_id']))
ep = pd.concat(ep); ep['season'] = ep.season.astype(int); ep['week'] = ep.week.astype(int)
ep['xhalf'] = ep.total_fantasy_points_exp.fillna(0) - 0.5 * ep.receptions_exp.fillna(0)
pw = pw.merge(ep[['season', 'week', 'player_id', 'xhalf']].rename(columns={'player_id': 'gsis_id'}), on=['season', 'week', 'gsis_id'], how='left')
pw['xhalf'] = pw.xhalf.fillna(0)
pw['t'] = pw.season * 100 + pw.week
by_player = {k: (x.t.to_numpy(), x.pts.to_numpy(), x.xhalf.to_numpy()) for k, x in pw.groupby('gsis_id')}


def trailing(pid, season, week, col):
    """Mean of the last four games before this week, at most one season back. NaN if there are none."""
    z = by_player.get(pid)
    if z is None: return np.nan
    m = (z[0] < season * 100 + week) & (z[0] >= (season - 1) * 100 + 9)
    x = z[col][m][-4:]
    return x.mean() if len(x) else np.nan


METHODS = {
    'fresh_weekly': 'This week\'s expert file',
    'last_week_file': 'Last week\'s expert file, unlisted players ranked last (what the app does today)',
    'two_weeks_old': 'Expert file from two weeks ago, unlisted players ranked last',
    'last_week_filled': 'Last week\'s expert file, gaps filled from the rest-of-season list',
    'rest_of_season': 'This week\'s rest-of-season expert list',
    'dynasty_list': 'This week\'s expert dynasty list',
    'trailing_points': 'Average points, last 4 games',
    'trailing_expected': 'Average expected points, last 4 games',
    'blend': 'Rest-of-season list blended with expected points of the last 4 games',
}
DERIVED = ('last_week_filled', 'blend')
weeks = sorted(set(zip(fresh.season, fresh.week)))
wk_tab = {}
for s, w in weeks:
    if (s, w - 1) not in set(zip(full.season, full.week)) or (s, w - 2) not in set(zip(full.season, full.week)):
        continue                                                   # keep only weeks where every method exists
    F = fresh[(fresh.season == s) & (fresh.week == w)]
    playing = set(F.team.replace({'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS'}))
    sd = scrape[(s, w)]
    R = f.snapshot_before(ros, sd); D = f.snapshot_before(dyn, sd)
    base = pd.concat([F[['gsis_id', 'pos', 'team']], R[['gsis_id', 'pos', 'team']]]).drop_duplicates('gsis_id')
    base['team'] = base.team.replace({'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS'})
    base = base[base.team.isin(playing)].set_index('gsis_id')
    col = lambda t: t.drop_duplicates('gsis_id').set_index('gsis_id').rk
    base['fresh_weekly'] = col(F)
    base['last_week_file'] = col(full[(full.season == s) & (full.week == w - 1)])
    base['two_weeks_old'] = col(full[(full.season == s) & (full.week == w - 2)])
    base['rest_of_season'] = col(R)
    base['dynasty_list'] = col(D)
    base['trailing_points'] = [trailing(p, s, w, 1) for p in base.index]
    base['trailing_expected'] = [trailing(p, s, w, 2) for p in base.index]
    base['pts'] = [pts.get((s, w, p), np.nan) for p in base.index]
    base['played'] = base.pts.notna(); base['pts'] = base.pts.fillna(0.0)
    wk_tab[(s, w)] = base
OUT['weekly_weeks_used'] = {str(s): sum(1 for k in wk_tab if k[0] == s) for s in range(2020, 2027)}


def feature(m, x):
    return x if m.startswith('trailing') else np.log(x)


def fit(before, m, status_known):
    """points = a + b*log(rank) (or a + b*trailing mean), per position, on seasons before `before` only."""
    t = pd.concat([x for (s, _), x in wk_tab.items() if s < before])
    if status_known: t = t[t.played]
    out = {}
    for p in POS:
        q = t[(t.pos == p) & t[m].notna()]
        q = q[q['rest_of_season'].fillna(999) <= {'QB': 36, 'RB': 80, 'WR': 100, 'TE': 36}[p]]
        out[p] = np.polyfit(feature(m, q[m].to_numpy()), q.pts.to_numpy(), 1)
    return out


DEALS = {'deep_roster_22': {'QB': 36, 'RB': 84, 'WR': 108, 'TE': 36},   # 12 teams with 3 QB, 7 RB, 9 WR, 3 TE: dynasty-like
         'short_roster_15': {'QB': 24, 'RB': 60, 'WR': 72, 'TE': 24}}  # 12 teams with 2 QB, 5 RB, 6 WR, 2 TE: redraft-like


def fit_blend(before, status_known):
    t = pd.concat([x for (s, _), x in wk_tab.items() if s < before])
    if status_known: t = t[t.played]
    out = {}
    for p in POS:
        q = t[(t.pos == p) & t.rest_of_season.notna() & t.trailing_expected.notna()]
        q = q[q.rest_of_season <= {'QB': 36, 'RB': 80, 'WR': 100, 'TE': 36}[p]]
        X = np.column_stack([np.ones(len(q)), np.log(q.rest_of_season), q.trailing_expected])
        out[p] = np.linalg.lstsq(X, q.pts.to_numpy(), rcond=None)[0]
    return out


def lineup(pos, proj):
    """Indices of the best lineup. Exact for nested slots: QB, 2 RB, 3 WR, TE, FLEX (RB/WR/TE), SUPERFLEX (any)."""
    need = {'QB': 1, 'RB': 2, 'WR': 3, 'TE': 1}; pick, rest = [], []
    for i in np.argsort(-proj, kind='stable'):
        if need[pos[i]] > 0: need[pos[i]] -= 1; pick.append(i)
        else: rest.append(i)
    fx = next((i for i in rest if pos[i] != 'QB'), None)
    if fx is not None: pick.append(fx); rest.remove(fx)
    return pick + rest[:1]


res = []
for season in range(2021, 2027):
    for status_known in (False, True):
        curves = {m: fit(season, m, status_known) for m in METHODS if m not in DERIVED}
        blend = fit_blend(season, status_known)
        for (s, w), base in wk_tab.items():
            if s != season: continue
            pp = base.pos.to_numpy(); proj = {}
            for m in ('rest_of_season', *[k for k in METHODS if k not in DERIVED and k != 'rest_of_season']):
                e = np.full(len(base), np.nan); x = base[m].to_numpy(float)
                for p in POS:
                    k = (pp == p) & ~np.isnan(x)
                    e[k] = np.polyval(curves[m][p], feature(m, x[k]))
                season_view = proj.get('rest_of_season', np.zeros(len(base)))
                # the app sorts unprojected players behind all projected ones, by season ranking
                proj[m] = np.where(np.isnan(e), -5 + 0.01 * season_view, e)
            lw = base.last_week_file.to_numpy(float)
            proj['last_week_filled'] = np.where(np.isnan(lw), proj['rest_of_season'], proj['last_week_file'])
            e = np.array([np.dot(blend[p], (1.0, np.log(a), b)) if a == a and b == b else np.nan
                          for p, a, b in zip(pp, base.rest_of_season.to_numpy(float), base.trailing_expected.to_numpy(float))])
            proj['blend'] = np.where(np.isnan(e), proj['rest_of_season'], e)
            if status_known:
                proj = {m: np.where(base.played.to_numpy(), e, -50.0) for m, e in proj.items()}
            act = base.pts.to_numpy()
            by_list = base.rest_of_season.fillna(999).to_numpy()
            neutral = base.groupby('pos').trailing_points.rank(ascending=False).fillna(999).to_numpy()
            for depth, deal, rrank in [(k, v, by_list) for k, v in DEALS.items()] + [('sensitivity_deep_roster_dealt_by_past_points', DEALS['deep_roster_22'], neutral)]:
                for rep in range(25):
                    teams = [[] for _ in range(12)]
                    for p, n in deal.items():
                        idx = np.where(pp == p)[0]
                        idx = idx[np.argsort(rrank[idx] * np.exp(0.15 * SIM.standard_normal(len(idx))))][:n]
                        order = SIM.permutation(12)
                        for j, i in enumerate(idx):
                            rd, k = divmod(j, 12); teams[order[k] if rd % 2 == 0 else order[11 - k]].append(i)
                    for t in teams:
                        t = np.array(t)
                        row = {'season': s, 'week': w, 'status': status_known, 'depth': depth, 'best': act[t][lineup(pp[t], act[t])].sum()}
                        L = {m: lineup(pp[t], proj[m][t]) for m in METHODS}
                        for m in METHODS: row[m] = act[t][L[m]].sum()
                        now = proj['fresh_weekly'][t]              # what this week's file says it would gain over the season list
                        row['claimed_gain'] = now[L['fresh_weekly']].sum() - now[L['rest_of_season']].sum()
                        res.append(row)
res = pd.DataFrame(res)
OUT['weekly_file_missing'] = {}
for (depth, st), x in res.groupby(['depth', 'status']):
    z = {'team_weeks_simulated': len(x), 'weeks': int(x[['season', 'week']].drop_duplicates().shape[0]),
         'mean_points_with_fresh_file': round(x.fresh_weekly.mean(), 2), 'mean_points_hindsight_best': round(x.best.mean(), 2), 'points_lost_vs_fresh_file': {}}
    for m in METHODS:
        if m == 'fresh_weekly': continue
        z['points_lost_vs_fresh_file'][m] = {'what': METHODS[m], **season_ci((x.fresh_weekly - x[m]).groupby(x.season).mean().to_dict())}
    z['blend_minus_rest_of_season_points'] = season_ci((x.blend - x.rest_of_season).groupby(x.season).mean().to_dict())
    OUT['weekly_file_missing'].setdefault(depth, {})['inactives_removed' if st else 'file_used_as_is'] = z

# What is an inactive check worth, and how often does this week's file change the lineup by a meaningful amount?
OUT['inactive_check_points_per_team_week'] = {}
OUT['weekly_file_claims_over_season_list'] = {}
for depth, x in res.groupby('depth'):
    a, b = (x[x.status == k].groupby('season').fresh_weekly.mean() for k in (True, False))
    OUT['inactive_check_points_per_team_week'][depth] = {'what': 'Friday expert file with every inactive player removed, minus the same file as it is (upper bound: perfect knowledge)', **season_ci((a - b).to_dict())}
    y = x[x.status]
    OUT['weekly_file_claims_over_season_list'][depth] = {
        'share_of_team_weeks_gain_under_1_point': season_ci((y.claimed_gain < 1).groupby(y.season).mean().to_dict()),
        'share_gain_3_points_or_more': season_ci((y.claimed_gain >= 3).groupby(y.season).mean().to_dict()),
        'mean_claimed_gain': season_ci(y.groupby('season').claimed_gain.mean().to_dict()),
        'mean_real_gain': season_ci((y.fresh_weekly - y.rest_of_season).groupby(y.season).mean().to_dict())}

# ---------------------------------------------------------------- Part 3: how much weekly news concerns this owner?
x = []
for i in range(1, len(dates)):
    a, b = snap[dates[i - 1]], snap[dates[i]]
    if not 5 <= (dates[i] - dates[i - 1]).days <= 10: continue
    a3 = a[a <= 300]; n3 = b.reindex(a3.index).fillna(600)
    thr = np.maximum(6, 0.10 * a3)                                       # a move of 10% of the rank, at least 6 spots
    x.append({'ly': league_year(dates[i]), 'in_season': dates[i].month >= 9, 'moved': int((np.abs(n3 - a3) >= thr).sum())})
x = pd.DataFrame(x)
OUT['weekly_moves_top300'] = {'weeks': len(x), 'median_players_moving': float(x.moved.median()), 'p90': float(x.moved.quantile(.9)),
                              'in_season_median': float(x[x.in_season].moved.median()), 'offseason_median': float(x[~x.in_season].moved.median())}

os.makedirs(f'{HERE}/results', exist_ok=True)
json.dump(OUT, open(f'{HERE}/results/staleness.json', 'w'), indent=1)
