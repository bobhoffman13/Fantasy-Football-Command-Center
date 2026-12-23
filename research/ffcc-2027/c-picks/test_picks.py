"""Checks of the parts where logic can break. Synthetic inputs, so no raw data is needed, except the last two (skipped without the cache).
Run: python3 -W ignore research/ffcc-2027/c-picks/test_picks.py"""
import json, unittest
from importlib import import_module
import numpy as np
import pandas as pd
import lib as L
import rookie_window as R
import slots as S

W, D = import_module('07_worth'), import_module('06_real_drafts')


def page(n=120, late=0.0, seed=1):
    """A synthetic consensus page: every tenth player is a rookie; a share `late` of 20 experts has put all rookies at rank 300."""
    rng = np.random.default_rng(seed); true = np.arange(1, n + 1, dtype=float); rook = true % 10 == 0; k = int(round(20 * late)); rows = []
    for t, r in zip(true, rook):
        v = np.clip(rng.normal(t, 1 + .12 * t, 20), 1, 330)
        if r and k: v[:k] = 300
        rows.append((v.mean(), v.std(), v.min(), v.max()))
    s = pd.DataFrame(rows, columns=['ecr', 'sd', 'best', 'worst']); s['pid'] = [str(int(t)) for t in true]; return s, set(s.pid[rook]), true


class Picks(unittest.TestCase):
    def test_late_experts_are_taken_out(self):
        s, rook, true = page(late=.25); r = s.pid.isin(rook); fixed = R.settled_rank(s, rook); t = true[r.values]
        self.assertGreater((s.ecr[r] - t).mean(), 40); self.assertLess(abs((fixed[r] - t).mean()), 15)
        np.testing.assert_allclose(fixed[~r], s.ecr[~r])                                       # veterans are never touched

    def test_correction_changes_little_when_everybody_has_ranked_the_class(self):
        s, rook, _ = page(late=0); r = s.pid.isin(rook); d = (s.ecr - R.settled_rank(s, rook))[r]; self.assertTrue((d >= -1e-9).all()); self.assertLess(d.mean(), 5)

    def test_namesakes_stay_apart_and_renamed_players_stay_together(self):
        x = pd.DataFrame(dict(fp_id=['1', '1', None], player=['Gabriel Davis', 'Gabe Davis', 'Gabe Davis'], pos='WR', date=pd.Timestamp('2020-05-01'))); x['key'] = R.key(x.player); self.assertEqual(R.link(x).nunique(), 1)
        self.assertEqual(R.key(pd.Series(["Ja'Marr Chase", 'Kenneth Walker III', 'Marvin Harrison Jr.'])).tolist(), ['jamarr chase', 'kenneth walker', 'marvin harrison'])

    def test_snapshot_respects_the_tolerance_and_never_looks_ahead(self):
        x = pd.DataFrame(dict(page='one', date=pd.to_datetime(['2024-04-01', '2024-05-10']), pid=['a', 'a'], ecr=[1., 2.])); w = pd.Timestamp('2024-04-24')
        self.assertEqual(R.snap(x, 'one', 'before', w)[0], pd.Timestamp('2024-04-01')); self.assertEqual(R.snap(x, 'one', 'after', w)[0], pd.Timestamp('2024-05-10')); self.assertIsNone(R.snap(x, 'one', 'after', pd.Timestamp('2024-08-01')))

    def test_slot_curve_never_rises(self):
        rng = np.random.default_rng(3); s = np.tile(np.arange(1, 49), 5); c = S.curve(S.fit_curve(s, 6000 * np.exp(-s / 10) * rng.exponential(1, len(s))), np.arange(1, 61)); self.assertTrue((np.diff(c) <= 1e-9).all() and (c > 0).all())

    def test_equal_return_means_equal_price(self):
        rng = np.random.default_rng(5); p = np.exp(rng.uniform(np.log(100), np.log(9000), 4000)); v = pd.DataFrame(dict(v0=p, r1=p * .9 * rng.gamma(4, .25, 4000))); g = W.vet_curve(v)
        for q in (300, 1500, 6000):
            self.assertLess(abs(float(W.same_as(W.expect(q, g), g)) / q - 1), .02); self.assertLess(abs(float(W.expect(q, g)) / (.9 * q) - 1), .1)

    def test_a_class_priced_like_veterans_has_no_edge_and_a_cheap_one_has(self):
        rng = np.random.default_rng(7); a, d = [], []
        for c in range(2019, 2026):
            p = np.exp(rng.uniform(np.log(100), np.log(9000), 300)); a.append(pd.DataFrame(dict(cls=c, rookie=False, v0=p, r1=p * rng.gamma(4, .25, 300) * (1 + .05 * (c - 2022)), exp=2.)))
            w = 6000 * np.exp(-np.arange(24) / 8.); d.append(pd.DataFrame(dict(cls=c, slot=np.arange(1, 25), w0=w, r1=w * rng.gamma(4, .25, 24) * (1 + .05 * (c - 2022)))))
        a, d = pd.concat(a), pd.concat(d); e = np.mean(list(W.class_edges(d, a).values())); self.assertLess(abs(e), .12); self.assertLess(abs(np.mean(list(W.class_edges(d.assign(w0=d.w0 / 1.5), a).values())) - np.log(1.5)), .2)

    def test_chance_that_he_lasts(self):
        c = [-1.2, 0., 0., .05]; self.assertEqual(float(D.prob_there(5, 1, c)), 1.0); p = D.prob_there(5, np.arange(2, 30), c); self.assertTrue((np.diff(p) <= 0).all())
        rows = [dict(N=n, T=min(49, max(1, round(n * np.exp(.25 * z)))), did=f'{y}-{i}', year=y) for y in (2019, 2020) for i, z in enumerate(np.random.default_rng(2).standard_t(4, 60)) for n in range(1, 37)]; b, _ = D.fit_model(pd.DataFrame(rows)); self.assertLess(abs(float(np.exp(b[0] + b[1] * np.log(8) + b[2] * np.log(8) ** 2)) - .25), .08)

    def test_parameter_file_matches_the_results(self):
        p = json.loads((L.HERE.parent / 'shared' / 'params' / 'picks.json').read_text()); w = json.loads((L.RESULTS / 'worth.json').read_text())['next_class']; self.assertAlmostEqual(p['edge']['ratio'], w['ratio'], 3)
        for f in ('superflex', 'oneQb'):
            r = p[f][0]; self.assertAlmostEqual(r['expectedValue'] / r['consensusAtDraft'], w['ratio'], 2); self.assertEqual(p[f][40]['expectedValue'], p[f][40]['consensusAtDraft'])
        self.assertTrue(p['discount']['evidence'].startswith(('ASSUMED', 'REAL')) and p['slotOutlook']['evidence'].startswith(('ASSUMED', 'REAL')))

    @unittest.skipUnless((L.CACHE / 'windows.parquet').exists(), 'needs the cache')
    def test_no_veteran_and_no_duplicate_in_a_class(self):
        w = pd.read_parquet(L.CACHE / 'windows.parquet'); self.assertEqual(int(w.duplicated(['cls', 'pid']).sum()), 0); self.assertEqual(int(w.groupby('pid').cls.nunique().max()), 1); self.assertTrue(((w.w_one_post >= w.v_one_post - 1e-6) | w.w_one_post.isna()).all())

    @unittest.skipUnless((L.CACHE / 'slots.parquet').exists(), 'needs the cache')
    def test_no_result_from_an_unfinished_season(self):
        t = pd.read_parquet(L.CACHE / 'slots.parquet'); self.assertTrue(t[t.cls == 2026][['r1', 'v1', 't1', 'best3']].isna().all().all()); self.assertTrue(t[t.cls >= 2024].best3.isna().all()); self.assertTrue(t[t.cls == 2025].r2.isna().all())


if __name__ == '__main__':
    unittest.main()
