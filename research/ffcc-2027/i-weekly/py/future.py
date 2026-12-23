"""REAL, 2020 to 2026: what a bench spot turns into. Three uses: (1) spread of a player's future level for the bid adviser,
(2) cost of a drop and value of a stash by type, (3) how real winning bids of 2020 relate to that value.
Value = points above the line L that he scores in later weeks in which experts rank him above L (so he would have been started). No hindsight on points."""
import numpy as np
import pandas as pd
import common as c
import realleagues as rl

DEPTH = {'shallow': {'QB': 18, 'RB': 36, 'WR': 48, 'TE': 15}, 'deep': {'QB': 30, 'RB': 54, 'WR': 72, 'TE': 24}}    # weekly rank of the free replacement
LIM = {'QB': 40, 'RB': 90, 'WR': 110, 'TE': 45}


def panel():
    d = c.load(); d = d[d.week <= 17].copy()
    # points per game he plays, implied by his rest-of-season rank: curve from other, earlier seasons
    fut = d[d.played].sort_values('week', ascending=False)
    fut['rest'] = fut.groupby(['season', 'gsis_id']).pts.transform(lambda s: s.expanding().mean())
    d = d.merge(fut[['season', 'week', 'gsis_id', 'rest']], how='left', on=['season', 'week', 'gsis_id'])
    d['ros'] = np.nan
    for s in c.SEASONS:
        for p in c.POS:
            tr = d[d.season.isin(c.train_seasons(s)) & (d.pos == p) & d.ros_rank.notna() & (d.ros_rank <= LIM[p]) & d.rest.notna() & (d.week <= 12)]
            te = (d.season == s) & (d.pos == p) & d.ros_rank.notna()
            d.loc[te, 'ros'] = c.rank_curve(tr.ros_rank, tr.rest)(d.loc[te, 'ros_rank'])
    for k, v in DEPTH.items():
        line = {}
        for (s, p), g in d[d['rank'].notna()].groupby(['season', 'pos']):
            line[(s, p)] = float(np.interp(v[p], *g.groupby('rank').proj.mean().sort_index().reset_index().to_numpy().T))
        L = pd.Series(list(zip(d.season, d.pos)), index=d.index).map(line)
        d[f'line_{k}'] = L
        d[f'gain_{k}'] = np.where(d['rank'].notna() & (d.proj > L), d.pts - L, 0.0)
        d[f'use_{k}'] = (d['rank'].notna() & (d.proj > L)).astype(int)
    d = d.sort_values(['season', 'gsis_id', 'week'])
    g = d.groupby(['season', 'gsis_id'])
    for k in DEPTH:                                   # sums over strictly later weeks, up to week 17
        for x in ('gain', 'use'):
            d[f'fut_{x}_{k}'] = g[f'{x}_{k}'].transform(lambda s: s[::-1].cumsum()[::-1] - s)
    d['proj0'] = d.proj.where(d['rank'].notna())
    d['fut_level'] = g.proj0.transform(lambda s: s[::-1].expanding().mean()[::-1].shift(-1))
    d['fut_play'] = g.played.transform(lambda s: s.astype(float)[::-1].expanding().mean()[::-1].shift(-1))
    return d


def levels(d):
    q = d[d.week.between(1, 11) & d.ros_rank.notna() & (d.ros_rank <= d.pos.map(LIM))]
    out = {}
    for p, g in q.groupby('pos'):
        r = g[g.fut_level.notna()]
        x, b = r.fut_level - r.ros, pd.qcut(r.ros.rank(method='first'), 8, labels=False)
        sl, ic = np.polyfit(r.groupby(b).ros.mean(), x.groupby(b).std(), 1)
        out[p] = {'levelSd': {'intercept': ic, 'slope': sl}, 'bias': float(x.mean()), 'missShareStartable': float(1 - g[g.ros_rank <= c.STARTABLE[p]].fut_play.mean()), 'neverRankedAgain': float(g.fut_level.isna().mean()),
                  'levelQuantilesOfBenchPlayers': {str(k): float(v) for k, v in (x[r.ros_rank > c.STARTABLE[p]]).quantile([.1, .25, .5, .75, .9]).items()}, 'rosPointsByRank': {str(int(k)): float(v) for k, v in g[g.season == 2026].groupby('ros_rank').ros.mean().iloc[[0, 5, 11, 17, 23, 35] if len(g) > 40 else [0]].items()}, 'n': int(len(r))}
    return out


def stash(d):
    d = d[d.ros_rank.notna()].copy()
    d['team_rb'] = d[d.pos == 'RB'].groupby(['season', 'week', 'team']).ros_rank.rank(method='first')
    lead = d[(d.pos == 'RB') & (d.team_rb == 1)].set_index(['season', 'week', 'team']).ros_rank
    d['lead'] = [lead.get(k, 999) for k in zip(d.season, d.week, d.team)]
    hurt = d['rank'].isna() & (d.status.isin(['O', 'D']) | d.rstatus.isin(['RES', 'PUP', 'NWT', 'SUS'])) & ~d.played
    r, P = d.ros_rank, d.pos
    hc = (P == 'RB') & (d.team_rb == 2) & (d.lead <= 24) & r.between(37, 80) & ~hurt
    CAT = {'injured, was a starter (expert rank still top 36 RB, 48 WR, 12 TE, 18 QB)': hurt & (r <= P.map({'QB': 18, 'RB': 36, 'WR': 48, 'TE': 12})),
           'injured, ranked just below that': hurt & (r > P.map({'QB': 18, 'RB': 36, 'WR': 48, 'TE': 12})) & (r <= P.map({'QB': 30, 'RB': 60, 'WR': 80, 'TE': 24})),
           'RB 25 to 36, healthy': (P == 'RB') & r.between(25, 36) & ~hurt, 'RB 37 to 60, backup of a top-24 back (handcuff)': hc & (r <= 60), 'RB 37 to 60, not a handcuff': (P == 'RB') & r.between(37, 60) & ~hc & ~hurt,
           'RB 61 to 80, handcuff': hc & (r > 60), 'RB 61 to 80, not a handcuff': (P == 'RB') & r.between(61, 80) & ~hc & ~hurt,
           'WR 37 to 48, healthy': (P == 'WR') & r.between(37, 48) & ~hurt, 'WR 49 to 60': (P == 'WR') & r.between(49, 60) & ~hurt, 'WR 61 to 80': (P == 'WR') & r.between(61, 80) & ~hurt, 'rookie WR 49 to 80': (P == 'WR') & r.between(49, 80) & (d.exp == 0) & ~hurt,
           'QB 13 to 18': (P == 'QB') & r.between(13, 18) & ~hurt, 'QB 19 to 30': (P == 'QB') & r.between(19, 30) & ~hurt, 'TE 9 to 14': (P == 'TE') & r.between(9, 14) & ~hurt, 'TE 15 to 24': (P == 'TE') & r.between(15, 24) & ~hurt}
    out = {}
    for nm, m in CAT.items():
        o = {}
        for wn, (a, b) in {'weeks 2 to 5': (2, 5), 'weeks 8 to 10': (8, 10)}.items():
            q = d[m & d.week.between(a, b)]
            if len(q) < 25:
                continue
            o[wn] = {'n': int(len(q)), 'players': int(q.gsis_id.nunique()), **{k: {'points': c.season_t(q.groupby('season')[f'fut_gain_{k}'].mean()), 'threeOrMoreStarts': c.season_t(q.groupby('season')[f'fut_use_{k}'].apply(lambda s: (s >= 3).mean()))} for k in DEPTH}}
        out[nm] = o
    # handcuffs: what happens when the starter sits
    x = d[hc & d['rank'].notna()]
    return out


def lead_out(d):
    """RB2 of a top-24 back: weekly chance that the starter misses, and the backup's points then and otherwise."""
    q = d[(d.pos == 'RB') & d.ros_rank.notna()].copy()
    q['k'] = q.groupby(['season', 'week', 'team']).ros_rank.rank(method='first')
    a = q[(q.k == 1) & (q.ros_rank <= 24)][['season', 'week', 'team', 'gsis_id', 'played']]; b = q[q.k == 2][['season', 'week', 'team', 'gsis_id', 'pts', 'played', 'ros_rank']]
    # roles fixed three weeks earlier, so an injury does not choose its own backup
    a2, b2 = a.assign(week=a.week + 3), b.assign(week=b.week + 3)
    m = a2[['season', 'week', 'team', 'gsis_id']].merge(b2[['season', 'week', 'team', 'gsis_id', 'ros_rank']], on=['season', 'week', 'team'], suffixes=('', '_b'))
    pl = d.set_index(['season', 'week', 'gsis_id'])[['pts', 'played', 'proj']]
    tw = set(zip(d.season, d.week, d.team))
    m = m[[(s, w, t) in tw for s, w, t in zip(m.season, m.week, m.team)]]
    j = m.join(pl, on=['season', 'week', 'gsis_id']).join(pl.add_suffix('_b'), on=['season', 'week', 'gsis_id_b'])
    j[['pts_b']] = j[['pts_b']].fillna(0); j['out'] = ~j.played.fillna(False).astype(bool)
    f = lambda g: c.season_t(g.groupby('season').pts_b.mean())
    return {'chanceStarterMissesAGivenWeek': c.season_t(j.groupby('season').out.mean()), 'backupPointsWhenStarterOut': f(j[j.out]), 'backupPointsOtherwise': f(j[~j.out]), 'backupStartWorthyWhenOut': c.season_t(j[j.out].assign(u=lambda z: z.proj_b.fillna(0) > 8.9).groupby('season').u.mean()), 'n': int(len(j)), 'out': int(j.out.sum()), 'rolesFixed': 'three weeks before the game'}


def bids_2020(d):
    b = rl.bids(); b['amount'] = pd.to_numeric(b.amount)
    b = b[(b.year == 2020) & ~b.best_ball & (b['size'] == 12) & (b.amount <= 100) & b.pos.isin(c.POS)].copy()
    g = c.f.games(); cal = g[(g.season == 2020) & (g.game_type == 'REG')].groupby('week').gameday.max()
    day = b.ts.dt.tz_convert('America/New_York').dt.tz_localize(None)
    b['week'] = np.searchsorted((cal + pd.Timedelta(hours=20)).to_numpy(), day.to_numpy()) + 1
    b = b[day.ge('2020-09-13') & (b.week <= 13)]
    b = b.merge(d[d.season == 2020][['week', 'gsis_id', 'ros_rank', 'ros', 'line_deep', 'line_shallow', 'fut_gain_deep', 'fut_gain_shallow']], how='left', on=['week', 'gsis_id'])
    b['left'] = 17 - b.week; b['deep'] = b.roster_size >= 24; b['who'] = pd.factorize(b.gsis_id)[0]
    return b


def prices(d):
    b = bids_2020(d)
    out = {'n': int(len(b)), 'shareWithoutExpertRank': float(b.ros_rank.isna().mean())}
    q = b[b.ros_rank.notna() & b.deep].copy()
    bins = {'QB': [0, 18, 24, 30, 40, 99], 'RB': [0, 24, 36, 48, 60, 80, 200], 'WR': [0, 36, 48, 60, 80, 200], 'TE': [0, 12, 18, 24, 32, 99]}
    out['byRank'] = {p: {f'{lo + 1} to {hi}': {'n': int(len(z)), 'players': int(z.gsis_id.nunique()), **{str(k): float(v) for k, v in z.amount.quantile([.25, .5, .75, .9]).items()}} for lo, hi in zip(e, e[1:]) if len(z := q[(q.pos == p) & (q.ros_rank > lo) & (q.ros_rank <= hi)]) >= 30} for p, e in bins.items()}
    q['x'] = np.log1p((q.ros - 4).clip(lower=0) * q.left); y = np.log1p(q.amount)
    X = np.c_[np.ones(len(q)), q.ros, q.left, *[(q.pos == p).astype(float) for p in ('QB', 'TE', 'WR')]]
    beta, *_ = np.linalg.lstsq(X, y, rcond=None); fit = X @ beta
    out['fit'] = {'what': 'log(1 + winning bid in percent) on rest-of-season points a game, weeks left, position (dynasty leagues with 24 or more roster spots)', 'coef': dict(zip(['const', 'ros', 'weeksLeft', 'QB', 'TE', 'WR'], map(float, beta))), 'r2': float(1 - ((y - fit) ** 2).sum() / ((y - y.mean()) ** 2).sum()), 'residualSd': float((y - fit).std()), 'n': int(len(q))}
    sh = b[~b.deep]
    out['shallow'] = {'n': int(len(sh)), 'leagues': int(sh.league_id.nunique()), 'quantiles': {str(k): float(v) for k, v in sh.amount.quantile([.25, .5, .75, .9]).items()}, 'bids': 'leagues with fewer than 24 roster spots'}
    return out


if __name__ == '__main__':
    d = panel(); d.to_parquet(f'{c.WORK}/future.parquet')
    lv, st, lo, pr = levels(d), stash(d), lead_out(d), prices(d)
    meta = {'label': 'REAL', 'seasons': '2020 to 2026 week 15', 'intervals': '95% t interval over seasons', 'value': __doc__.split('Value = ')[1].strip(), 'line': 'weekly expert rank of the free replacement: ' + str(DEPTH)}
    c.save('future_levels', lv, meta); c.save('stash', {'byType': st, 'handcuff': lo}, meta); c.save('bid_prices', pr, {'label': 'REAL', 'source': 'winning bids 2020, public dynasty leagues (DynastyProcess MFL archive, CC0); losing bids do not exist in the data'})
    sh = lambda r, k=1: f"{r['mean']:.{k}f} [{r['lo']:.{k}f}, {r['hi']:.{k}f}]"
    for p, v in lv.items(): print(p, {k: (round(x, 2) if isinstance(x, float) else x) for k, x in v.items() if k != 'levelQuantilesOfBenchPlayers'}, {k: round(x, 1) for k, x in v['levelQuantilesOfBenchPlayers'].items()})
    for k, o in st.items():
        for w, v in o.items(): print(f"{k[:58]:58s} {w:13s} n={v['n']:4d} shallow {sh(v['shallow']['points'])} 3+ {sh(v['shallow']['threeOrMoreStarts'], 2)} | deep {sh(v['deep']['points'])} 3+ {sh(v['deep']['threeOrMoreStarts'], 2)}")
    print({k: (sh(v, 2) if isinstance(v, dict) else v) for k, v in lo.items()})
    print(pr['fit']); print(pr['shallow'], pr['n'], pr['shareWithoutExpertRank'])
    for p, o in pr['byRank'].items(): print(p, {k: (v['n'], v['players'], v['0.5'], v['0.75'], v['0.9']) for k, v in o.items()})
