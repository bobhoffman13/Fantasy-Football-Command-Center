"""Tests for the weekly models: no look at the future, correct metrics, sensible parameters.

    /home/user/ffcc-venv/bin/python -W ignore research/ffcc-2027/e-models/weekly/test_weekly.py

Tests that need the cached tables (REPORT.md, "Reproduce") are skipped when those are missing.
"""
import itertools
import json
import os
import pathlib
import re
import sys
import tempfile
import unittest
import numpy as np
import pandas as pd

HERE = pathlib.Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / 'shared' / 'py')]
import harness as H                    # noqa: E402
import kalman                          # noqa: E402
import lineups as L                    # noqa: E402
import e2_distributions as e2          # noqa: E402
import e5_availability as e5           # noqa: E402

PARAMS = HERE.parents[1] / 'shared' / 'params' / 'weekly_dist.json'
has = lambda *f: all(os.path.exists(f'{H.WORK}/{x}') for x in f)
need = lambda *f: unittest.skipUnless(has(*f), 'cached tables missing')


class Metrics(unittest.TestCase):
    def test_rank_curve_falls_and_recovers_a_known_curve(self):
        r = np.arange(1, 61); f = H.rank_curve(r, 20 - 1.5 * np.sqrt(r))
        self.assertTrue((np.diff(f(np.arange(1, 100))) <= 1e-9).all())
        self.assertLess(np.abs(f(r) - (20 - 1.5 * np.sqrt(r))).max(), 1e-6)

    def test_season_interval_matches_the_textbook(self):
        c = H.season_ci([1, 2, 3, 4, 5, 6])
        self.assertAlmostEqual(c['mean'], 3.5); self.assertAlmostEqual(c['hi'] - 3.5, 2.5706 * 1.8708 / 6 ** .5, places=3); self.assertEqual(c['positive_seasons'], 6)

    def test_ties_go_to_the_experts(self):
        d = pd.DataFrame({'season': 2024, 'week': 1, 'pos': 'WR', 'pts': [1., 9.], 'm': [5., 5.], 'neg': [-1., -2.]})
        g = np.array([[0, 1]])
        self.assertEqual(H.pick(d.m.to_numpy(), g)[0], 0)
        t = H.decide(d, g, 'm', 'neg'); self.assertEqual(t.gain[0], 0); self.assertEqual(t.regret[0], 8)

    def test_range_score_of_a_normal(self):
        from scipy.stats import norm
        tau = np.arange(1, 100) / 100
        self.assertAlmostEqual(float(e2.crps(norm.ppf(tau)[None], np.array([0.]), tau)[0]), (2 ** .5 - 1) / np.pi ** .5, delta=.004)

    def test_time_to_return_with_open_cases(self):
        k = e5.km(np.array([1, 2, 2, 3]), np.array([True, True, True, False]))
        self.assertEqual([round(x[1], 3) for x in k], [.75, .25, .25])

    def test_lineup_filling_equals_brute_force(self):
        rng = np.random.default_rng(5); pos = np.array([0, 0, 1, 1, 2, 2, 3]); slots = np.array([1, 1, 1, 1, 1, 1])
        perms = np.array(list(itertools.permutations(range(7), 6)))
        ok = np.ones(len(perms), bool)
        for s in range(6):
            p = pos[perms[:, s]]; ok &= (p == s) if s < 4 else (p != 0) if s == 4 else True
        perms = perms[ok]
        for _ in range(60):
            x, y = rng.normal(10, 5, 7), rng.normal(10, 5, 7)
            act, pre = L.fill(np.arange(7)[None], x[:, None], y, pos, slots)
            tot = x[perms].sum(1); self.assertAlmostEqual(pre[0, 0], tot.max(), places=9); self.assertAlmostEqual(act[0, 0], y[perms[tot.argmax()]].sum(), places=9)

    def test_last_look_respects_kickoff_locks(self):
        # RB early 10, RB Monday 12 who turns out inactive, WR early 8, WR Monday 5; slots: one RB, one FLEX
        rows, pos, win = np.arange(4)[None], np.array([1, 1, 2, 2]), np.array([0, 3, 0, 3]); played = np.array([True, False, True, True])
        go = lambda n, late: float(L.play_out(rows, np.array([10., 12., 8., 5.]), played, np.array([10., 0., 8., 5.]), pos, win, np.array([0, 1, 0, 0, 1, 0]), n, late)[0])
        self.assertEqual([go(0, False), go(1, False), go(4, False), go(4, True)], [10, 10, 10, 15])          # only a FLEX slot can take the Monday receiver
        played[0] = False; self.assertEqual(go(1, False), 8); self.assertEqual(go(4, True), 8)          # nobody left who may fill the RB slot on Monday
        rng = np.random.default_rng(2); n = 40; pos = rng.integers(0, 4, n); x, y = rng.normal(10, 5, n), rng.normal(10, 5, n); rows = np.array([rng.permutation(n)[:15] for _ in range(50)]); sl = np.array([1, 2, 2, 1, 2, 1])
        np.testing.assert_allclose(L.play_out(rows, x, np.ones(n, bool), y, pos, rng.integers(0, 4, n), sl, 0, False), L.fill(rows, x[:, None], y, pos, sl)[0][:, 0], atol=1e-9)

    def test_filter_is_bayes_and_uses_earlier_games_only(self):
        rng = np.random.default_rng(1); s = kalman.START['WR']
        th = np.array([np.log(s[0]), np.log(s[1]), np.log(s[2]), s[3], np.log(s[4]), 0.0, 0.0, s[7]])       # usage carries no information
        Y, X = rng.normal(10, 6, (40, 12)), rng.normal(10, 4, (40, 12)); m0 = np.full(40, 9.0)
        _, M, _ = kalman.run(th, m0, Y, X, collect=True)
        P, r2 = s[0] ** 2, (s[2] + s[3] * 9.0) ** 2
        np.testing.assert_allclose(M[:, 1], 9 + P / (P + r2) * (Y[:, 0] - 9), atol=1e-9)
        Z = Y.copy(); Z[:, 7:] += 50; _, N, _ = kalman.run(th, m0, Z, X, collect=True)
        np.testing.assert_array_equal(M[:, :8], N[:, :8]); self.assertGreater(np.abs(M[:, 8] - N[:, 8]).min(), 1)


class NoLookAhead(unittest.TestCase):
    @need('raw.pkl', 'panel.parquet')
    def test_features_survive_deleting_the_future(self):
        import build_panel as b
        cols = [c for g in b.GROUPS.values() for c in g]
        t = H.pit_check(b.build, pd.read_pickle(f'{H.WORK}/raw.pkl'), [201905, 202207, 202510] if os.environ.get('FFCC_FULL') else [202409], cols, full=H.load())
        self.assertEqual(int(t.changed_cells.sum()), 0, t.to_string()); self.assertGreater(int(t.rows.sum()), 250)

    @need('raw.pkl', 'panel.parquet')
    def test_rest_of_season_models_learn_from_earlier_seasons_only(self):
        import e6_rest_of_season as e6
        d, _, _ = e6.table(); x = d.copy(); M = e6.predict(d)
        late = x.season >= 2024; x.loc[late, 'y'] = np.random.default_rng(0).normal(10, 5, late.sum()); e6.predict(x)
        k = (d.season <= 2024) & (d.season >= 2021)
        np.testing.assert_allclose(d.loc[k, M].to_numpy(float), x.loc[k, M].to_numpy(float), atol=1e-9)
        k = d.season == 2025; self.assertGreater(np.nanmax(np.abs(d.loc[k, 'mix'] - x.loc[k, 'mix'])), .01)

    @need('preds.parquet')
    def test_mixing_weights_and_corrections_come_from_earlier_seasons(self):
        import e1_evaluate as e1
        d = pd.read_parquet(f'{H.WORK}/preds.parquet'); d = d[d.season >= 2020].reset_index(drop=True); x = d.copy()
        k = (x.season >= 2024) & x.played; x.loc[k, 'pts'] = np.random.default_rng(0).permutation(x.loc[k, 'pts'].to_numpy())
        for q in (d, x):
            e1.add_blends(q); e1.add_corrections(q)
        cols = [c for c in d if c.startswith(('blend_', 'cp_'))]; self.assertGreaterEqual(len(cols), 6)
        k = d.season.between(2021, 2024); np.testing.assert_allclose(d.loc[k, cols].to_numpy(float), x.loc[k, cols].to_numpy(float), atol=1e-9)
        k = d.season == 2026; self.assertGreater(np.nanmax(np.abs(d.loc[k, cols].to_numpy(float) - x.loc[k, cols].to_numpy(float))), .05)

    @need('raw.pkl', 'panel.parquet', 'fp_weekly_history.parquet')
    def test_waiver_signals_do_not_see_later_games(self):
        import e7_waivers as e7
        raw = pd.read_pickle(f'{H.WORK}/raw.pkl'); a, _ = e7.table(raw); rng = np.random.default_rng(3)
        for t, cols in (('stats', ['pts', 'targets', 'carries', 'target_share']), ('snaps', ['snap', 'offense_pct']), ('xfp', ['xfp'])):
            x = raw[t] = raw[t].copy(); late = x.season * 100 + x.week > 202406
            for c in cols:
                if c in x:
                    x.loc[late, c] = rng.permutation(x.loc[late, c].to_numpy())
        z, _ = e7.table(raw); key = ['season', 't', 'gsis_id']; cols = [c for c in e7.SIG if c != 't'] + ['ex']
        now = lambda q: q[(q.season == 2024) & q.t.isin([5, 6])].set_index(key).sort_index()
        a, z = now(a), now(z); i = a.index.intersection(z.index)
        self.assertGreater(len(i), 400); self.assertGreater(len(i) / len(a), .97)
        np.testing.assert_allclose(a.loc[i, cols].to_numpy(float), z.loc[i, cols].to_numpy(float), atol=1e-9)
        self.assertGreater((a.after[i] - z.after[i]).abs().mean(), .5)          # the outcome did change


class Decisions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if has('e1.parquet'):
            e = pd.read_parquet(f'{H.WORK}/e1.parquet'); e = e[(e.season >= 2021) & e.played & e.after_main & e.cp.notna()]
            cls.d = e[e.prank_s <= e.pos.map(H.STARTABLE)].reset_index(drop=True); cls.d['neg'] = -cls.d.prank_s; cls.g = H.close_groups(cls.d)

    @need('e1.parquet')
    def test_pairs_are_fair(self):
        d, g = self.d, self.g
        for c in ('season', 'week', 'pos'):
            self.assertTrue((d[c].to_numpy()[g[:, 0]] == d[c].to_numpy()[g[:, 1]]).all())
        r = d.prank_s.to_numpy(); self.assertTrue((r[g[:, 0]] <= r[g[:, 1]]).all()); self.assertLessEqual((r[g[:, 1]] - r[g[:, 0]]).max(), H.WINDOW if np.isscalar(H.WINDOW) else max(H.WINDOW.values()))

    @need('e1.parquet')
    def test_noise_cannot_beat_the_experts_and_a_true_signal_is_found(self):
        d = self.d.copy()
        for seed in range(4):
            d['m'] = d.cp + np.random.default_rng(seed).normal(0, 1, len(d)); c = H.cluster_ci(H.decide(d, self.g, 'm', 'neg'), 'gain')
            self.assertLess(c['mean'], .03); self.assertLess(c['lo'], 0)
        d['m'] = d.cp + .1 * (d.pts - d.cp); c = H.cluster_ci(H.decide(d, self.g, 'm', 'neg'), 'gain'); self.assertGreater(c['lo'], 0)

    @need('panel.parquet')
    def test_new_sources_need_dates_and_late_numbers_are_dropped(self):
        p = H.load(); q = p[(p.season == 2024) & p.week.between(3, 6) & p.played][['season', 'week', 'pos', 'gsis_id', 'pts', 'main_kick', 'kick']].rename(columns={'pts': 'proj'})
        with tempfile.TemporaryDirectory() as t:
            q[['season', 'week', 'pos', 'gsis_id', 'proj']].to_csv(f'{t}/a.csv', index=False)
            self.assertRaises(ValueError, H.read_source, f'{t}/a.csv')
            first = q[['main_kick', 'kick']].min(axis=1)
            for shift, share in ((-2, 1), (+2, 0)):
                q.assign(as_of=(first + pd.Timedelta(hours=shift)).astype(str))[['season', 'week', 'pos', 'gsis_id', 'proj', 'as_of']].to_csv(f'{t}/b.csv', index=False)
                d, _ = H.attach_source(p, H.read_source(f'{t}/b.csv')); self.assertEqual(int(d.new.notna().sum()), share * len(q))


class Parameters(unittest.TestCase):
    def setUp(self):
        self.p = json.loads(PARAMS.read_text())

    def test_keys_other_code_reads(self):
        for path in ['correlations/use/sameTeam/QB-WR1', 'correlations/use/sameGame/QB-oppQB', 'correlations/use/vsOpposingDefence/RB', 'availability/pPlay/Questionable/Limited', 'availability/pPlay/NoDesignation/DNP', 'availability/pPlay/notListed',
                     'availability/pPlayQuestionableByPos/RB', 'availability/gamesMissed/injured reserve/pBackWithin/4', 'stackValue/lineup_sd_without', 'restOfSeason/k/all', 'roleChange/believe', 'lineups/superflex_12_teams/winProbabilityPerPoint'] + [
                     f'pos/{p}/{k}' for p in H.POS for k in ('pointsByWeeklyRank', 'receptionsByWeeklyRank', 'playRateByWeeklyRank/startable', 'sd/slope', 'shape/zQuantiles', 'shape/closedForm', 'quantilesByProjection')]:
            o = self.p
            for k in path.split('/'):
                self.assertIn(k, o, path); o = o[k]

    def test_numbers_make_sense(self):
        for p in H.POS:
            o = self.p['pos'][p]; self.assertTrue((np.diff(o['pointsByWeeklyRank']) <= 0).all()); self.assertTrue((np.diff(o['shape']['zQuantiles']) >= 0).all())
            for q in o['quantilesByProjection']:
                self.assertTrue(0 <= q['p10'] <= q['p25'] <= q['p50'] <= q['p75'] <= q['p90'], (p, q)); self.assertTrue(1 >= q['pAtLeast10'] >= q['pAtLeast15'] >= q['pAtLeast20'] >= q['pAtLeast25'] >= 0)
        a = self.p['availability']
        for k in ('pPlay', 'pPlaySundayMorning', 'pPlayAnyPlayer'):
            q = a[k]['Questionable']; self.assertTrue(1 >= q['Full'] > q['Limited'] > q['DNP'] > a[k]['Doubtful'] >= 0, k)
        self.assertGreater(a['pPlaySundayMorning']['Questionable']['Limited'], a['pPlay']['Questionable']['Limited'])
        for g in a['gamesMissed'].values():
            if isinstance(g, dict) and 'pBackWithin' in g:
                self.assertTrue((np.diff(list(g['pBackWithin'].values())) >= 0).all())
        m = np.array([[1, .362, .338, .264, .281], [.362, 1, 0, 0, 0], [.338, 0, 1, 0, 0], [.264, 0, 0, 1, 0], [.281, 0, 0, 0, 1]]); self.assertGreater(np.linalg.eigvalsh(m).min(), 0)     # usable as a correlation matrix

    def test_nothing_about_single_players(self):
        for fn in [PARAMS, *(HERE / 'results').glob('*.json')]:
            t = fn.read_text(); self.assertIsNone(re.search(r'00-00\d{5}|"(gsis_id|fantasypros_id|sleeper_id|player_name|full_name)"\s*:', t), fn.name)


if __name__ == '__main__':
    unittest.main()
