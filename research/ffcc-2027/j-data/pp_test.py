"""Does PlayerProfiler know something the free lists do not? The exact test, ready for the owner's own dated files.

WEEKLY   Two active startable players of one position.
         Tie-breaker: the free expert list has them at most 3 places apart. Did PlayerProfiler's favourite score more? 50% = adds nothing.
         Dispute: the list ranks one first, PlayerProfiler the other. Who was right? Clearly below 50% = follow the list.
DYNASTY  Two players of one position the market prices the same (within 5%). Did the one PlayerProfiler rates higher gain more value in
         6 months, and score more points in the next 12? 50% = its ranking adds nothing to the price.

  python3 -W ignore research/ffcc-2027/j-data/pp_test.py --yardstick
        REAL public data only: runs the same test on opinions whose quality is known, and says how many weeks the test needs.
  python3 -W ignore research/ffcc-2027/j-data/pp_test.py --dated pp.csv
        the real test (table made by pp_dated.mjs, kept outside the repository). Prints aggregates only.
Needs $FFCC_DATA (shared/py/fetch_data.sh) and /tmp/weekly/fp_weekly_history.parquet (e-models/weekly/extract_weekly_history.py).
Intervals resample whole weeks (weekly) or whole league years (dynasty yardstick) or players (dynasty with one start date).
"""
import json, os, re, sys
import numpy as np
import pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'shared', 'py'))
CAP = {'QB': 24, 'RB': 48, 'WR': 60, 'TE': 20}                          # startable in a 12-team league
WEEKLY = os.environ.get('FFCC_WORK', '/tmp/weekly') + '/fp_weekly_history.parquet'


def duels(g, base, cand, out, near=None, ranks=None):
    """All pairs in one group. base, cand, out: higher is better. Default: pairs where base and cand disagree on the order (whom to follow?).
    near=x: pairs whose base values differ by at most the factor 1+x; ranks=k: pairs at most k places apart in base (a tie-breaker's job).
    gain = result of the side cand prefers minus the other side."""
    b, c, o = (g[k].to_numpy(float) for k in (base, cand, out)); i, j = np.triu_indices(len(g), 1)
    fav, res = np.sign(c[i] - c[j]), o[i] - o[j]
    place = (-b).argsort().argsort()
    pick = np.abs(np.log(b[i] / b[j])) <= np.log1p(near) if near else np.abs(place[i] - place[j]) <= ranks if ranks else np.sign(b[i] - b[j]) == -fav
    keep = (fav != 0) & (res != 0) & pick
    return pd.DataFrame({'a': g.index.to_numpy()[i[keep]], 'b': g.index.to_numpy()[j[keep]], 'gain': (fav * res)[keep]})


def summary(d, cluster, rng=np.random.default_rng(11), n=2000):
    """Share right and mean gain. The interval resamples whole clusters. `needed`: clusters to tell 50% from 53% (80% power, 5% level)."""
    k = d.assign(right=d.gain > 0).groupby(cluster).agg(n=('gain', 'size'), right=('right', 'sum'), gain=('gain', 'sum'))
    N, R, G = (k[c].to_numpy(float) for c in ('n', 'right', 'gain')); b = rng.integers(0, len(k), (n, len(k))); share = R[b].sum(1) / N[b].sum(1)
    sd = share.std() * np.sqrt(len(k)); q = lambda x, p: round(float(np.percentile(x, p)), 3)
    return {'share_right': round(R.sum() / N.sum(), 3), 'lo': q(share, 2.5), 'hi': q(share, 97.5), 'mean_gain': round(G.sum() / N.sum(), 3), 'gain_lo': q(G[b].sum(1) / N[b].sum(1), 2.5),
            'gain_hi': q(G[b].sum(1) / N[b].sum(1), 97.5), 'pairs': int(N.sum()), 'clusters': len(k), 'needed': int(np.ceil((2.8 * sd / 0.03) ** 2))}


def verdict(s, what='the free list'):
    if s['clusters'] < 8: return f"Too early: {s['clusters']} independent periods. Do not read anything into {s['share_right']:.0%}."
    if s['lo'] > .5: return f'PlayerProfiler adds something {what} does not know.'
    return f'On disputes follow {what}.' if s['hi'] < .5 else f"No difference shown. About {s['needed']} periods are needed to see a 3-point edge."


def norm(x): return re.sub(r'\b(jr|sr|ii|iii|iv|v)\b', '', re.sub(r'[^a-z ]', '', str(x).lower().replace('-', ' '))).replace(' ', '')


def weekly_table():
    """One row per player-week of the Sunday and Monday games: Thursday list, last list before the Sunday games, usage average, points. Active players only."""
    import ffdata as f
    h = pd.read_parquet(WEEKLY); h = h[h.pos.isin(CAP) & h.page_pos.eq(h.pos)] if h.page_pos.isin(list(CAP)).any() else h[h.pos.isin(CAP)]
    h['et'] = pd.to_datetime(h.commit_utc, utc=True).dt.tz_convert('America/New_York'); h['fp_id'] = h.fantasypros_id.astype(str)
    g = f.games(); g = g[(g.game_type == 'REG') & g.season.between(2021, 2026) & g.home_score.notna()]; out = []
    for (s, w), x in g.groupby(['season', 'week']):
        sun = x.gameday[x.gameday.dt.dayofweek == 6]
        if sun.empty: continue
        sun = pd.Timestamp(sun.min(), tz='America/New_York'); lists = {}; y = x[x.gameday.dt.dayofweek.isin([6, 0])]; late = set(y.home_team) | set(y.away_team)
        for name, lo, hi in (('thu', -4, -2), ('sun', -1, 0)):                               # Wednesday to Friday 13:00; the last list from Saturday 13:00 to Sunday 13:00
            y = h[(h.et >= sun + pd.Timedelta(days=lo, hours=13)) & (h.et < sun + pd.Timedelta(days=hi, hours=13))]
            y = y[y.commit_utc == y.commit_utc.max()]; lists[name] = y[y.team.replace({'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS'}).isin(late)].drop_duplicates('fp_id').set_index('fp_id')
        if lists['thu'].empty or lists['sun'].empty: continue
        t = lists['sun'][['pos', 'ecr']].rename(columns={'ecr': 'sun'}).join(lists['thu'].ecr.rename('thu')).assign(season=s, week=w, cut=sun + pd.Timedelta(hours=12, minutes=55))
        out.append(t.reset_index())
    d = pd.concat(out); d['gsis_id'] = d.fp_id.map(f.fp_to_gsis()); p = f.player_weeks(2020, 2026).sort_values(['gsis_id', 'season', 'week'])
    p['usage'] = p.groupby('gsis_id').pts.transform(lambda z: z.shift().rolling(4, min_periods=2).mean())
    d = d.merge(p[['gsis_id', 'season', 'week', 'pts', 'usage']], on=['gsis_id', 'season', 'week']); d['rk'] = d.groupby(['season', 'week', 'pos']).sun.rank()
    d = d[d.rk <= d.pos.map(CAP)]; d['sun'], d['thu'] = -d.sun, -d.thu
    return d.set_index('gsis_id')


def run(t, base, cand, out, keys, cluster, near=None, ranks=None, min_group=4):
    t = t.dropna(subset=[base, cand, out]); parts = []
    for _, g in t.groupby(keys):
        if len(g) >= min_group: parts.append(duels(g, base, cand, out, near, ranks).assign(**{c: g[c].iloc[0] for c in cluster}))
    return summary(pd.concat(parts), cluster)


def points_ahead(dates, days=365):
    """Half-PPR points of the regular-season games in the year after each date; only years that are over."""
    import ffdata as f
    g = f.games(); g = g[(g.game_type == 'REG') & g.home_score.notna()]; day = g.groupby(['season', 'week']).gameday.max().rename('day').reset_index()
    p = f.player_weeks(2019, 2026).merge(day, on=['season', 'week']); last = p.day.max()
    return {d: p[(p.day > d) & (p.day <= d + pd.Timedelta(days=days))].groupby('gsis_id').pts.sum() for d in dates if d + pd.Timedelta(days=days - 45) <= last}


def dynasty_table(days):
    """Quarterly start dates: Superflex price, redraft consensus, age, later price. Rows are players inside the top 200."""
    import ffdata as f
    v = f.sf_values().drop_duplicates(['commit_date', 'fp_id']); dates = pd.DatetimeIndex(sorted(v.commit_date.unique())); snap = {d: x.set_index('fp_id') for d, x in v.groupby('commit_date')}
    red = f.ecr(['redraft-overall']).drop_duplicates(['scrape_date', 'fp_id']); to = f.fp_to_gsis(); starts = dates[(dates.month.isin([2, 5, 8, 11])) & (dates.day <= 9)]; ahead = points_ahead(starts)
    born = pd.to_datetime(f.ids().drop_duplicates('fp_id').set_index('fp_id').birthdate, errors='coerce'); out = []
    for d in starts:
        later = dates[np.argmin(np.abs((dates - d - pd.Timedelta(days=days)).days))]
        if abs((later - d).days - days) > 14: continue
        a = snap[d]; a = a[a.ecr_2qb.rank() <= 200]; r = f.snapshot_before(red, d).set_index('fp_id').ecr
        gsis = pd.Series(a.index, a.index).map(to); pts = gsis.map(ahead[d]).fillna(0).where(gsis.notna()) if d in ahead else np.nan
        out.append(pd.DataFrame({'price': a.value_2qb, 'pos': a.pos, 'pts': pts, 'later': np.log(snap[later].value_2qb.reindex(a.index).fillna(50)) - np.log(a.value_2qb), 'redraft': -r.reindex(a.index), 'young': born.reindex(a.index).map(lambda x: x.toordinal() if pd.notna(x) else np.nan), 'start': d, 'ly': d.year if d.month >= 3 else d.year - 1}))
    return pd.concat(out)


def yardstick():
    rng = np.random.default_rng(3); t = weekly_table(); t['random'] = rng.random(len(t)); wk = ['season', 'week', 'pos']; res = {}
    lists = {'sunday_list_judged_against_thursday_list': ('thu', 'sun'), 'average_of_last_4_games_judged_against_sunday_list': ('sun', 'usage'), 'random_opinion_judged_against_sunday_list': ('sun', 'random')}
    res['weekly_tie_breaker_within_3_places'] = {k: run(t, b, c, 'pts', wk, ['season', 'week'], ranks=3) for k, (b, c) in lists.items()}
    res['weekly_disputes'] = {k: run(t, b, c, 'pts', wk, ['season', 'week']) for k, (b, c) in lists.items()}
    y = dynasty_table(182); y['random'] = rng.random(len(y)); opinions = (('redraft_experts_prefer', 'redraft'), ('younger_player', 'young'), ('random_opinion', 'random'))
    res['equal_dynasty_price_value_after_6_months'] = {k: run(y, 'price', c, 'later', ['start', 'pos'], ['ly'], near=.05) for k, c in opinions}
    res['equal_dynasty_price_points_in_the_next_12_months'] = {k: run(y, 'price', c, 'pts', ['start', 'pos'], ['ly'], near=.05) for k, c in opinions}
    res['_meta'] = {'label': 'REAL', 'reading': 'share_right 0.5 = the opinion adds nothing (tie-breaker, equal price) or is as good as the list (disputes). needed = weeks (or league years) to tell 0.50 from 0.53.', 'weeks': int(t[['season', 'week']].drop_duplicates().shape[0]), 'start_dates': int(y.start.nunique())}
    os.makedirs(f'{HERE}/results', exist_ok=True); json.dump(res, open(f'{HERE}/results/pp_test_yardstick.json', 'w'), indent=1); print(json.dumps(res))


def real(path):
    import ffdata as f
    x = pd.read_csv(path); x['known_at'] = pd.to_datetime(x.known_at, utc=True); x['pos'] = x.pos.replace({'FB': 'RB'}); i = f.ids().dropna(subset=['gsis_id']); x['key'] = x.name.map(norm) + x.pos
    i = i.assign(key=i.name.map(norm) + i.position.replace({'FB': 'RB'})).drop_duplicates('key', keep='last').set_index('key'); x['gsis_id'], x['fp_id'] = x.key.map(i.gsis_id), x.key.map(i.fp_id)
    print(f"{x.gsis_id.notna().mean():.0%} of rows matched to a player"); t = weekly_table().reset_index(); parts = []
    for (s, w, cut), g in t.groupby(['season', 'week', 'cut']):
        p = x[(x.kind == 'weekly') & (x.known_at <= cut) & (x.known_at >= cut - pd.Timedelta(days=4)) & x.pos.isin(list(CAP))].sort_values('known_at').drop_duplicates('gsis_id', keep='last')
        if len(p) > 50: parts.append(g.merge(p[['gsis_id', 'value']], on='gsis_id').set_index('gsis_id'))
    for name, k in (('TIE-BREAKER', 3), ('DISPUTES', None)) if parts else ():
        s = run(pd.concat(parts), 'sun', 'value', 'pts', ['season', 'week', 'pos'], ['season', 'week'], ranks=k); print('WEEKLY', name, json.dumps(s), verdict(s))
    if not parts: print('WEEKLY no week with both lists yet')
    v = f.sf_values().drop_duplicates(['commit_date', 'fp_id']); last = v.commit_date.max(); found = False
    for at, p in x[x.kind == 'dynasty'].groupby('known_at'):
        a = f.sf_values(); a = a[a.commit_date <= at.tz_localize(None)]; a = a[a.commit_date == a.commit_date.max()].drop_duplicates('fp_id').set_index('fp_id'); d = a.commit_date.iloc[0]
        if (last - d).days < 170: continue
        b = v[v.commit_date == min(v.commit_date.unique(), key=lambda q: abs((q - d).days - 182))].set_index('fp_id'); found = True
        ahead = points_ahead([d]); gsis = pd.Series(a.index, a.index).map(f.fp_to_gsis())
        g = pd.DataFrame({'price': a.value_2qb, 'pos': a.pos, 'later': np.log(b.value_2qb.reindex(a.index).fillna(50)) - np.log(a.value_2qb), 'pts': gsis.map(ahead[d]).fillna(0) if d in ahead else 0., 'value': p.drop_duplicates('fp_id').set_index('fp_id').value.reindex(a.index)})[a.ecr_2qb.rank() <= 200].dropna()
        for what in ('later', 'pts'):
            z = pd.concat([duels(q, 'price', 'value', what, .05) for _, q in g.groupby('pos')])
            if len(z): print('DYNASTY', at.date(), {'later': 'value after 6 months', 'pts': 'points in 12 months'}[what], json.dumps({'share_right': round(float((z.gain > 0).mean()), 3), 'pairs': len(z), 'players': len(g)}), '(one start date is one period)')
    if not found: print('DYNASTY no file is 6 months old yet')


if __name__ == '__main__':
    real(sys.argv[sys.argv.index('--dated') + 1]) if '--dated' in sys.argv else yardstick()
