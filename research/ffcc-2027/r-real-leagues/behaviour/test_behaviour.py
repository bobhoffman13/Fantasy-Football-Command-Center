"""Tests for the logic that can break. Synthetic data with known truth; no league data needed. Run: python -m unittest test_behaviour (or run this file)."""
import itertools, unittest
from core import *
import q1_titles as ti, q2_sources as so, q3_persistence as pe


def brute(pos, val, lo, hi, T):
    best = 0.
    for k in range(T, -1, -1):
        for c in itertools.combinations(range(len(pos)), k):
            n = np.bincount(pos[list(c)], minlength=5) if c else np.zeros(5, int)
            if (n <= hi).all() and T - k >= np.clip(lo - n, 0, None).sum(): best = max(best, val[list(c)].sum())
    return best


class Solver(unittest.TestCase):
    def test_equals_brute_force(self):
        rng = np.random.default_rng(0); lo, hi, T = np.array([[1, 1, 2, 1, 0]]), np.array([[2, 3, 4, 2, 0]]), np.array([6])
        for _ in range(150):
            n = rng.integers(6, 11); pos = rng.integers(0, 4, n).astype(np.int8); v = rng.uniform(.1, 20, n); off = np.array([0, n]); m = lineup(off, pos, v, np.ones(n, bool), np.zeros(n, bool), lo, hi, T)
            self.assertAlmostEqual(v[m].sum(), brute(pos, v, lo[0], hi[0], 6), places=9)

    def test_locked_and_unavailable_players(self):
        pos = np.array([0, 0, 1, 1, 2, 2, 3], np.int8); v = np.array([20, 5, 15, 9, 8, 7, 4.]); av = np.array([1, 1, 0, 1, 1, 1, 1], bool); fo = np.array([0, 1, 0, 0, 0, 0, 0], bool)
        m = lineup(np.array([0, 7]), pos, v, av, fo, np.array([[1, 1, 1, 1, 0]]), np.array([[1, 3, 3, 2, 0]]), np.array([5]))
        self.assertTrue(m[1] and not m[0]); self.assertFalse(m[2]); self.assertEqual(m.sum(), 5)

    def test_missing_position_leaves_a_hole_only_when_strict(self):
        pos = np.array([1, 1, 1, 2], np.int8); v = np.array([9, 8, 7, 6.]); a = np.ones(4, bool); lo, hi, T = np.array([[1, 1, 1, 0, 0]]), np.array([[1, 3, 3, 0, 0]]), np.array([4])
        self.assertEqual(lineup(np.array([0, 4]), pos, v, a, ~a, lo, hi, T, True).sum(), 3); self.assertEqual(lineup(np.array([0, 4]), pos, v, a, ~a, lo, hi, T, False).sum(), 4)


class Measures(unittest.TestCase):
    def test_allplay_changes_one_team_only(self):
        a = np.array([[10, 20, 30, 40.]]); np.testing.assert_allclose(allplay(a, a), [[0, 1 / 3, 2 / 3, 1]]); np.testing.assert_allclose(allplay(a, a + 15), [[1 / 3, 2 / 3, 1, 1]]); np.testing.assert_allclose(allplay(a, np.array([[20, 20, 20, 20.]]))[0, 0], .5 / 3)

    def test_interval_covers_and_is_wider_with_shared_weeks(self):
        rng = np.random.default_rng(1); hit = 0
        for i in range(400): m = .5 + rng.normal(0, 1.5, 13)[None] + rng.normal(0, 2, (80, 13)); lo, hi = two_way(m, 400, i); hit += lo <= .5 <= hi
        self.assertGreater(hit / 400, .92); self.assertLess(hit / 400, .985); self.assertGreater(hi - lo, 1.0)          # a league-only bootstrap would give about 0.25

    def test_curve_is_decreasing_and_keeps_the_cliff(self):
        rng = np.random.default_rng(2); rk = np.repeat(np.arange(1, 41), 80); y = np.where(rk <= 32, 20 - .2 * rk, 1) + rng.normal(0, 7, len(rk)); c = curve(rk, y); self.assertTrue((np.diff(c) <= 0).all()); self.assertGreater(c[27] - c[35], 8); self.assertLess(abs(c[14] - 17), 1.5)

    def test_shares_recover_a_known_world(self):
        rng = np.random.default_rng(3); n = 700; idx = pd.MultiIndex.from_product([range(n), range(1, 14), range(1, 13)], names=['lg', 'week', 'fr']); sd = {'day-1 roster': 10., 'roster outlook since day 1': 8., 'in-season moves': 3., 'own line-up choices': 2.}; o = pd.DataFrame(index=idx)
        for k, s in sd.items(): o[k] = np.repeat(rng.normal(0, s, (n, 1, 12)), 13, 1).ravel()
        o['scoring luck'] = rng.normal(0, 25, len(o)); o['A'] = o[so.PART].sum(axis=1); o['day-1 roster'] *= 1.7; o['roster outlook since day 1'] -= .7 / 1.7 * o['day-1 roster']          # expert gaps overstated by 70%: must be undone
        o = o.reset_index(); A = o.A.to_numpy().reshape(-1, 12); ap = allplay(A, A); w = np.zeros_like(ap); m = A.reshape(n, 13, 12); per = np.array([rng.permutation(12) for _ in range(n * 13)]).reshape(n, 13, 12)
        for a, b in ((0, 1), (2, 3), (4, 5), (6, 7), (8, 9), (10, 11)):
            i, j = per[:, :, a:a + 1], per[:, :, b:b + 1]; x = np.take_along_axis(m, i, 2) > np.take_along_axis(m, j, 2); W = w.reshape(n, 13, 12); np.put_along_axis(W, i, x, 2); np.put_along_axis(W, j, ~x, 2)
        ts = pd.DataFrame({'ap': ap.reshape(n, 13, 12).mean(1).ravel(), 'h2h_wins': w.reshape(n, 13, 12).sum(1).ravel(), 'h2h_ties': 0.}, index=pd.MultiIndex.from_product([range(n), range(1, 13)], names=['lg', 'fr'])); r_ = so.shares(o, ts); tot = 100 + 64 + 9 + 4 + 625 / 13
        for k, v in {'day-1 roster': 100, 'roster outlook since day 1': 64, 'in-season moves': 9, 'own line-up choices': 4, 'scoring luck': 625 / 13}.items(): self.assertAlmostEqual(r_['points'][k]['share'], v / tot, delta=.03)
        self.assertAlmostEqual(sum(v['share'] for v in r_['head-to-head wins'].values()), 1, places=6); self.assertTrue(.2 < r_['head-to-head wins']['schedule luck']['share'] < .45)

    def test_rank_matrix(self):
        m, rho = pe.rank_matrix(0., 20000); np.testing.assert_allclose(m, 1 / 12, atol=.01); m, rho = pe.rank_matrix(.6, 20000); np.testing.assert_allclose(m.sum(1), 1); self.assertGreater(m[0, 0], m[0, 11] * 5)

    def test_title_simulation_is_fair(self):
        rng = np.random.default_rng(4); z, e = np.zeros((20000, 12)), rng.normal(0, 25, (20000, 17, 12)); b = ti.sim(z, e, 0., 0.); self.assertTrue((np.abs(b.mean(0) - [7, .5, 1 / 12]) < [.05, .012, .007]).all()); self.assertGreater(ti.sim(z, e, 0., 5.)[:, 0].mean(), b[:, 0].mean() + .5)



@unittest.skipUnless((HERE / 'REPORT.md').exists() and (RES / 'sources.json').exists(), 'no results yet')
class Written(unittest.TestCase):
    def test_report_shows_the_numbers_of_the_result_files(self):
        J = lambda n: json.loads((RES / f'{n}.json').read_text()); L, T, P, S = J('lineups'), J('titles'), J('persistence'), J('sources'); txt = (HERE / 'REPORT.md').read_text(); g = lambda x, d=2: f'{x:+.{d}f}'; p = lambda x: f'{100 * x:.0f}%'
        for k in ('thu', 'fri', 'sun', 'hole', 'holed', 'nfri', 'H'): v = L['2020'][k]; self.assertIn(f"{g(v['points_per_week'])} [{g(v['points_ci'][0])}, {g(v['points_ci'][1])}]", txt, k)
        c = T['ceiling_wins_per_14_games']; [self.assertIn(g(list(c[k].values())[2]), txt, k) for k in ('typical manager', 'good manager (strongest quarter)', 'most careless tenth')]
        h = L['gain_by_known_hole']; [self.assertIn(g(h[k]['real'], 1), txt, k) for k in ('known hole', 'no known hole')]
        for k, v in S['decomposition_2020']['head-to-head wins'].items(): self.assertIn(f"{p(v['share'])} [{100 * v['ci'][0]:.0f}, {p(v['ci'][1])}]", txt, k)
        for a, row in P['transitions']['record']['terciles'].items():
            for b, v in row.items(): self.assertIn(f"{p(v['p'])} [{100 * v['ci'][0]:.0f}, {p(v['ci'][1])}]", txt, (a, b))
        for v in S['activity_2020']['last_years_habits_and_this_years_wins'].values():
            if isinstance(v, dict) and v is not S['activity_2020']['last_years_habits_and_this_years_wins']['eff_19'] and v['one_sd'] != .1: self.assertTrue(g(v['per_sd']) in txt or v is S['activity_2020']['last_years_habits_and_this_years_wins']['ap_19'])

    def test_results_hold_no_ids_or_names(self):
        def walk(o):
            if isinstance(o, dict):
                for k, v in o.items(): self.assertNotRegex(str(k), r'\d{5,}'); self.assertNotIn(str(k), ('league_id', 'franchise_id', 'franchise_name', 'league_name', 'pid', 'fr', 'lg')); walk(v)
            elif isinstance(o, list): [walk(v) for v in o]
            elif isinstance(o, str): self.assertNotRegex(o.replace('91,416', ''), r'\d{5,}')
        for f_ in RES.glob('*.json'): walk(json.loads(f_.read_text()))


if __name__ == '__main__': unittest.main()
