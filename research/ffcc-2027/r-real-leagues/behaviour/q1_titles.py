"""What a steady gain of d points a week does to wins, playoff and title chances. SYNTHETIC season, REAL spreads (team level and weekly noise measured in
2019 and 2020). 12 teams, 14 games, random schedule, six teams qualify by wins then points, two byes, three knock-out rounds."""
from core import *


@njit(cache=True)
def sim(z, noise, mu, delta):
    """z: [season, 12] opponents' strength; noise: [season, 17, 12]. Team 0 has strength mu + delta. Same random numbers for every delta."""
    n = z.shape[0]; res = np.zeros((n, 3)); idx = np.arange(12)
    for s in range(n):
        m = z[s].copy(); m[0] = mu + delta; w = np.zeros(12); p = np.zeros(12)
        for g in range(14):                                   # circle method: every opponent once in 11 games, then again
            q = g % 11; pr = np.empty(12, np.int64); pr[0] = 11
            for i in range(11): pr[i + 1] = (i + q) % 11
            for i in range(6):
                a, b = pr[i], pr[11 - i]; x, y = m[a] + noise[s, g, a], m[b] + noise[s, g, b]; p[a] += x; p[b] += y
                if x > y: w[a] += 1
                else: w[b] += 1
        o = np.argsort(-(w * 1e5 + p)); res[s, 0] = w[0]; seed = 99
        for i in range(12):
            if o[i] == 0: seed = i
        if seed < 6:
            res[s, 1] = 1; sc = lambda t, r_: m[t] + noise[s, 14 + r_, t]
            a = o[2] if sc(o[2], 0) > sc(o[5], 0) else o[5]; b = o[3] if sc(o[3], 0) > sc(o[4], 0) else o[4]
            c = o[0] if sc(o[0], 1) > sc(b, 1) else b; d = o[1] if sc(o[1], 1) > sc(a, 1) else a
            res[s, 2] = 1.0 if (c if sc(c, 2) > sc(d, 2) else d) == 0 else 0.0
    return res


def main(n=150000):
    L = json.loads((RES / 'lineups.json').read_text()); lv = np.mean([L[f'team_scores_{y}']['true_sd_of_team_level'] for y in (2019, 2020)]); wk = np.mean([L[f'team_scores_{y}']['weekly_sd_around_team_level'] for y in (2019, 2020)])
    rng = np.random.default_rng(8); z = rng.normal(0, lv, (n, 12)).astype(float); e = rng.normal(0, wk, (n, 17, 12)); real = {k: L['2020'][k]['points_per_week'] for k in ('fri', 'sun', 'holed', 'H')}; S_ = L['sunday_ranks_instead_of_thursday']; sun = S_['points_per_week']; sin = S_['with_inactives_removed_too']['points_per_week']
    gains = {'consensus, Thursday ranks and injury report': real['fri'], 'consensus, Sunday-morning ranks': real['fri'] + sun, 'consensus, Thursday ranks plus inactives': real['sun'], 'consensus, Sunday ranks plus inactives (upper end)': real['fri'] + sin, 'never start a player who sits out': real['holed'],
             'plus 1 point': 1., 'plus 2 points': 2., 'plus 3 points': 3., 'plus 5 points': 5., 'plus 10 points': 10., 'perfect hindsight': real['H']}
    o = {'_meta': {'evidence': 'SYNTHETIC season built from REAL spreads; the point gains are REAL measurements', 'seasons_simulated': n, 'team_level_sd': lv, 'weekly_sd': wk, 'format': '12 teams, 14 games, 6 in the playoffs, 2 byes', 'monte_carlo_error_title': 'about 0.03 percentage points on differences (matched random numbers)', 'team': 'average = league-average strength, strong = one standard deviation better'}}
    for nm, mu in (('average team', 0.), ('strong team', lv), ('weak team', -lv)):
        b = sim(z, e, mu, 0.); o[nm] = {'base': dict(zip(('wins', 'playoffs', 'title'), b.mean(0)))}
        for k, d in gains.items(): x = sim(z, e, mu, d); o[nm][k] = {'points': d, **{a: v for a, v in zip(('wins', 'playoffs', 'title'), (x - b).mean(0))}, 'title_se': float((x - b)[:, 2].std() / np.sqrt(n))}
    # the ceiling for line-up advice, typical and good manager. The step to Sunday-morning ranks was measured on 2021 to 2025 and is ASSUMED equal for all managers
    w1, ex, G = o['average team']['plus 1 point']['wins'], real['fri'] + sin - real['sun'], L['by_team_strength_other_half']; who = {'typical manager': (L['2020']['fri']['wins_per_14_games'], L['2020']['sun']['wins_per_14_games']), 'good manager (strongest quarter)': (G['strongest quarter']['fri_wins'], G['strongest quarter']['sun_wins']), 'weak team (weakest quarter)': (G['weakest quarter']['fri_wins'], G['weakest quarter']['sun_wins']), 'most careless tenth': (L['by_known_holes_other_half']['most careless tenth']['fri_wins'], L['by_known_holes_other_half']['most careless tenth']['sun_wins'])}
    o['ceiling_wins_per_14_games'] = {'points_added_by_sunday_ranks': ex, **{k: {'Thursday ranks and injury report': a, 'plus official inactives': b, 'plus Sunday-morning ranks (upper end)': b + ex * w1} for k, (a, b) in who.items()}}
    save('titles', o); print('ceiling', {k: v if isinstance(v, float) else [round(q, 3) for q in v.values()] for k, v in o['ceiling_wins_per_14_games'].items()})
    for nm in ('average team', 'strong team', 'weak team'): print(nm, {k: [round(float(v[c]), 4) for c in ('wins', 'playoffs', 'title')] for k, v in o[nm].items()})


if __name__ == '__main__': main()
