"""Writes real weeks with rosters as JSON for the Node experiments ($I_WORK/*.json, player-level, never into the repository).
deal_sf / deal_1qb: 12-team rosters dealt every week from the dated rest-of-season consensus plus noise (SYNTHETIC rosters, REAL players).
real_2020: actual rosters of public dynasty leagues, 2020, in their own scoring (REAL)."""
import json, sys
import numpy as np
import pandas as pd
import common as c
import realleagues as rl

FMT = {'deal_sf': dict(roster=dict(QB=3, RB=7, WR=9, TE=3), slots='QB RB RB WR WR WR TE FLEX FLEX SUPER_FLEX'.split(), proj='projt', pts='pts_tep', leagues=6),
       'deal_1qb': dict(roster=dict(QB=2, RB=5, WR=5, TE=2), slots='QB RB RB WR WR TE FLEX'.split(), proj='proj', pts='pts', leagues=10)}


def week_players(g, proj, pts):
    g = g.sort_values(['team', 'pos', proj], ascending=[True, True, False]).copy()
    g['depth'] = g.groupby(['team', 'pos']).cumcount() + 1
    g['hi'], g['lo'] = g[proj], g[proj]                # points at his best and at his worst expert rank: the usual "ceiling" and "floor"
    for p, q in g.groupby('pos'):
        q = q.sort_values('rank')
        g.loc[q.index, 'hi'], g.loc[q.index, 'lo'] = np.interp(q.best.fillna(q['rank']), q['rank'], q[proj]), np.interp(q.worst.fillna(q['rank']), q['rank'], q[proj])
    out = (~g.played) & (g.ina | g.rstatus.isin(['RES', 'PUP', 'SUS']) | g.status.isin(['O', 'D', 'Q']))
    rec = {'pos': g.pos.tolist(), 'team': g.team.tolist(), 'opp': g.opp.tolist(), 'depth': g.depth.tolist(), 'kick': g.kick_min.round().astype(int).tolist(),
           'proj': g[proj].round(3).tolist(), 'sd': g[f'{proj}_sd'].round(3).tolist(), 'pts': g[pts].round(2).tolist(), 'out': out.astype(int).tolist(),
           'q': g.status.eq('Q').astype(int).tolist(), 'prac': g.practice.tolist(), 'pr': g['rank'].fillna(999).astype(int).tolist(),
           'own': g.owned_s.fillna(-1).round(0).astype(int).tolist(), 'hi': g.hi.round(3).tolist(), 'lo': g.lo.round(3).tolist()}
    return rec, {k: i for i, k in enumerate(g.gsis_id)}


def deal(d, name, seed=11):
    f, rng = FMT[name], np.random.default_rng(seed)
    out = []
    for (s, w), g in d[(d.week <= 17) & ((d.season > 2020) | (d.week <= 16))].groupby(['season', 'week']):
        g = g[g['rank'].notna()]
        if len(g) < 150:
            continue
        rec, where = week_players(g, f['proj'], f['pts'])
        ros = d[(d.season == s) & (d.week == w) & d.ros_rank.notna()]
        teams = [[] for _ in range(12 * f['leagues'])]
        for L in range(f['leagues']):
            for p, n in f['roster'].items():
                r = ros[ros.pos == p].sort_values('ros_rank')
                rk = r.ros_rank.to_numpy(float)
                o = r.gsis_id.to_numpy()[np.argsort(rk + rng.normal(0, 1, len(rk)) * (2 + .15 * rk))[:12 * n]]
                # players on bye have no row this week: leave that many random holes in the rosters, never free a good player
                spots, gone = 12 * n, int(round(12 * n * (1 - g.team.nunique() / 32)))
                hole = np.zeros(spots, bool); hole[rng.choice(spots, gone, replace=False)] = True
                seat = np.full(spots, None, object); seat[~hole] = np.r_[o[:spots - gone], [None] * max(0, spots - gone - len(o))]
                for r0 in range(n):
                    order = rng.permutation(12) if r0 % 2 == 0 else order[::-1]
                    for t, x in zip(order, seat[r0 * 12:(r0 + 1) * 12]):
                        if x in where:
                            teams[L * 12 + t].append(where[x])
        out.append({'season': int(s), 'week': int(w), 'players': rec, 'teams': teams})
    json.dump({'slots': f['slots'], 'weeks': out}, open(f'{c.WORK}/{name}.json', 'w'))
    print(name, len(out), 'weeks', sum(len(x['teams']) for x in out), 'team-weeks')


def real(d):
    s = rl.starters(2020)
    s = s[~s.best_ball & (s['size'] == 12) & (s.week <= 13) & s.pos.isin(c.POS)]
    st = pd.read_parquet(f'{rl.MFL}/safeleagues/starters/year=2020/' + __import__('os').listdir(f'{rl.MFL}/safeleagues/starters/year=2020')[0], columns=['starter_status']).starter_status.value_counts().to_dict()
    print('status values', st)
    b = s[s.best].groupby(['league_id', 'franchise_id', 'week', 'pos'], observed=True).size().unstack(fill_value=0)[c.POS]
    b = b[b.sum(axis=1) == 10]
    m = b.groupby('league_id').agg(['min', 'max'])
    ok = m[(m[('RB', 'max')] <= 5) & (m[('WR', 'max')] <= 6) & (m[('TE', 'max')] <= 4) & (m[('QB', 'max')] <= 2)]
    print('min per league', {p: ok[(p, 'min')].value_counts().to_dict() for p in c.POS}, 'QB max', ok[('QB', 'max')].value_counts().to_dict(), len(ok))
    x = d[(d.season == 2020) & d['rank'].notna()].copy()
    x['pp_tep'] = x.pts_ppr + np.where(x.pos == 'TE', .5 * x.rec, 0)
    out = []
    for tep in (False, True):
        k = s[s.league_id.isin(ok.index) & (s.tep == tep)]
        spread = k[k.score.notna()].groupby(['week', 'gsis_id'], observed=True).score.agg(['min', 'max'])
        print('tep', tep, 'leagues', k.league_id.nunique(), 'share of player-weeks with one score', float((spread['max'] - spread['min'] < .06).mean()))
        for w, g in x.groupby('week'):
            q = k[k.week == w]
            if q.empty:
                continue
            sc = q.groupby('gsis_id', observed=True).score.median()
            g = g.assign(real=g.gsis_id.map(sc).astype(float)).copy()
            g['real'] = g.real.fillna(g.pp_tep if tep else g.pts_ppr)
            g['pj'], g['pj_sd'] = g.projp + np.where((g.pos == 'TE') & tep, .5 * g.projt.sub(g.proj) / .5, 0), g.projp_sd
            rec, where = week_players(g, 'pj', 'real')
            q = q.assign(i=q.gsis_id.astype(object).map(where)).dropna(subset=['i'])
            teams, sf = [], []
            for lg, z in q.groupby('league_id'):
                t = [v.i.astype(int).tolist() for _, v in z.groupby('franchise_id', observed=True)]
                if len(t) == 12:
                    teams += t; sf.append([int(ok.loc[lg, ('QB', 'max')]), int(ok.loc[lg, ('RB', 'min')]), int(ok.loc[lg, ('WR', 'min')])])
            out.append({'season': 2020, 'week': int(w), 'players': rec, 'teams': teams, 'layout': sf})
    json.dump({'weeks': out}, open(f'{c.WORK}/real_2020.json', 'w'))
    print('real', len(out), sum(len(o['teams']) for o in out), 'team-weeks')


def rosters_2020(d):
    """Whole REAL rosters per league and week as positions in the 2020 list of season.json. Leagues and teams are numbered, no names, no ids."""
    s = rl.starters(2020)
    s = s[~s.best_ball & (s['size'] == 12) & (s.week <= 13) & s.pos.isin(c.POS)]
    b = s[s.best].groupby(['league_id', 'franchise_id', 'week', 'pos'], observed=True).size().unstack(fill_value=0)[c.POS]
    m = b[b.sum(axis=1) == 10].groupby('league_id').agg(['min', 'max'])
    ok = m[(m[('RB', 'max')] <= 5) & (m[('WR', 'max')] <= 6) & (m[('TE', 'max')] <= 4) & (m[('QB', 'max')] <= 2)]
    at = {g: i for i, g in enumerate(next(x for x in json.load(open(f'{c.WORK}/season.json')) if x['season'] == 2020)['ids'])}
    s = s[s.league_id.isin(ok.index)].copy(); s['i'] = s.gsis_id.astype(object).map(at); s = s.dropna(subset=['i'])
    out = []
    for lg, z in s.groupby('league_id'):
        fr = sorted(z.franchise_id.astype(str).unique())
        if len(fr) != 12:
            continue
        g = {(str(a), int(w)): v.i.astype(int).tolist() for (a, w), v in z.groupby(['franchise_id', 'week'], observed=True)}
        out.append({'layout': [int(ok.loc[lg, ('QB', 'max')]), int(ok.loc[lg, ('RB', 'min')]), int(ok.loc[lg, ('WR', 'min')])], 'weeks': [[g.get((a, w), []) for a in fr] for w in range(1, 14)]})
    json.dump(out, open(f'{c.WORK}/rosters_2020.json', 'w')); print('leagues', len(out))


def season_tracks():
    """One track per player and season for exp/season.mjs and exp/bids.mjs: rest-of-season level, weekly projection, points, share of public leagues that hold him."""
    x = pd.read_parquet(f'{c.WORK}/future.parquet')
    for k in ('shallow', 'deep'):
        x[f'all_{k}'] = x[f'fut_gain_{k}'] + x[f'gain_{k}']        # from this week on
    out = []
    for s, g in x.groupby('season'):
        W = int(g.week.max()); keep = g[g.ros.notna() | g['rank'].notna()].gsis_id.unique(); g = g[g.gsis_id.isin(keep)]
        pv = lambda k: g.pivot_table(index='gsis_id', columns='week', values=k, aggfunc='first').reindex(columns=range(1, W + 1))
        ros, own, proj, pts, fs, fd = pv('ros').ffill(axis=1, limit=2), pv('owned_s').ffill(axis=1, limit=2), pv('proj0'), pv('pts'), pv('all_shallow').bfill(axis=1, limit=2), pv('all_deep').bfill(axis=1, limit=2)
        teams, info = g.groupby('week').team.unique(), g.groupby('gsis_id')[['pos', 'team']].last()
        L = lambda t, r=2: [[None if v != v else round(float(v), r) for v in row] for row in t.reindex(info.index).to_numpy()]
        out.append({'season': int(s), 'weeks': W, 'ids': info.index.tolist(), 'pos': info.pos.tolist(), 'bye': [next((w for w in range(1, W + 1) if t not in teams[w]), 0) for t in info.team], 'ros': L(ros), 'own': L(own, 0), 'proj': L(proj), 'pts': L(pts), 'fs': L(fs, 1), 'fd': L(fd, 1),
                    'line': {k: {p: float(g[g.pos == p][f'line_{k}'].dropna().iloc[0]) for p in c.POS} for k in ('shallow', 'deep')}})
    json.dump(out, open(f'{c.WORK}/season.json', 'w'))


def bid_replay():
    """Winning bids of 2020 per league and week, with what the experts said that week and what the player did later. Leagues are numbered, nothing else is kept."""
    import future
    b = future.bids_2020(pd.read_parquet(f'{c.WORK}/future.parquet'))
    at = {g: i for i, g in enumerate(next(s for s in json.load(open(f'{c.WORK}/season.json')) if s['season'] == 2020)['ids'])}
    out = [{'deep': bool(g.deep.iloc[0]), 'bids': [[int(w), at.get(p, -1), float(a)] for w, p, a in zip(g.week, g.gsis_id, g.amount)]} for _, g in b.groupby('league_id')]
    json.dump(out, open(f'{c.WORK}/bids.json', 'w'))


if __name__ == '__main__':
    d, what = c.load(), sys.argv[1:] or [*FMT, 'real', 'season', 'bids', 'rosters']
    for n in FMT:
        if n in what:
            deal(d, n)
    if 'real' in what:
        real(d)
    if 'season' in what:
        season_tracks()
    if 'bids' in what:
        bid_replay()
    if 'rosters' in what:
        rosters_2020(d)
