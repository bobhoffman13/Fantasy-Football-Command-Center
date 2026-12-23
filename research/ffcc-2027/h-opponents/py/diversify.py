"""What does sharing players do to the chance of at least one first place in five leagues? Pure arithmetic on the REAL conditional chances of portfolio_real.py
(how often is the other team the best of its league if this one is). Normal copula with one common correlation. -> results/diversify.json"""
from common import *
from scipy.optimize import brentq
from scipy.stats import multivariate_normal as mvn, norm


def main():
    d = json.loads((RES / 'portfolio_dynasty.json').read_text()); key = 'other_team_is_best_of_its_league_if_this_one_is_by_shared_starters_in_week_1'; out = {}
    eq = lambda r, n: np.full((n, n), r) + np.eye(n) * (1 - r); none = lambda p, r, n=5: float(mvn.cdf([norm.ppf(1 - p)] * n, cov=eq(r, n), abseps=1e-7, releps=1e-7, maxpts=2000000))
    cond = {s: np.mean([d[y][key][s]['chance'] for y in ('2019', '2020')]) for s in ('0', '1', '2', '3')}
    both = lambda r, p: 1 - 2 * (1 - p) + none(p, r, 2); rho = {s: brentq(lambda r: both(r, 1 / 12) / (1 / 12) - c, -0.24, 0.9) for s, c in cond.items()}
    for p in (1 / 12, 0.127, 0.177):
        base = 1 - none(p, rho['0']); out[f'{p:.3f}'] = o = {'expected_first_places': 5 * p}
        for s, r in rho.items():
            q = 1 - none(p, r); same = brentq(lambda x: (1 - none(x, rho['0'])) - q, 0.3 * p, p + 1e-6) if s != '0' else p
            o[s] = {'at_least_one': q, 'sd': float(np.sqrt(5 * p * (1 - p) + 20 * (both(r, p) - p * p))), 'chance_per_league_you_may_lose_to_get_down_to_zero_shared': p - same}
        print(f'{p:.3f}', {s: (round(o[s]['at_least_one'], 3), round(o[s]['sd'], 2), round(o[s]['chance_per_league_you_may_lose_to_get_down_to_zero_shared'], 4)) for s in rho})
    print('rho', {s: round(r, 3) for s, r in rho.items()}, 'cond', {s: round(float(c), 3) for s, c in cond.items()})
    save('diversify.json', {'_meta': {'label': 'REAL conditional chances, calculated with a normal copula', 'columns': 'number of starters two teams share in week 1, so before anything has happened', 'leagues': 5}, 'conditional': cond, 'correlation': rho, 'chance_per_league': out})


if __name__ == '__main__': main()
