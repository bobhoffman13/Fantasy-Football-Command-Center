"""Leakage and identity tests for the season-level studies.

Run from the repository root: python3 -W ignore -m unittest discover -s research/ffcc-2027/e-models/season -p 'test_*.py'
The main trick is poisoning: everything dated on or after the decision date is replaced by garbage. Features must not
move at all; labels must. A test that only read the code could not prove that.
Needs the raw data in $FFCC_DATA and the panel built by s1_panel.py.
"""
import glob, os, re, sys, unittest
import numpy as np, pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common, s1_panel, s1_models, s3_breakouts, s4_blend, s5_backups   # noqa: E402

REAL_LOG = common.game_log
REAL_SERIES = common.series
rng = np.random.default_rng(0)


def patch(name, fn):
    for m in (common, s1_panel, s1_models, s3_breakouts, s4_blend, s5_backups):
        if hasattr(m, name):
            setattr(m, name, fn)


def poisoned_log(date):
    """Real games before `date`, nonsense from then on."""
    g = REAL_LOG().copy()
    k = (g.gameday >= pd.Timestamp(date)).to_numpy()
    for c in ('pts', 'xpts', 'carries', 'targets', 'opp', 'rb_opp', 'tgt_share', 'rb_share', 'wopr'):
        g.loc[k, c] = rng.uniform(50, 99, k.sum())
    return lambda *a, **q: g


class Panel(unittest.TestCase):
    KEYS = ['lv', 'mom1', 'mom3', 'mom12', 'mom3_skip', 'gp', 'ppg', 'xppg', 'trend', 'fpoe8', 'sfgap', 'gap', 'age', 'pick']

    def tearDown(self):
        patch('game_log', REAL_LOG)
        patch('series', REAL_SERIES)

    def test_features_do_not_see_the_future(self):
        for kind, m in (('dp', '2022-11-01'), ('dsf', '2023-10-01'), ('oneqb', '2020-12-01')):
            m = pd.Timestamp(m)
            full = s1_panel.build(kind, months=[m]).set_index('key')
            t = full.date.iloc[0]
            s = REAL_SERIES(kind).copy()
            k = (s.date > t).to_numpy()
            s.loc[k, ['v', 'v1']] = rng.uniform(1, 9999, (k.sum(), 2))
            patch('series', lambda q, s=s: s)
            patch('game_log', poisoned_log(t))
            bad = s1_panel.build(kind, months=[m]).set_index('key').reindex(full.index)
            for c in self.KEYS:
                np.testing.assert_allclose(full[c].to_numpy(float), bad[c].to_numpy(float), err_msg=f'{kind} {c}', equal_nan=True)
            self.assertGreater(np.nanmean(np.abs(full.y_3 - bad.y_3)), .3, 'labels should have changed, so the poison worked')
            self.tearDown()

    def test_training_labels_end_before_the_test_date(self):
        for kind in ('dp', 'dsf', 'oneqb'):
            d = s1_models.prepare(kind)
            for h in s1_models.HORIZONS:
                n = 0
                for m, tr, te in s1_models.folds(d, h):
                    t = d.date[te].iloc[0]
                    self.assertLessEqual(d[f'end_{h}'][tr].max(), t)
                    self.assertGreaterEqual((t - d.date[tr].max()).days, 28 * h)      # embargo at least the horizon
                    n += 1
                self.assertGreater(n, 20)

    def test_no_window_crosses_the_2021_method_break(self):
        d = pd.read_parquet(f'{common.TMP}/s1_panel_dp.parquet')
        for h in s1_models.HORIZONS:
            x = d[d[f'y_{h}'].notna()]
            self.assertFalse(((x.date < common.METHOD_BREAK) & (x[f'end_{h}'] >= common.METHOD_BREAK)).any())

    def test_rookies_enter_in_may(self):
        d = pd.read_parquet(f'{common.TMP}/s1_panel_dsf.parquet')
        r = d[d.rookie == d.date.dt.year]
        self.assertGreater(len(r), 500)
        self.assertGreaterEqual(r.date.dt.month.min(), 5)

    def test_a_value_of_zero_is_a_real_exit(self):
        """FantasyPros renames players or gives them a new id around the draft; that must not look like a collapse."""
        src = {'dp': common.f.dp_values().rename(columns={'commit_date': 'scrape_date'}), 'dsf': common.f.ecr(['dynasty-op']),
               'oneqb': common.f.ecr(['dynasty-overall', 'dynasty-offense']).query("ecr_type == 'do'")}
        names = pd.concat([s[['gsis_id', 'player']] for s in src.values()]).dropna().drop_duplicates()
        spell = names.assign(k=names.player.map(common._norm)).groupby('gsis_id').k.agg(set)
        for kind, s in src.items():
            s = s[s.pos.isin(common.SKILL)]
            have = set(zip(s.scrape_date, s.player.map(common._norm), s.pos))
            d = pd.read_parquet(f'{common.TMP}/s1_panel_{kind}.parquet')
            for h in s1_models.HORIZONS:
                z = d[(d[f'v_{h}'] == 0) & (d.rk <= 150)]
                fake = [k for k, e, p in zip(z.key, z[f'end_{h}'], z.pos) if any((e, n, p) in have for n in spell.get(k, ()))]
                self.assertEqual(fake, [], f'{kind} {h}m')

    def test_name_link_never_merges_two_players(self):
        m = common.name_to_gsis()
        self.assertNotIn(('frankgore', 'RB'), m)
        self.assertIn(('romanwilson', 'WR'), m)


class Harness(unittest.TestCase):
    def test_shuffled_labels_give_nothing_and_a_planted_leak_is_obvious(self):
        d = s1_models.prepare('dsf')
        h = 3
        d['orig'] = d.y_3
        d['y_3'] = d.groupby('month').y_3.transform(lambda v: rng.permutation(v.to_numpy()))
        ms = {k: v for k, v in s1_models.model_set().items() if k in ('core', 'ridge')}
        q = s1_models.walk(d, h, ms)
        tw = common.TwoWay(q.ly, q.key, n=200)
        rc = tw.corr(common.group_ranks(q.p_ridge, q.month), common.group_ranks(q.y_3, q.month))[0]
        self.assertLess(abs(rc), .035)
        d['y_3'] = d.orig
        d['gap'] = d.orig.fillna(0)                                   # plant the answer among the features
        q = s1_models.walk(d, h, ms)
        self.assertGreater(common.TwoWay(q.ly, q.key, n=10).r2(q.y_3.to_numpy(), q.p_ridge.to_numpy())[0], .5)

    def test_bootstrap_sums_and_clustering(self):
        n = 4000
        s, p = rng.integers(0, 6, n), rng.integers(0, 200, n)
        x = rng.normal(size=6)[s] + rng.normal(size=200)[p] + rng.normal(size=n)
        tw = common.TwoWay(s, p, n=1500)
        self.assertAlmostEqual(tw.S(x)[0], x.sum(), places=6)
        self.assertAlmostEqual(tw.corr(x, x ** 2)[0], np.corrcoef(x, x ** 2)[0, 1], places=8)
        w = tw.ws[7][tw.si] * tw.wp[7][tw.pi]
        self.assertAlmostEqual(tw.S(x)[7], (w * x).sum(), places=6)
        self.assertGreater(tw.mean(x)[1:].std(), 5 * x.std() / np.sqrt(n), 'clustered error must be far larger than the row-wise one')


class Season(unittest.TestCase):
    def tearDown(self):
        patch('game_log', REAL_LOG)

    def test_preseason_page_is_older_than_kickoff(self):
        for s in range(2019, 2027):
            x = s3_breakouts.preseason(s)
            self.assertTrue((x.snap < x.kick).all())
            self.assertLessEqual((x.kick - x.snap).dt.days.max(), 10)
            self.assertLess(x[(x.prank <= 60)].key.str.startswith('fp').mean(), .02, 'unmapped names would look like busts')

    def test_breakout_features_do_not_see_the_season(self):
        full = s3_breakouts.features(2023)
        patch('game_log', poisoned_log(s3_breakouts.kickoffs()[2023]))
        bad = s3_breakouts.features(2023)
        for c in [k for k in s3_breakouts.NAMED if k in full] + ['prank', 'best', 'fin1', 'fin2']:
            np.testing.assert_allclose(full[c].to_numpy(float), bad[c].to_numpy(float), err_msg=c, equal_nan=True)
        self.assertGreater((full.pts != bad.pts).mean(), .3)

    def test_blend_inputs_stop_at_week_n(self):
        g = s4_blend.games_table()
        full = s4_blend.blend_rows(g, [2022], weeks=[4]).set_index('gsis_id')
        k = (g.season == 2022) & (g.week > 4)
        g2 = g.copy()
        g2.loc[k, ['pts', 'xpts']] = 99.0
        bad = s4_blend.blend_rows(g2, [2022], weeks=[4]).set_index('gsis_id').reindex(full.index)
        for c in ('ppg', 'xppg', 'xrec', 'prank', 'gp'):
            np.testing.assert_allclose(full[c], bad[c], err_msg=c)
        self.assertGreater((full.ros - bad.ros).abs().mean(), 50)

    def test_next_man_is_named_before_the_absence(self):
        """Usage after the starter's last game must not change who was called the next man."""
        m = s5_backups.base_games()
        m = m[(m.season == 2022) & (m.position == 'RB')]
        ev = s5_backups.spells(m, 'RB', 'rb_share', .5, {})
        self.assertGreater(len(ev), 20)
        for r in ev[ev.game_no == 1].head(12).itertuples():
            z = m.copy()
            k = (z.team == r.team) & (z.week >= r.week)
            z.loc[k, 'rb_share'] = rng.random(k.sum())
            e2 = s5_backups.spells(z[z.team == r.team], 'RB', 'rb_share', .5, {})
            e2 = e2[(e2.first_week == r.week) & (e2.game_no == 1)]
            self.assertEqual((e2.starter.iloc[0], e2.usage2.iloc[0]), (r.starter, r.usage2))


class Privacy(unittest.TestCase):
    def test_results_hold_no_player_level_rows(self):
        names = set(REAL_LOG().name.dropna().unique())
        for p in glob.glob(os.path.join(common.RES, '*.json')):
            t = open(p).read()
            self.assertIsNone(re.search(r'00-00\d{5}', t), p)
            self.assertEqual([n for n in names if len(n) > 8 and n in t], [], p)


if __name__ == '__main__':
    unittest.main()
