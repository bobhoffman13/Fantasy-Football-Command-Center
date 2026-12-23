"""S7: rookies. Are they overpriced after the draft, do they pay off in redraft, and do they get better during the season? (REAL)

Usage: python3 -W ignore s7_rookies.py     -> results/s7_rookies.json   (after s1_panel.py, s4_blend.py and s5_preseason.py, about 15 seconds)

Dynasty: bought between May and August of the rookie year, against other players at the same price. One number per draft class.
Redraft: points against what the consensus rank normally gives (curve from earlier seasons), 2020 to 2025. One number per season.
Within the season: change of points per game from weeks 1 to 6 to weeks 10 on, against non-rookies with the same position and similar early points.
"""
import numpy as np, pandas as pd
from common import *
from s1_rules import load, excess, age_position_part, by_year, points_between


def doubts(d, kind):
    """Is the summer gain real or only a page that is slow to rank new players? Three checks.
    1 the gain by decision month: a slow page would show it in May and lose it by August   2 month by month: before or after the season starts
    3 the same swap inside one position and age group: a young non-rookie for a rookie at the same price (within 15%)"""
    e12, e1 = excess(d, 12), excess(d, 1)
    rook = (d.rookie == d.month.dt.year).to_numpy()
    y = lambda e, m: season_t(((d[m & np.isfinite(e)].assign(e=e[m & np.isfinite(e)]).groupby('ly')[['e', 'p_0']].sum()).pipe(lambda t: t.e / t.p_0)).to_numpy())
    o = {'gain_after_12_months_by_month_of_purchase': {c: y(e12, rook & (d.cal == c).to_numpy()) for c in range(5, 13)}}
    o['gain_of_that_month_alone'] = {c: y(e1, (rook if c >= 5 else (d.rookie == d.month.dt.year - 1).to_numpy()) & (d.cal == c).to_numpy()) for c in (5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3, 4)}
    m = rook & d.cal.between(5, 8).to_numpy() & np.isfinite(e12)
    r = (e12 / d.p_0)[m]
    one = pd.Series(r).groupby([d.ly[m], d.key[m]]).mean()                               # one number per rookie, not per month
    o['spread'] = {'rookies': len(one), 'share_ahead_of_same_price': float((one > 0).mean()), 'median': float(one.median()), 'mean': float(one.mean()), 'share_doubled': float((one > 1).mean()), 'share_lost_half': float((one < -.5).mean())}
    rows = []
    for t, a in d[d.cal.between(5, 8) & d.p_12.notna() & (d.p_0 >= 500)].groupby('month'):
        w, g = (a.rookie == t.year).to_numpy(), ((a.side == 'young') & (a.rookie < t.year)).to_numpy()
        p0, p1 = a.p_0.to_numpy(), a.p_12.to_numpy()
        M = (np.abs(p0[None] / p0[:, None] - 1) <= .15) & w[:, None] & g[None] & (a.pos.to_numpy()[:, None] == a.pos.to_numpy()[None])
        for i in np.where(M.any(1))[0]:
            rows.append((t.year, (p1[i] - p1[M[i]].mean()) / p0[i]))
    v = pd.DataFrame(rows, columns=['y', 'g'])
    o['rookie_instead_of_young_veteran_same_position'] = {'n': len(v), **season_t(v.groupby('y').g.mean().to_numpy())}
    f3 = lambda z: f'{z["est"]:+.2f} ({z["positive"]}/{z["seasons"]})'
    print(kind, 'bought in', {c: f3(z) for c, z in o['gain_after_12_months_by_month_of_purchase'].items()})
    print(kind, 'month alone', {c: f3(z) for c, z in o['gain_of_that_month_alone'].items()})
    print(kind, 'spread', {k: round(x, 2) for k, x in o['spread'].items()}, 'instead of young veteran', f3(o['rookie_instead_of_young_veteran_same_position']), np.round(o['rookie_instead_of_young_veteran_same_position']['ci95'], 2), len(v))
    return o


def in_season_price():
    """Do the rest-of-season rankings already know that rookies improve? Rest-of-season points per game minus what each forecast said (weeks 3 to 8)."""
    q = pd.read_parquet(f'{TMP}/s4_oos.parquet')
    q = q[q.n.between(3, 8)]
    q['r'] = q.gsis_id.map(bio().rookie) == q.season
    o = {}
    for c in ('blend', 'rest-of-season consensus'):
        z = q[q[c].notna()].assign(e=lambda x: (x.ros - x[c]) * x.ngames)
        a = z[z.r].groupby('season')[['e', 'ngames']].sum()
        b = z[~z.r].groupby('season')[['e', 'ngames']].sum()
        o[c] = {'n': int(z.r.sum()), **season_t((a.e / a.ngames - b.e / b.ngames).to_numpy())}
        print('   weeks 3 to 8, rookies against forecast', c, round(o[c]['est'], 2), np.round(o[c]['ci95'], 2), f'{o[c]["positive"]}/{o[c]["seasons"]}')
    return o


def main():
    out = {'_meta': {'evidence': 'REAL', 'interval': 't interval, one number per draft class or season'}, 'dynasty': {}, 'redraft': {}, 'within_season': {}}
    f3 = lambda z: f'{z["est"]:+.2f} [{z["ci95"][0]:+.2f},{z["ci95"][1]:+.2f}] {z["positive"]}/{z["seasons"]}'
    for kind in ('dsf', 'oneqb'):
        d = load(kind)
        summer = d.cal.between(5, 8).to_numpy()
        d['par_12'] = points_between(d, 12)
        rook, second = (d.exp == 0).to_numpy() & summer, (d.exp == 1).to_numpy() & summer
        o = {}
        for h in (3, 6, 12):
            e = excess(d, h)
            a = age_position_part(d, e)
            for n, m in (('rookies', rook), ('second-year players', second), ('rookies, first round picks', rook & (d.pick <= 32).to_numpy()), ('rookies, picked later', rook & (d.pick > 32).to_numpy()),
                         ('rookie receivers', rook & (d.pos == 'WR').to_numpy()), ('rookie running backs', rook & (d.pos == 'RB').to_numpy()), ('rookie quarterbacks', rook & (d.pos == 'QB').to_numpy())):
                g = m * 1.0
                z = season_t(by_year(d, e, g, 1.0).to_numpy())
                o.setdefault(n, {})[f'{h}m'] = {'relative_to_same_price': z, 'after_age_and_position': season_t(by_year(d, e - a, g, 1.0).to_numpy()), 'n_players': int(d.key[m & np.isfinite(e)].nunique())}
        ok = np.isfinite(excess(d, 12))
        for n, m in (('rookies', rook & ok), ('second-year players', second & ok), ('everybody else, same months', summer & ok & (d.exp > 1).to_numpy())):
            o.setdefault(n, {})['points_above_replacement_per_1000_value'] = float(1000 * d.par_12[m].sum() / d.p_0[m].sum())
        o['doubts'] = doubts(d, kind)
        out['dynasty'][kind] = o
        for n, v in o.items():
            if '12m' in v and n != 'doubts':
                print(f'{kind:6s} {n:28s} n {v["12m"]["n_players"]:3d} | 3m {f3(v["3m"]["relative_to_same_price"])} | 6m {f3(v["6m"]["relative_to_same_price"])} | 12m {f3(v["12m"]["relative_to_same_price"])} | after age+pos {f3(v["12m"]["after_age_and_position"])}')
        
    x = pd.read_parquet(f'{TMP}/s5_oos.parquet')
    x = x[x.season.between(2020, 2025)]
    x['r'] = x.key.map(bio().rookie) == x.season
    x['res'], x['tot'] = x.ppg - x.c, x.ppg.fillna(0) * x.gp
    x['tot_res'] = x.tot - x.groupby(['season', 'pos', (x.prank - 1) // 12]).tot.transform('mean')
    for p in ('all', 'RB', 'WR', 'QB', 'TE'):
        z = x[x.r & (x.gp >= 4) & ((x.pos == p) | (p == 'all'))]
        y = x[x.r & ((x.pos == p) | (p == 'all'))]
        if len(z) >= 10:
            out['redraft'][p] = {'n': len(y), 'points_per_game_against_rank': season_t(z.groupby('season').res.mean().to_numpy()), 'season_points_against_rank_neighbours': season_t(y.groupby('season').tot_res.mean().to_numpy())}
            print('redraft', p, len(y), 'ppg', f3(out['redraft'][p]['points_per_game_against_rank']), 'pts', f3(out['redraft'][p]['season_points_against_rank_neighbours']))
    g = game_log()
    g = g[(g.season >= 2013) & (g.season <= 2025) & (g.week <= g.season.map(last_week))]
    a = g[g.week <= 6].groupby(['season', 'gsis_id', 'position']).agg(n=('pts', 'size'), e=('pts', 'mean'), xe=('xpts', 'mean')).query('n >= 3').reset_index()
    b = g[g.week >= 10].groupby(['season', 'gsis_id']).agg(m=('pts', 'size'), l=('pts', 'mean')).query('m >= 3').reset_index()
    j = a.merge(b, on=['season', 'gsis_id'])
    j = j[j.xe >= j.position.map({'QB': 10, 'RB': 5, 'WR': 5, 'TE': 4})]
    j['r'] = j.gsis_id.map(bio().rookie) == j.season
    j['band'] = j.groupby(['season', 'position']).e.transform(lambda v: pd.qcut(v.rank(method='first'), 4, labels=False))
    j['ch'] = j.l - j.e
    base = j[~j.r].groupby(['position', 'band']).ch.mean()
    j['rel'] = j.ch - pd.MultiIndex.from_frame(j[['position', 'band']]).map(base)
    for p in ('all', 'RB', 'WR', 'TE', 'QB'):
        z = j[j.r & ((j.position == p) | (p == 'all'))]
        t = z.groupby('season').rel.mean()
        out['within_season'][p] = {'n': len(z), 'extra_points_per_game_weeks_10_on': season_t(t.to_numpy())}
        print('within season', p, len(z), f3(out['within_season'][p]['extra_points_per_game_weeks_10_on']))
    out['within_season']['does_the_price_know'] = in_season_price()
    save('s7_rookies.json', out)


if __name__ == '__main__':
    main()
