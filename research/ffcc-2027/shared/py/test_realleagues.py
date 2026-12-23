"""Integrity of the real-league loader. Skips when the raw files are not on this machine."""
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
import realleagues as r

@unittest.skipUnless(os.path.isdir(r.MFL), 'raw league data not present')
class RealLeagues(unittest.TestCase):
    def test_trades_are_two_sided_and_unique(self):
        t = r.trades()
        self.assertGreater(t.trade_id.nunique(), 32000)
        self.assertTrue((t.giver != t.receiver).all())
        self.assertTrue(t.groupby('trade_id').apply(lambda g: len(set(g.giver) | set(g.receiver)), include_groups=False).eq(2).all())
        self.assertEqual(int(t[t.kind.isin(['player', 'pick', 'future'])].duplicated(['trade_id', 'player_id']).sum()), 0)
        raw = r._load('transactions'); raw = raw[raw.type.eq('TRADE')]
        self.assertLessEqual(int(raw.type_desc.eq('traded_for').sum()) - len(t), 6)  # one receiver per asset; two trades (6 rows) are recorded twice
    def test_ids_and_picks(self):
        t = r.trades(); p = t[t.kind.eq('player')]
        self.assertGreater(p[p.pos.isin(['QB', 'RB', 'WR', 'TE'])].fp_id.notna().mean(), 0.97)
        k = t[t.kind.eq('pick')]; self.assertTrue(k.pick_slot.between(1, 16).all() and k.pick_round.between(1, 60).all())
        fut = t[t.kind.eq('future')]; self.assertTrue((fut.pick_season >= fut.year).all())
    def test_consensus_is_point_in_time(self):
        d = pd.Series(pd.to_datetime(['2020-10-20', '2021-04-01', '2020-01-05']))
        c = r.consensus_at(d, ['17298', '17298', '17298'], 'sf')  # one well-known quarterback's id
        self.assertTrue((c.snap.dropna().values <= d[c.snap.notna()].values).all())
        self.assertTrue(np.isnan(c.value[2]))  # no superflex page yet in January 2020
    def test_started_rows_make_legal_lineups(self):
        s = r.starters(2020); n = s[s.started & ~s.best_ball].groupby(['league_id', 'week', 'franchise_id']).size()
        self.assertLess(s.memory_usage(deep=True).sum() / 1e6, 250)
        self.assertGreater(n.between(7, 12).mean(), 0.9)

if __name__ == '__main__': unittest.main()
