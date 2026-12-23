"""python3 research/ffcc-2027/m-competitive/test_events.py   (synthetic depth charts)"""
import os, sys, unittest
import pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from events import starter_events

DAYS = pd.date_range('2026-09-01', periods=60); SEASON = {2026: ('2026-09-08', '2026-12-01')}


def chart(rank_by_day, pos='RB', pid='x'):
    return pd.DataFrame([{'day': d, 'gsis_id': pid, 'pos_abb': pos, 'pos_rank': r} for d, r in zip(DAYS, rank_by_day) if r])


class Events(unittest.TestCase):
    def run_on(self, *charts):
        return starter_events(pd.concat([chart([1] * 60, pid='always'), *charts]), SEASON)

    def test_steady_starter_is_no_event(self):
        self.assertEqual(len(self.run_on()), 0)

    def test_promotion_is_found_on_its_first_day(self):
        e = self.run_on(chart([2] * 30 + [1] * 30)); self.assertEqual(list(e.day), [DAYS[30]])

    def test_new_on_the_chart_counts(self):
        self.assertEqual(len(self.run_on(chart([0] * 30 + [1] * 30))), 1)

    def test_short_absence_is_not_a_promotion(self):
        self.assertEqual(len(self.run_on(chart([1] * 20 + [2] * 10 + [1] * 30))), 0)

    def test_a_later_demotion_does_not_undo_the_event(self):
        self.assertEqual(len(self.run_on(chart([2] * 30 + [1] * 2 + [2] * 28))), 1, 'using the future would be a leak')

    def test_without_a_look_back_there_is_no_event(self):
        self.assertEqual(len(starter_events(chart([1] * 60), {2026: ('2026-09-01', '2026-12-01')})), 0)

    def test_third_receiver_starts_fourth_does_not(self):
        self.assertEqual(len(self.run_on(chart([5] * 30 + [3] * 30, 'WR'))), 1)
        self.assertEqual(len(self.run_on(chart([5] * 30 + [4] * 30, 'WR'))), 0)


if __name__ == '__main__':
    unittest.main()
