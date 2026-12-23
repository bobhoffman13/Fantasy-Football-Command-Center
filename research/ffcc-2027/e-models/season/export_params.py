"""Everything this directory recommends for the app, in one file. Aggregates only, no player rows.

Usage: python3 -W ignore export_params.py     -> results/season_params.json   (after all s*.py, about 15 seconds)
The survival regression is refitted on all seasons 1999 to 2025 (its accuracy was measured walk forward in s6_survival.py). `examples` are SYNTHETIC
players with the answer the formula must give: use them as unit tests for the JavaScript version.
"""
import numpy as np, pandas as pd
from common import *
from s3_breakouts import logit_fit
from s6_survival import MORE, N, add, seasons


def final_logit(a, y, grid=(30.0, 10.0, 3.0, 1.0)):
    """Same penalty choice as s6_survival.logit(), coefficients turned back into the units of the inputs."""
    mu, sd = a[MORE].mean(), a[MORE].std().replace(0, 1)
    Z = lambda d: ((d[MORE] - mu) / sd).to_numpy(float)
    last = sorted(a.season.unique())[-4:]
    i, o = a[~a.season.isin(last)], a[a.season.isin(last)]
    def loss(l):
        q = logit_fit(Z(i), i[y].to_numpy(), l)
        e = q[0] + Z(o) @ q[1:]
        return float(np.sum(np.logaddexp(0, e) - o[y].to_numpy() * e))
    q = logit_fit(Z(a), a[y].to_numpy(), min(grid, key=loss))
    b = q[1:] / sd.to_numpy()
    return float(q[0] - b @ mu.to_numpy()), b


def inputs(pos, age, rank, prev_useful, games, pick, season_number, ppg_z):
    a, b = AGE_CUTS[pos]
    mid, lev = age - (a + b) / 2, np.log(rank / N[pos])
    return dict(zip(MORE, [mid, max(a - age, 0), max(age - b, 0), lev, lev * mid / 5, float(prev_useful), games / 17, np.log(pick), np.log(pick) * (season_number <= 3), float(season_number <= 1), ppg_z]))


def main():
    R = lambda n: json.load(open(os.path.join(RES, n)))
    u = add(seasons())
    surv, fits = {}, {}
    for p in SKILL:
        for h in (1, 2, 3):
            a = u[(u.pos == p) & u[f'y{h}'].notna()]
            fits[p, h] = final_logit(a, f'y{h}')
            surv.setdefault(p, {})[f'{h}y'] = {'intercept': fits[p, h][0], **{k: float(v) for k, v in zip(MORE, fits[p, h][1])}, 'n': len(a)}
    prob = lambda p, h, x: 1 / (1 + np.exp(-(round(fits[p, h][0], 4) + sum(round(float(c), 4) * x[k] for k, c in zip(MORE, fits[p, h][1])))))
    ex = []
    for args in (('RB', 27, 5, True, 16, 40, 5, 1.2), ('RB', 27, 40, True, 14, 40, 5, -.8), ('WR', 22, 20, False, 17, 12, 1, .3), ('QB', 35, 6, True, 17, 1, 13, .9), ('TE', 24, 10, True, 15, 60, 3, .2)):
        x = inputs(*args)
        ex.append({**dict(zip(('pos', 'age', 'rank', 'useful_the_year_before', 'games', 'draft_pick', 'nfl_season', 'ppg_z'), args)), **{f'{h}y': float(prob(args[0], h, x)) for h in (1, 2, 3)}})
        print(ex[-1])
    t, c, b, s, br = R('s1_age_table.json'), R('s1_calendar.json'), R('s4_blend.json')['ship'], R('s8_selection.json'), R('s3_breakouts.json')
    out = {'_meta': {'evidence': 'REAL unless marked', 'source': 'nflverse, ffverse ffopportunity, FantasyPros consensus pages archived by DynastyProcess', 'report': 'e-models/season/REPORT.md', 'refresh': 'once a year, in February'},
           'value_change': {'reading': 'relative_12m = value won over players at the same price after 12 months, share of the price; kept_12m = value left per 1.00 paid', 'age_groups': {p: {'young_below': a, 'old_from': o} for p, (a, o) in AGE_CUTS.items()},
                            **{k: {g: {'relative_12m': v['relative_12m']['est'], 'ci95': v['relative_12m']['ci95'], 'kept_12m': v['kept_after_12_months']} for g, v in t[n].items()} for k, n in (('superflex', 'dsf'), ('one_qb', 'oneqb'))},
                            'share_of_the_loss_of_older_players_from_september_to_february': {k: c[n]['old']['season_half']['est'] / (c[n]['old']['season_half']['est'] + c[n]['old']['offseason_half']['est']) for k, n in (('superflex', 'dsf'), ('one_qb', 'oneqb'))}},
           'still_useful': {'reading': 'probability = 1 / (1 + exp(-(intercept + sum of coefficient x input))), asked after a season in which he was useful', 'useful': N, 'coefficients': surv,
                            'inputs': {'mid': 'age minus the middle of the prime years', 'young': 'years below the young limit', 'old': 'years above the old limit', 'lev': 'log(better of his two position ranks, points and points per game with 6+ games, / list length)', 'levmid': 'lev x mid / 5',
                                       'u_prev': '1 if he was useful the season before too', 'gps': 'games / 17', 'lpick': 'log(draft pick), undrafted 262', 'lpick_y': 'lpick in his first three seasons, else 0', 'new': '1 if it was his first season', 'ppgr': 'points per game, z-score among useful players of his position that season'},
                            'age': 'completed years on 1 September of the season just played', 'examples': {'evidence': 'SYNTHETIC inputs', 'rows': ex}},
           'season_so_far': {'reading': 'forecast = c + g/(g+k) x ((1-s) x expected points per game + s x points per game - c), c = usual points of his preseason rank, g = games played', **{p: {'k': v['k'], 's': v['s']} for p, v in b.items()}},
           'multiplier_for_own_opinion': {'redraft_linear': s['redraft']['own']['multiplier']['pooled'], 'redraft_trees': s['redraft']['own_tree']['multiplier']['pooled'], 'dynasty_12m_linear': {k: s['dynasty'][f'{n} 12m linear: everything']['multiplier']['pooled'] for k, n in (('superflex', 'dsf'), ('one_qb', 'oneqb'))}},
           'base_rates': {k: {n: {'n': v['n'], 'rate': v['rate']} for n, v in br[k]['base_rates_2019_2025']['position_and_distance'].items()} for k in ('breakout', 'collapse')}}
    save('season_params.json', out)


if __name__ == '__main__':
    main()
