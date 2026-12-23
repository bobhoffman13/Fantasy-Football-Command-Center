"""SYNTHETIC checks of the PlayerProfiler test itself. Run: python3 research/ffcc-2027/j-data/test_pp_test.py"""
import numpy as np, pandas as pd, unittest
import pp_test as t


class Duels(unittest.TestCase):
    def setUp(self):
        r = np.random.default_rng(1); self.x = []
        for w in range(60):
            q = r.normal(12, 4, 60); self.x.append(pd.DataFrame({'w': w, 'truth': q, 'base': q + r.normal(0, 3, 60), 'good': q + r.normal(0, 1, 60), 'bad': q + r.normal(0, 9, 60), 'rnd': r.random(60), 'pts': q + r.normal(0, 7, 60), 'price': np.exp(q / 4)}, index=[f'p{i}' for i in range(60)]))
        self.x = pd.concat(self.x)

    def share(self, cand, **k): return t.run(self.x, k.pop('base', 'base'), cand, 'pts', ['w'], ['w'], **k)

    def test_a_better_opinion_wins_disputes_and_a_worse_one_loses_them(self):
        g, b = self.share('good'), self.share('bad'); self.assertGreater(g['lo'], .5); self.assertLess(b['hi'], .5)
        self.assertIn('adds something', t.verdict(g)); self.assertIn('follow', t.verdict(b))

    def test_equal_price_pairs_ignore_a_random_opinion(self):
        s = self.share('rnd', base='price', near=.05); self.assertTrue(s['lo'] < .5 < s['hi']); self.assertIn('No difference', t.verdict(s))

    def test_only_disagreements_and_only_equal_prices_count(self):
        g = pd.DataFrame({'b': [3., 2., 1.], 'c': [2., 3., 1.], 'o': [1., 5., 0.]}, index=list('xyz')); d = t.duels(g, 'b', 'c', 'o')
        self.assertEqual([tuple(d.iloc[0])], [('x', 'y', 4.)]); self.assertEqual(len(d), 1)
        self.assertEqual(len(t.duels(g.assign(b=[100, 104, 120]), 'b', 'c', 'o', near=.05)), 1)

    def test_tie_breaker_looks_at_neighbours_only(self):
        g = pd.DataFrame({'b': [9., 8., 7., 1.], 'c': [1., 2., 3., 4.], 'o': [0., 1., 2., 3.]}, index=list('wxyz'))
        self.assertEqual(len(t.duels(g, 'b', 'c', 'o', ranks=1)), 3); self.assertEqual(len(t.duels(g, 'b', 'c', 'o', ranks=3)), 6)
        s = self.share('rnd', ranks=3); self.assertTrue(s['lo'] < .5 < s['hi']); self.assertGreater(self.share('good', ranks=3)['lo'], .5)

    def test_few_weeks_give_no_verdict(self):
        s = t.run(self.x[self.x.w < 3], 'base', 'good', 'pts', ['w'], ['w']); self.assertIn('Too early', t.verdict(s))

    def test_names(self): self.assertEqual(t.norm("Synthetic O'Player-Smith Jr."), 'syntheticoplayersmith')


if __name__ == '__main__': unittest.main()
