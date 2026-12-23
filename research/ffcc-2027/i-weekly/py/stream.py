"""REAL: streaming defences, kickers, quarterbacks and tight ends against keeping one, and whether the weeks 15 to 17 schedule can be planned in October.
Defences and kickers are team units. Scoring: Sleeper defaults (kicker 3/4/5 by distance, +1 point after, -1 per miss)."""
import importlib.util, sys
import numpy as np
import pandas as pd
import common as c

f = c.f
TEAM = {'OAK': 'LV', 'SD': 'LAC', 'STL': 'LA', 'ARZ': 'ARI', 'BLT': 'BAL', 'CLV': 'CLE', 'HST': 'HOU', 'SL': 'LA', 'JAC': 'JAX', 'LAR': 'LA', 'WSH': 'WAS'}
fx = lambda s: s.replace(TEAM)


def units(first=2009):
    """season, week, team, opp, own and opponent implied points (closing line), defence and kicker points."""
    out = []
    for y in range(first, 2027):
        d = pd.read_parquet(f'{f.DATA}/nflverse/stats_player_week_{y}.parquet')
        d = d[d.season_type == 'REG']
        g = lambda k: d[k].fillna(0) if k in d else 0.0
        df = g('def_sacks') + 2 * g('def_interceptions') + 2 * g('fumble_recovery_opp') + 2 * g('def_safeties') + 6 * (g('def_tds') + g('special_teams_tds') + np.where(g('fumble_recovery_opp') > 0, g('fumble_recovery_tds'), 0)) \
            + 2 * (g('def_punt_blocks') + g('def_pat_blocks') + g('def_fg_blocks'))
        k = 3 * (g('fg_made_0_19') + g('fg_made_20_29') + g('fg_made_30_39')) + 4 * g('fg_made_40_49') + 5 * (g('fg_made_50_59') + g('fg_made_60_')) + g('pat_made') - g('fg_missed') - g('fg_blocked') - g('pat_missed') - g('pat_blocked')
        out.append(pd.DataFrame({'season': d.season.astype(int), 'week': d.week.astype(int), 'team': fx(d.team), 'v': df, 'k': np.where(d.position.eq('K') | (g('fg_att') + g('pat_att') > 0), k, 0.0)}).groupby(['season', 'week', 'team'], as_index=False).sum())
    v = pd.concat(out, ignore_index=True)
    g = f.games(); g = g[(g.game_type == 'REG') & (g.season >= first)]
    h = lambda a, b, sg: pd.DataFrame({'season': g.season, 'week': g.week, 'team': fx(g[f'{a}_team']), 'opp': fx(g[f'{b}_team']), 'pf': g[f'{a}_score'], 'pa': g[f'{b}_score'], 'home': int(sg > 0), 'imp': (g.total_line + sg * g.spread_line) / 2, 'oimp': (g.total_line - sg * g.spread_line) / 2, 'dome': g.roof.isin(['dome', 'closed']).astype(int)})
    x = pd.concat([h('home', 'away', 1), h('away', 'home', -1)]).dropna(subset=['pa']).merge(v, on=['season', 'week', 'team'], how='left')
    x['dst'] = x.v + np.select([x.pa == 0, x.pa <= 6, x.pa <= 13, x.pa <= 20, x.pa <= 27, x.pa <= 34], [10, 7, 4, 1, 0, -1], -4)
    return x.sort_values(['season', 'week', 'team']).reset_index(drop=True)


def consensus(kind):
    """Weekly and rest-of-season expert order per team unit and week, 2020 week 6 on (snapshot of the Thursday before)."""
    ids = f.ids().dropna(subset=['fp_id']).drop_duplicates('fp_id').set_index('fp_id')
    g = f.games(); cal = g[(g.game_type == 'REG') & (g.season >= 2020)].groupby(['season', 'week']).gameday.agg(['min', 'max']).reset_index()
    res = []
    for page, nm in ((f'weekly-{kind}', 'wk'), (f'redraft-{kind}', 'ros')):
        e = f.ecr([page]); e['team'] = fx(e.team)
        for r in cal.itertuples():
            s = e[(e.scrape_date >= r.min - pd.Timedelta(days=4 if nm == 'ros' else 2)) & (e.scrape_date <= r.min + pd.Timedelta(days=2))]
            if len(s):
                s = s[s.scrape_date == s.scrape_date.max()].sort_values('ecr').drop_duplicates('team')
                res.append(pd.DataFrame({'season': r.season, 'week': r.week, 'team': s.team, 'src': nm, 'rk': np.arange(1, len(s) + 1)}))
    return pd.concat(res).pivot_table(index=['season', 'week', 'team'], columns='src', values='rk').reset_index()


def per_season(v):
    r = c.season_t(list(v.values)); r['bySeason'] = {int(k): float(x) for k, x in v.items()}
    return r


def stream_unit(u, y, line, sign, cons, others=11):
    """y: points column. line: betting-line column, sign +1 = higher is better."""
    x = u[u.week <= 17].copy()
    x['form'] = x.sort_values('week').groupby(['season', 'team'])[y].transform(lambda s: s.shift(1).expanding().mean())
    ly = x.groupby(['season', 'team'])[y].mean().rename('last').reset_index(); ly['season'] += 1
    x = x.merge(ly, how='left', on=['season', 'team'])
    n = x.groupby(['season', 'team']).cumcount()
    mu = x[y].mean()
    x['form'] = (x.form.fillna(0) * n + 6 * (mu + .3 * (x['last'].fillna(mu) - mu))) / (n + 6)        # shrunk season to date
    # one week early: next week's opponent judged only by the lines of earlier games this season (his usual implied points, and what this unit's opponents were given)
    if line == 'oimp':
        x = x.sort_values(['season', 'week'])
        x['a'] = x.groupby(['season', 'opp']).oimp.transform(lambda s: s.shift(1).expanding().mean()); x['b'] = x.groupby(['season', 'team']).oimp.transform(lambda s: s.shift(1).expanding().mean())
        x['early'] = -(x.a.fillna(22) + x.b.fillna(22) - 22 - np.where(x.home == 1, 1, -1))
    out = {}
    def run(z, owned_by, keep_by, pick):
        rows = []
        for s, q in z.groupby('season'):
            wks = sorted(q.week.unique()); first = q[q.week == wks[0]].sort_values(keep_by, ascending=keep_by == 'ros')
            for w in wks:
                a = q[q.week == w]
                own = set(q[q.week == w].sort_values(owned_by, ascending=owned_by == 'ros').team.head(others))
                free = a[~a.team.isin(own)]
                if len(free) < 6:
                    continue
                r = {'season': s, 'week': w, 'average unit': a[y].mean()}
                for nm, (col, sg) in pick.items():
                    r[f'stream: {nm}'] = free.sort_values(col, ascending=sg < 0)[y].iloc[0]
                    r[f'stream third best: {nm}'] = free.sort_values(col, ascending=sg < 0)[y].iloc[2]
                    r[f'any of 32: {nm}'] = a.sort_values(col, ascending=sg < 0)[y].iloc[0]
                for nm, rng in (('keep, drafted 1 to 3', range(0, 3)), ('keep, drafted 4 to 8', range(3, 8)), ('keep, drafted 9 to 12', range(8, 12))):
                    v = []
                    for t in first.team.iloc[list(rng)]:
                        m = a[a.team == t]
                        v.append(m[y].iloc[0] if len(m) else free.sort_values(line, ascending=sign < 0)[y].iloc[0])      # bye: stream
                    r[nm] = np.mean(v)
                rows.append(r)
        d = pd.DataFrame(rows).set_index(['season', 'week']); m = d.groupby(level=0).mean()
        ref = m['keep, drafted 1 to 3']
        return {'pointsPerWeek': {k: per_season(m[k]) for k in m}, 'againstKeepingATopThreeUnit': {k: per_season(m[k] - ref) for k in m if k.startswith('stream')}, 'againstKeeping4to8': {k: per_season(m[k] - m['keep, drafted 4 to 8']) for k in m if k.startswith('stream')}, 'weeks': int(len(d))}
    z = x[x.season >= 2010]
    out['2010 to 2026, no experts: owned and drafted by past points'] = run(z, 'form', 'form', {'betting line': (line, sign), 'season average': ('form', 1), **({'one week early, from earlier lines': ('early', 1)} if line == 'oimp' else {})})
    e = x.merge(cons, on=['season', 'week', 'team'], how='inner'); e = e[e.wk.notna() & e.ros.notna()]
    out['2020 to 2026, experts: owned and drafted by rest-of-season consensus'] = run(e, 'ros', 'ros', {'betting line': (line, sign), 'weekly experts': ('wk', -1), **({'one week early, from earlier lines': ('early', 1)} if line == 'oimp' else {})})
    return out


def stream_player(d, pos, own_cut=50, rosters=12):
    """1QB league: keep the player drafted k-th, or start the best weekly-ranked player who is free (rostered in under own_cut % of public leagues)."""
    q = d[(d.pos == pos) & (d.season >= 2021) & (d.week <= 17)]
    rows = []
    for s, z in q.groupby('season'):
        pre = z[(z.week == z.week.min()) & z.ros_rank.notna()].sort_values('ros_rank').gsis_id.tolist()
        for w, a in z.groupby('week'):
            r = a[a['rank'].notna()].sort_values('rank')
            free = r[r.owned_s.fillna(0) < own_cut]
            if len(free) < 3:
                continue
            o = {'season': s, 'week': w, 'stream: best free by weekly experts': free.pts.iloc[0], 'second free': free.pts.iloc[1], 'free rank': free['rank'].iloc[0]}
            for nm, rg in (('keep, drafted 1 to 4', range(0, 4)), ('keep, drafted 5 to 8', range(4, 8)), ('keep, drafted 9 to 12', range(8, 12)), ('keep, drafted 13 to 18', range(12, 18))):
                v = []
                for g in [pre[i] for i in rg]:
                    m = r[r.gsis_id == g]
                    v.append(m.pts.iloc[0] if len(m) else free.pts.iloc[0])       # bye or injured: stream
                o[nm] = np.mean(v)
                # keep him, but start the free one when experts rank that one at least three places higher this week
                v = []
                for g in [pre[i] for i in rg]:
                    m = r[r.gsis_id == g]
                    v.append(m.pts.iloc[0] if len(m) and m['rank'].iloc[0] <= free['rank'].iloc[0] + 2 else free.pts.iloc[0])
                o[f'{nm} + switch'] = np.mean(v)
            rows.append(o)
    m = pd.DataFrame(rows).groupby('season').mean()
    return {'pointsPerWeek': {k: per_season(m[k]) for k in m if k != 'week'}, 'streamMinusKeep': {k: per_season(m['stream: best free by weekly experts'] - m[k]) for k in m if k.startswith('keep') and 'switch' not in k},
            'switchMinusKeep': {k: per_season(m[f'{k} + switch'] - m[k]) for k in m if k.startswith('keep') and 'switch' not in k}, 'weeks': len(rows)}


def schedule(u, d):
    """Does what a defence allowed to a position up to week 8 say anything about weeks 15 to 17?"""
    p = f.player_weeks(2009, 2026); p['team'], p['opp'] = fx(p.team), fx(p.opponent_team)
    p = p[p.week <= 17]
    p['cum'] = p.sort_values('week').groupby(['gsis_id', 'season']).pts.transform('sum'); p['g'] = p.groupby(['gsis_id', 'season']).pts.transform('size')
    p['others'] = (p.cum - p.pts) / (p.g - 1).clip(lower=1)                   # his average in his other games
    p = p[p.g >= 4]
    out = {}
    a = p.groupby(['season', 'week', 'opp', 'position'], as_index=False).agg(x=('pts', 'sum'), e=('others', 'sum')); a['d'] = a.x - a.e
    e8 = p[p.week <= 8].copy()                                                # early view may not use later games: average of his other games up to week 8
    e8['c8'] = e8.groupby(['gsis_id', 'season']).pts.transform('sum'); e8['g8'] = e8.groupby(['gsis_id', 'season']).pts.transform('size'); e8 = e8[e8.g8 >= 3]
    e8['o8'] = (e8.c8 - e8.pts) / (e8.g8 - 1)
    b = e8.groupby(['season', 'week', 'opp', 'position'], as_index=False).agg(x=('pts', 'sum'), e=('o8', 'sum')); b['d'] = b.x - b.e
    early, late = b.groupby(['season', 'opp', 'position']).d.mean().rename('early'), a[a.week >= 15].groupby(['season', 'opp', 'position']).d.mean().rename('late')
    m = pd.concat([early, late], axis=1).dropna().reset_index()
    for pos, q in m.groupby('position'):
        sl = q.groupby('season').apply(lambda g: np.polyfit(g.early, g.late, 1)[0]); r = q.groupby('season').apply(lambda g: g.early.corr(g.late))
        lo, hi = q.groupby('season').early.transform(lambda s: s.rank(pct=True) <= .25), q.groupby('season').early.transform(lambda s: s.rank(pct=True) >= .75)
        gap = q[hi].groupby('season').late.mean() - q[lo].groupby('season').late.mean()
        out[pos] = {'carriesOver': per_season(sl), 'correlation': per_season(r), 'easiestMinusHardestQuarterThen': per_season(q[hi].groupby('season').early.mean() - q[lo].groupby('season').early.mean()), 'easiestMinusHardestQuarterWeeks15to17': per_season(gap), 'n': int(len(q))}
    # decision: two players the experts rate alike in week 8 or 9; take the one with the easier weeks 15 to 17
    al = early.reset_index().rename(columns={'opp': 'team', 'position': 'pos'}); games = u[(u.season >= 2020) & u.week.between(15, 17)][['season', 'week', 'team', 'opp']]
    sch = games.merge(al.rename(columns={'team': 'opp'}), on=['season', 'opp']).groupby(['season', 'team', 'pos']).early.mean().rename('sos').reset_index()
    rr = d[(d.week == 9) & d.ros_rank.notna() & (d.ros_rank <= d.pos.map({'QB': 24, 'RB': 40, 'WR': 60, 'TE': 20}))][['season', 'gsis_id', 'pos', 'team', 'ros_rank']]
    fin = d[d.week.between(15, 17)].groupby(['season', 'gsis_id']).pts.sum().rename('y').reset_index()
    z = rr.merge(sch, on=['season', 'team', 'pos']).merge(fin, how='left', on=['season', 'gsis_id']); z['y'] = z.y.fillna(0) / 3
    pr = []
    for (s, pos), g in z.groupby(['season', 'pos']):
        g = g.sort_values('ros_rank'); A = g[['ros_rank', 'sos', 'y']].to_numpy()
        for i in range(len(A)):
            for j in range(i + 1, len(A)):
                if A[j, 0] - A[i, 0] > {'QB': 3, 'RB': 4, 'WR': 5, 'TE': 3}[pos]:
                    break
                k, o = (i, j) if A[i, 1] >= A[j, 1] else (j, i)
                pr.append((s, pos, A[k, 2] - A[o, 2], A[k, 1] - A[o, 1]))
    pr = pd.DataFrame(pr, columns=['season', 'pos', 'gain', 'gap'])
    out['decision_2020_2026'] = {'what': 'points a game in weeks 15 to 17 won by taking the player with the easier play-off schedule, equal expert rank in week 9', 'all': per_season(pr.groupby('season').gain.mean()),
        'biggestThirdOfScheduleGaps': per_season(pr[pr.gap >= pr.gap.quantile(.67)].groupby('season').gain.mean()), 'byPos': {k: per_season(g.groupby('season').gain.mean()) for k, g in pr.groupby('pos')}, 'pairs': int(len(pr))}
    # defences: opponents' scoring up to week 10 as a guide for weeks 15 to 17, against the line of the week itself
    x = u.copy(); off = x[x.week <= 10].groupby(['season', 'team']).pf.mean().rename('opf').reset_index().rename(columns={'team': 'opp'})
    y = x[x.week.between(15, 17)].merge(off, on=['season', 'opp'])
    w3 = y.groupby(['season', 'team']).agg(o=('opf', 'mean'), dst=('dst', 'mean'), n=('dst', 'size')).reset_index(); w3 = w3[w3.n == 3]
    best = w3.sort_values('o').groupby('season').head(8).groupby('season').dst.mean() - w3.groupby('season').dst.mean()
    out['defence'] = {'eightEasiestSchedulesSeenInWeek10AgainstAverage': per_season(best), 'lineOfTheWeekCorrelation': per_season(y.groupby('season').apply(lambda g: -g.oimp.corr(g.dst))), 'scoringToWeek10Correlation': per_season(y.groupby('season').apply(lambda g: -g.opf.corr(g.dst)))}
    return out


if __name__ == '__main__':
    u, d = units(), c.load()
    R = {'defence': stream_unit(u, 'dst', 'oimp', -1, consensus('dst')), 'kicker': stream_unit(u, 'k', 'imp', 1, consensus('k')), 'QB': stream_player(d, 'QB'), 'TE': stream_player(d, 'TE')}
    meta = {'label': 'REAL', 'source': 'nflverse box scores, schedules and closing lines; FantasyPros consensus via DynastyProcess', 'intervals': '95% t interval over seasons', 'scoring': 'Sleeper defaults for K and DEF, half-PPR'}
    c.save('streaming', R, {**meta, 'units': 'points per week', 'defenceSpreadPerWeek': float(u.dst.std()), 'kickerSpreadPerWeek': float(u.k.std())})
    S = schedule(u, d); c.save('playoff_schedule', S, {**meta, 'units': 'points per game allowed to the whole position, above what those players score elsewhere'})
    sh = lambda r: f"{r['mean']:.2f} [{r['lo']:.2f}, {r['hi']:.2f}] {r['positive_seasons']}/{r['seasons']}"
    for k in ('defence', 'kicker'):
        for v, q in R[k].items():
            print(k, v, q['weeks']); [print('   ', a, sh(b)) for a, b in q['pointsPerWeek'].items()]; [print('     vs top3', a, sh(b)) for a, b in q['againstKeepingATopThreeUnit'].items()]; [print('     vs 4-8', a, sh(b)) for a, b in q['againstKeeping4to8'].items()]
    for k in ('QB', 'TE'):
        print(k, R[k]['weeks']); [print('   ', a, sh(b)) for a, b in R[k]['pointsPerWeek'].items()]; [print('     stream-', a, sh(b)) for a, b in R[k]['streamMinusKeep'].items()]; [print('     switch-', a, sh(b)) for a, b in R[k]['switchMinusKeep'].items()]
    for k, v in S.items():
        print(k); [print('    ', a, sh(b) if isinstance(b, dict) and 'mean' in b else b if not isinstance(b, dict) else {x: sh(y) for x, y in b.items()}) for a, b in v.items()]
