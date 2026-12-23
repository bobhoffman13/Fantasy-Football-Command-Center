"""W3 (REAL): streaming defences, quarterbacks and tight ends, and whether schedules are worth anything.

Defence scoring used here (Sleeper's usual defaults, ASSUMED): sack 1, interception 2, opponent fumble recovered 2, safety 2, blocked kick 2,
defensive or return touchdown 6, points allowed 0/1-6/7-13/14-20/21-27/28-34/35+ = 10/7/4/1/0/-1/-4. Points allowed = the opponent's final
score. Forced fumbles are not scored. Betting lines are CLOSING lines, a little later and sharper than what is known when waivers run.
Skill positions: half-PPR, no TE premium. All intervals: 95% over whole seasons.
  python3 -W ignore research/ffcc-2027/i-weekly/py/w3_streaming.py
"""
from common import *

RNG = np.random.default_rng(3)
pd.set_option('display.width', 220)


# ================================================================ (a) defences
def dst_table(first=2013):
    out = []
    for y in range(first, 2027):
        x = pd.read_parquet(f'{f.DATA}/nflverse/stats_player_week_{y}.parquet')
        x = x[x.season_type == 'REG']; g = lambda c: x[c].fillna(0)
        td = g('def_tds') + g('special_teams_tds') + g('fumble_recovery_tds').where(g('fumble_recovery_opp') > 0, 0)
        v = g('def_sacks') + 2 * (g('def_interceptions') + g('fumble_recovery_opp') + g('def_safeties') + g('def_punt_blocks') + g('def_fg_blocks') + g('def_pat_blocks')) + 6 * td
        out.append(x.assign(team=x.team.replace(TEAM), v=v).groupby(['season', 'week', 'team'], as_index=False).v.sum())
    t = team_games(); t = t[t.pa.notna() & (t.week <= 17) & (t.season >= first)]
    d = t.merge(pd.concat(out), on=['season', 'week', 'team'], how='left')
    pa = d.pa
    d['dst'] = d.v.fillna(0) + np.select([pa == 0, pa <= 6, pa <= 13, pa <= 20, pa <= 27, pa <= 34], [10, 7, 4, 1, 0, -1], -4)
    return d


def pre_dst():
    """Last preseason defence ranking before each season (from the kicker-and-defence page in 2020)."""
    e = f.ecr(['redraft-dst', 'redraft-kdst'], '2020-08-01'); e = e[e.pos == 'DST']; e['team'] = e.team.replace(TEAM)
    g = f.games(); k0 = g[(g.week == 1) & (g.game_type == 'REG')].groupby('season').gameday.min()
    out = []
    for s in range(2020, 2027):
        x = e[(e.scrape_date < k0[s]) & (e.scrape_date > k0[s] - pd.Timedelta(days=30))]
        x = x[x.scrape_date == x.scrape_date.max()].sort_values('ecr').drop_duplicates('team')
        out.append(pd.DataFrame({'season': s, 'team': x.team.values, 'pre': np.arange(1, len(x) + 1)}))
    return pd.concat(out)


def weekly_dst():
    e = f.ecr(['weekly-dst'], '2020-08-01'); e['team'] = e.team.replace(TEAM)
    t = team_games(); cal = t.groupby(['season', 'week']).kick.agg(['min', 'max'])
    out = []
    for (s, w), c in cal.loc[2020:].iterrows():
        x = e[(e.scrape_date >= c['min'].normalize() - pd.Timedelta(days=3)) & (e.scrape_date <= c['min'].normalize() + pd.Timedelta(days=2))]
        if len(x):
            x = x[x.scrape_date == x.scrape_date.max()].sort_values('ecr').drop_duplicates('team')
            out.append(pd.DataFrame({'season': s, 'week': w, 'team': x.team.values, 'wk': np.arange(1, len(x) + 1)}))
    return pd.concat(out)


def defences():
    d = dst_table()
    d = d.sort_values(['team', 'season', 'week'])
    d['own'] = d.groupby(['team', 'season']).dst.transform(lambda v: v.shift().expanding().mean())
    R = {'n': len(d), 'averagePoints': float(d.dst.mean()), 'sd': float(d.dst.std())}
    # what one implied point is worth, and whether the defence's own form adds anything once the line is known
    def slopes(cols, q):
        r = []
        for s, x in q.groupby('season'):
            X = np.c_[np.ones(len(x)), x[cols]]; r.append(np.linalg.lstsq(X, x.dst, rcond=None)[0][1:])
        return {c: season_ci([v[i] for v in r]) for i, c in enumerate(cols)}
    q = d[(d.week >= 5) & d.own.notna()]
    R['pointsPerImpliedPoint'] = slopes(['opp_implied'], d)['opp_implied']
    R['withOwnForm'] = slopes(['opp_implied', 'own'], q)
    e = d[d.season >= 2020].merge(pre_dst(), on=['season', 'team'], how='left').merge(weekly_dst(), on=['season', 'week', 'team'], how='left')
    e['pre'] = e.pre.fillna(33)
    b, a0 = np.polyfit(d[d.season < 2020].opp_implied, d[d.season < 2020].dst, 1)            # line -> points, fitted on 2013-2019 only
    e['exp'] = a0 + b * e.opp_implied
    R['lineToPoints2013to2019'] = {'intercept': float(a0), 'perImpliedPoint': float(b)}
    real, expd = [], []
    for (s, w), x in e.groupby(['season', 'week']):
        free = x[x.pre > 11].sort_values('opp_implied')                        # the other 11 teams hold the 11 best drafted defences
        own = free[free.own.notna()].sort_values('own', ascending=False)
        noise = [free.index[(free.opp_implied + RNG.normal(0, 1.5, len(free))).argmin()] for _ in range(40)]
        for col, rows in (('dst', real), ('exp', expd)):
            r = {'season': s, 'week': w, 'randomFree': free[col].mean(), 'streamNoisyLine': free.loc[noise, col].mean(), 'streamByForm': own[col].iloc[0] if len(own) else np.nan}
            for k in (1, 2, 3, 4, 6):
                r[f'stream{k}'] = free[col].iloc[k - 1]                         # you get the k-th best matchup on the wire
            if free.wk.notna().sum() > 5:
                r['streamExperts'] = free.sort_values('wk')[col].iloc[0]
            held = x.set_index('pre')[col]
            for lo, hi, n in ((1, 3, 'hold1to3'), (1, 12, 'hold1to12'), (8, 12, 'hold8to12')):   # hold one, stream on its bye
                r[n] = float(np.mean([held.get(k, free[col].iloc[0]) for k in range(lo, hi + 1)]))
            rows.append(r)
    p, px = pd.DataFrame(real), pd.DataFrame(expd)
    cols = [c for c in p if c not in ('season', 'week')]
    R['pointsPerWeek'] = {c: season_ci(p.groupby('season')[c].mean()) for c in cols}
    vs = (('stream1', 'hold1to12'), ('stream1', 'hold1to3'), ('stream1', 'hold8to12'), ('stream2', 'hold1to12'), ('stream3', 'hold1to12'), ('stream4', 'hold1to12'), ('stream6', 'hold1to12'),
          ('streamNoisyLine', 'hold1to12'), ('streamExperts', 'hold1to12'), ('stream1', 'streamExperts'), ('streamByForm', 'hold1to12'), ('randomFree', 'hold1to12'))
    R['streamMinusHold'] = {f'{a} minus {b}': season_ci((p[a] - p[b]).groupby(p.season).mean()) for a, b in vs}
    R['streamMinusHoldExpectedFromLine'] = {f'{a} minus {b}': season_ci((px[a] - px[b]).groupby(px.season).mean()) for a, b in vs}
    R['weeks'] = len(p)
    # is preseason or first-half quality persistent at all?
    half = d.assign(h=np.where(d.week <= 8, 'a', 'b')).groupby(['season', 'team', 'h']).dst.mean().unstack()
    R['firstHalfToSecondHalfCorrelation'] = season_ci([g.a.corr(g.b) for _, g in half.groupby(level=0) if g.b.notna().sum() > 20])
    pq = e.groupby(['season', 'team']).agg(pre=('pre', 'first'), m=('dst', 'mean')).reset_index()
    R['preseasonRankToSeasonAverageSpearman'] = season_ci([-g.pre.corr(g.m, method='spearman') for _, g in pq.groupby('season')])
    return R


# ================================================================ (b) quarterbacks and tight ends
def wednesday():
    """Weekly consensus as it stood on Wednesday (waiver morning), 2021 on. Same archive as the Sunday snapshot."""
    h = pd.read_parquet(frozen('fp_weekly_history.parquet'), columns=['fantasypros_id', 'pos', 'ecr', 'commit_utc'])
    h['gsis_id'] = h.fantasypros_id.map(f.fp_to_gsis()); h['et'] = h.commit_utc.dt.tz_convert('America/New_York').dt.tz_localize(None)
    t = team_games(); cal = t.groupby(['season', 'week']).kick.max()
    snaps = np.sort(h.et.unique()); out = []
    for (s, w), last in cal.loc[2021:].items():
        sunday = last.normalize() - pd.Timedelta(days=(last.dayofweek + 1) % 7)
        lo, hi = sunday - pd.Timedelta(days=4), sunday - pd.Timedelta(days=3)     # Wednesday
        c = snaps[(snaps >= np.datetime64(lo)) & (snaps < np.datetime64(hi))]
        if len(c):
            x = h[h.et == c.max()].dropna(subset=['gsis_id']).sort_values('ecr').drop_duplicates(['pos', 'gsis_id'])
            out.append(x.assign(season=s, week=w, wed=x.groupby('pos').cumcount() + 1)[['season', 'week', 'gsis_id', 'wed']])
    return pd.concat(out).drop_duplicates(['season', 'week', 'gsis_id'])


def streaming():
    d = add_projections(panel()); r = ros()[['season', 'week', 'gsis_id', 'ros_rank']]
    d = d.merge(r, on=['season', 'week', 'gsis_id'], how='left').merge(wednesday(), on=['season', 'week', 'gsis_id'], how='left')
    pre = pd.concat([d.dropna(subset=['prior_cons'])[['season', 'gsis_id', 'pos', 'prior_cons']].drop_duplicates(['season', 'gsis_id'])])
    pre['pre'] = pre.sort_values('prior_cons', ascending=False).groupby(['season', 'pos']).cumcount() + 1
    d = d.merge(pre[['season', 'gsis_id', 'pre']], on=['season', 'gsis_id'], how='left')
    d['score'] = d.pts.where(d.played, 0.0).fillna(0.0)
    d['exp'] = d.proj.fillna(0) * d.played                                        # less noisy: what the consensus expected of him, if he played
    R = {}
    for pos, taken in (('QB', (12, 15, 20, 28)), ('TE', (12, 15, 20))):
        x = d[(d.pos == pos)]
        weeks = x[x.proj.notna()].groupby(['season', 'week']).size().index
        both = {}
        for col in ('score', 'exp'):
            rows = []
            for s, w in weeks:
                z = x[(x.season == s) & (x.week == w)]
                row = {'season': s, 'week': w}
                for k in taken:                                                   # the others hold the k best by rest-of-season consensus
                    free = z[~(z.ros_rank <= k)]
                    sun = free[free.proj.notna() & ~free.report_status.isin(['Out', 'Doubtful'])].sort_values('rk_s')
                    row[f'stream{k}'] = sun[col].iloc[0]
                    if free.wed.notna().any():
                        row[f'streamWed{k}'] = free.sort_values('wed')[col].iloc[0]   # claimed on Wednesday, started whatever happens
                for p in range(1, 25):                                            # hold the p-th drafted; on bye or when he does not play use the wire (15 taken)
                    h = z[z.pre == p]
                    row[f'hold{p}'] = h[col].iloc[0] if len(h) and h.played.iloc[0] else row['stream15']
                rows.append(row)
            both[col] = pd.DataFrame(rows)
        late = (11, 15) if pos == 'QB' else (10, 14)
        bands = ((1, 3), (4, 6), (7, 10), late, (16, 20))
        o = {'weeks': len(both['score']), 'similarCost': f'drafted {late[0]}-{late[1]}'}
        for col, tag in (('score', ''), ('exp', 'ExpectedFromConsensus')):
            m = both[col].groupby('season').mean(numeric_only=True)
            band = lambda a, b: m[[f'hold{p}' for p in range(a, b + 1)]].mean(axis=1)
            o['pointsPerWeek' + tag] = {**{f'stream, {k} taken': season_ci(m[f'stream{k}']) for k in taken}, **{f'stream claimed on Wednesday, {k} taken': season_ci(m[f'streamWed{k}'].dropna()) for k in taken},
                                        **{f'hold drafted {a}-{b}': season_ci(band(a, b)) for a, b in bands}}
            o['streamMinusHold' + tag] = {f'stream ({k} taken) minus hold drafted {a}-{b}': season_ci(m[f'stream{k}'] - band(a, b)) for k in taken for a, b in bands}
            if not tag:
                o['bySeasonStream15MinusLate'] = {int(k): float(v) for k, v in (m.stream15 - band(*late)).items()}
        R[pos] = o
    return R


# ================================================================ (c) strength of schedule
def schedule():
    d = pd.read_parquet(frozen('panel.parquet')); d = d[(d.week <= 17) & d.played & (d.season <= 2025)]
    d['pts'] = d.pts.fillna(0.0)
    tg = team_games()[['season', 'week', 'team', 'opp']]
    R = {'_note': 'Weeks 15 to 17 (15 and 16 before 2021). A "defence" is every opponent. Measured through week 10 only.'}
    a = d[d.week <= 10].copy()
    s_mean = a.groupby(['season', 'gsis_id']).pts.agg(['sum', 'size'])
    a = a.join(s_mean, on=['season', 'gsis_id'])
    a['others'] = np.where(a['size'] > 1, (a['sum'] - a.pts) / (a['size'] - 1).clip(lower=1), np.nan)   # his average in his OTHER games through week 10
    a['x'] = a.pts - a.others
    g = a.groupby(['season', 'pos', 'opp', 'week']).agg(raw=('pts', 'sum'), adj=('x', 'sum')).reset_index()
    allow = g.groupby(['season', 'pos', 'opp']).agg(raw=('raw', 'mean'), adj=('adj', 'mean')).reset_index()
    for c in ('raw', 'adj'):
        allow[c] -= allow.groupby(['season', 'pos'])[c].transform('mean')
    half = a.assign(h=a.week <= 5).groupby(['season', 'pos', 'opp', 'h', 'week']).x.sum().groupby(level=[0, 1, 2, 3]).mean().unstack()
    def later(lo, hi):
        z = d[d.week.between(lo, hi)].join(s_mean, on=['season', 'gsis_id'])
        z = z[z['size'] >= 4]; z['x'] = z.pts - z['sum'] / z['size']
        return z.groupby(['season', 'pos', 'opp', 'week']).x.sum().groupby(level=[0, 1, 2]).mean().rename('later').reset_index()
    tests = {}
    for name, (lo, hi) in {'weeks 15-17': (15, 17), 'weeks 11-14': (11, 14)}.items():
        m = allow.merge(later(lo, hi), on=['season', 'pos', 'opp'])
        tests[name] = {}
        for pos in POS + ['all']:
            z = m if pos == 'all' else m[m.pos == pos]
            by = [x for _, x in z.groupby('season')]
            cor = lambda c: season_ci([np.mean([y[c].corr(y.later) for _, y in x.groupby('pos')]) for x in by])
            slope = season_ci([np.sum((x.adj - x.adj.mean()) * (x.later - x.later.mean())) / np.sum((x.adj - x.adj.mean()) ** 2) for x in by])
            tests[name][pos] = {'corrRawPointsAllowed': cor('raw'), 'corrAdjustedPointsAllowed': cor('adj'), 'shareOfEdgeThatPersists': slope, 'n': len(z), 'spreadOfAdjusted': float(z.adj.std())}
    R['persistence'] = tests
    R['withinFirstTenWeeks'] = {p: season_ci([x[True].corr(x[False]) for _, x in half.xs(p, level='pos').groupby(level=0)]) for p in POS}
    # last year's defence as this year's preseason schedule rating
    full = d.join(d.groupby(['season', 'gsis_id']).pts.agg(['sum', 'size']), on=['season', 'gsis_id'])
    full = full[full['size'] > 3]; full['x'] = full.pts - (full['sum'] - full.pts) / (full['size'] - 1)
    yr = full.groupby(['season', 'pos', 'opp', 'week']).x.sum().groupby(level=[0, 1, 2]).mean().rename('v').reset_index()
    y2 = yr.merge(yr.assign(season=yr.season + 1), on=['season', 'pos', 'opp'], suffixes=('', '_last'))
    R['lastYearToThisYear'] = {p: season_ci([x.v.corr(x.v_last) for _, x in y2[y2.pos == p].groupby('season')]) for p in POS}

    # decision value: after week 10 choose between two similar players; take the easier weeks 15 to 17
    w = tg.merge(allow, on=['season', 'opp'])
    sos = w[w.week.between(15, 17)].groupby(['season', 'team', 'pos']).adj.mean().rename('sos').reset_index()
    fin = d[d.week.between(15, 17)].groupby(['season', 'gsis_id']).agg(pp=('pts', 'mean'), games=('pts', 'size')).reset_index()
    def pairs(tab, key, window, lim):
        out = []
        for (s, pos), x in tab.groupby(['season', 'pos']):
            x = x.sort_values(key); k, S, y, G = x[key].to_numpy(), x.sos.to_numpy(), x.pp.to_numpy(), x.games.to_numpy()
            for i in range(len(x)):
                for j in range(i + 1, len(x)):
                    if k[j] - k[i] > window[pos]: break
                    e, h = (i, j) if S[i] > S[j] else (j, i)
                    out.append((s, pos, abs(S[i] - S[j]), y[e] - y[h], y[i] - y[j]))
        return pd.DataFrame(out, columns=['season', 'pos', 'gap', 'gain', 'better'])
    lim = {'QB': 24, 'RB': 36, 'WR': 54, 'TE': 18}
    team10 = d[d.week <= 10].sort_values('week').drop_duplicates(['season', 'gsis_id'], keep='last')[['season', 'gsis_id', 'pos', 'team']]
    # sample 1: expert rest-of-season rank in week 11, 2020 to 2025
    rr = ros(); rr = rr[(rr.week == 11)][['season', 'gsis_id', 'pos', 'ros_rank']]
    t1 = rr[rr.ros_rank <= rr.pos.map(lim)].merge(team10[['season', 'gsis_id', 'team']], on=['season', 'gsis_id']).merge(sos, on=['season', 'team', 'pos']).merge(fin, on=['season', 'gsis_id'])
    # sample 2: own average through week 10 (at least 6 games), 2013 to 2025
    m2 = s_mean[s_mean['size'] >= 6].assign(avg=lambda x: x['sum'] / x['size']).reset_index().merge(team10, on=['season', 'gsis_id'])
    m2['rk'] = m2.groupby(['season', 'pos']).avg.rank(ascending=False, method='first')
    t2 = m2[m2.rk <= m2.pos.map(lim)].merge(sos, on=['season', 'team', 'pos']).merge(fin, on=['season', 'gsis_id'])
    val = {}
    for name, t, key in (('similar expert rest-of-season rank, 2020-2025', t1, 'ros_rank'), ('similar average through week 10, 2013-2025', t2, 'rk')):
        p = pairs(t, key, {'QB': 3, 'RB': 3, 'WR': 4, 'TE': 3}, lim); big = p[p.gap >= p.groupby('pos').gap.transform(lambda v: v.quantile(.75))]
        ci = lambda x, c='gain': ratio_ci(x[c], np.ones(len(x)), x.season)
        val[name] = {'pairs': len(p), 'players': len(t), 'easierScheduleGainPerGame': ci(p), 'biggestQuarterOfScheduleGaps': ci(big), 'easierScheduleWins': ratio_ci((p.gain > 0) + .5 * (p.gain == 0), np.ones(len(p)), p.season),
                     'byPos': {k: ci(g) for k, g in p.groupby('pos')}, 'averageScheduleGap': float(p.gap.mean())}
    R['choosingByPlayoffSchedule'] = val

    # weekly version: is the matchup a useful tie-breaker between two players the experts rank within 3 spots?
    e = add_projections(panel()); e = e[e.played & ~e.early & (e.rk_s <= e.pos.map(lim)) & e.opp_allow.notna() & (e.week >= 5)]
    out = []
    for (s, wk, pos), x in e.groupby(['season', 'week', 'pos']):
        x = x.sort_values('rk_s'); k, S, y = x.rk_s.to_numpy(), x.opp_allow.to_numpy(), x.pts.to_numpy()
        for i in range(len(x)):
            for j in range(i + 1, len(x)):
                if k[j] - k[i] > 3: break
                m, o = (i, j) if S[i] > S[j] else (j, i)
                out.append((s, pos, y[m] - y[o], y[i] - y[j], abs(S[i] - S[j])))
    q = pd.DataFrame(out, columns=['season', 'pos', 'matchup', 'rank', 'gap']); one = np.ones(len(q))
    big = q[q.gap >= q.groupby('pos').gap.transform(lambda v: v.quantile(.75))]
    R['matchupAsWeeklyTieBreaker'] = {'pairs': len(q), 'easierMatchupGain': ratio_ci(q.matchup, one, q.season), 'higherExpertRankGain': ratio_ci(q['rank'], one, q.season),
                                      'easierMatchupWins': ratio_ci((q.matchup > 0) + .5 * (q.matchup == 0), one, q.season), 'biggestQuarterOfMatchupGaps': ratio_ci(big.matchup, np.ones(len(big)), big.season)}
    return R


if __name__ == '__main__':
    meta = {'label': 'REAL', 'source': 'nflverse results, schedules and closing lines; FantasyPros consensus via the DynastyProcess archive. Aggregates only.',
            'interval': '95% t interval over seasons (mean of season means) or delete-one-season jackknife (pooled ratios)', 'through': '2026 week 15',
            'caveats': ['Closing lines are later than waiver time; streamNoisyLine adds 1.5 points of noise to each implied total.', 'Expert snapshots for defences are from Thursday night, after most waivers.', 'Six or seven seasons.']}
    res = {'_meta': meta}
    show = lambda o, k='', depth=0: [(print('  ' * depth + f'[{a}]'), show(v, a, depth + 1)) if isinstance(v, dict) and 'mean' not in v else print('  ' * depth + f'{a}: ' + (f"{v['mean']:.3f} [{v['lo']:.3f}, {v['hi']:.3f}] s={v['seasons']} n={v.get('n', '')}" if isinstance(v, dict) and v['mean'] is not None and v['lo'] is not None else str(v))) for a, v in o.items()] if isinstance(o, dict) else None
    for name, fn in (('defences', defences), ('quarterbacksAndTightEnds', streaming), ('strengthOfSchedule', schedule)):
        res[name] = fn(); print('\n=====', name); show(res[name])
    save('w3_streaming', res)
