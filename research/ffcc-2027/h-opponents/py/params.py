"""Constants of opponents.mjs, taken from the result files. Writes results/opponent_params.json; the module's test compares both."""
from common import *


def main():
    a, t = json.loads((RES / 'activity.json').read_text()), json.loads((RES / 'traits.json').read_text())['traits']; q = lambda n: next(v for k, v in t.items() if k.startswith(n)); b, z = q('wins with high bids'), q('starts a player')
    P = {'trades': {'k': a['trades']['k_expected_events'], 'fade': a['trades']['fade_per_4_weeks'], 'stepDays': 28, 'spread': round(a['trades']['range']['claimed_spread_needed'], 2)},
         'pickups': {'k': a['pick-ups']['k_expected_events'], 'fade': a['pick-ups']['fade_per_week'], 'stepDays': 7, 'spread': round(a['pick-ups']['range']['claimed_spread_needed'], 2), 'lastSeason': round(a['pick-ups']['k_expected_events'] / a['new_name_on_the_team']['k_across_years_pick_ups'], 2)},
         'bids': {'k': round(b['k_used'], 1), 'variance': round(b['share_train']['within_var'], 2), 'spread': round(max(1, b['claimed_spread_needed'][0]), 2)}, 'neglect': {'k': round(z['k_used'], 1), 'variance': round(z['share_train']['within_var'], 3), 'spread': round(max(1, z['claimed_spread_needed'][0]), 2)}}
    save('opponent_params.json', {'_meta': {'label': 'REAL', 'fitted_on': 'the earlier year of the archive (2019), ranges checked on 2020', 'files': ['activity.json', 'traits.json']}, **P}); print(P)


if __name__ == '__main__': main()
