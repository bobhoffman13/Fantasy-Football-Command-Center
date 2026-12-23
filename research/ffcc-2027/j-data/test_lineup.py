"""The study is only as good as its lineup picker: compare it with brute force.  python3 research/ffcc-2027/j-data/test_lineup.py"""
import itertools, os, sys, unittest
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lineup import lineup


def brute(pos, v):
    n = range(len(v)); of = lambda p: [i for i in n if pos[i] == p]; best = -1
    for q in of('QB'):
        for rb in itertools.combinations(of('RB'), 2):
            for wr in itertools.combinations(of('WR'), 3):
                for te in of('TE'):
                    used = {q, *rb, *wr, te}; rest = [i for i in n if i not in used]; base = sum(v[i] for i in used)
                    for fx in (i for i in rest if pos[i] != 'QB'):
                        best = max([best] + [base + v[fx] + v[sf] for sf in rest if sf != fx])
    return best


class Lineup(unittest.TestCase):
    def test_matches_brute_force(self):
        rng = np.random.default_rng(1); pos = np.array(['QB'] * 3 + ['RB'] * 4 + ['WR'] * 5 + ['TE'] * 2)
        for _ in range(60):
            v = np.maximum(0, rng.normal(10, 6, len(pos)))
            self.assertAlmostEqual(v[lineup(pos, v)].sum(), brute(pos, v), places=9)

    def test_nine_distinct_starters_and_unprojected_last(self):
        pos = np.array(['QB', 'QB', 'RB', 'RB', 'RB', 'WR', 'WR', 'WR', 'WR', 'TE', 'TE']); v = np.array([20, 18, 15, 14, 5, 13, 12, 11, 10, 9, -5.0])
        pick = lineup(pos, v)
        self.assertEqual(len(set(pick)), 9); self.assertNotIn(10, pick); self.assertIn(1, pick)


if __name__ == '__main__':
    unittest.main()
