"""Leakage and metric tests. Run from the repository root: python3 -m pytest -q research/ffcc-2027/e-models/season/test_season.py   (about 30 seconds, needs the raw data)"""
import glob, os, re, sys
import numpy as np, pandas as pd, pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C


def test_loader_equals_shared_loader():
    duckdb = pytest.importorskip('duckdb')
    a = C._ecr(['dynasty-op'], '2024-08-01', '2024-10-31')
    q = duckdb.connect().sql(f"select id, ecr, sd, scrape_date from '{C.f.DATA}/dp/db_fpecr.parquet' where page_type='dynasty-op' and scrape_date between '2024-08-01' and '2024-10-31'").df()
    k = lambda d, i: d.assign(s=pd.to_datetime(d.scrape_date), i=d[i].astype(str)).sort_values(['s', 'i', 'ecr'])[['i', 'ecr', 'sd']].reset_index(drop=True)
    pd.testing.assert_frame_equal(k(a, 'fp_id'), k(q, 'id'), check_dtype=False)


def test_features_do_not_change_when_the_future_is_deleted():
    import s1_panel as P
    m = [pd.Timestamp('2023-10-01'), pd.Timestamp('2024-04-01')]
    full = P.build('oneqb', months=m)
    label = [c for c in full if c.startswith(('p_', 'end_'))]
    for x in m:
        a = full[full.month == x].drop(columns=label).reset_index(drop=True)
        cut = P.build('oneqb', months=[x], cutoff=a.date.iloc[0])
        b = cut.drop(columns=label).reset_index(drop=True)
        assert len(a) == 200
        pd.testing.assert_frame_equal(a, b)
        assert cut[label].isna().all().all()                       # prices all lie after the signal


def test_price_paid_never_uses_the_snapshot_of_the_signal():
    d = pd.DataFrame({'date': pd.to_datetime(['2024-01-05', '2024-01-12', '2024-01-19', '2024-01-26']), 'key': 'a', 'pos': 'WR', 'ecr': [10.0, 20.0, 30.0, 40.0], 'sd': 1.0, 'team': 'X'})
    d['v1'] = C.value(d.ecr)
    p = C.make_panel(d)
    v = C.value(d.ecr)
    assert np.isclose(p['seen'][2, 0], v[:3].mean()) and np.isclose(p['trade'][0, 0], v[1:4].mean()) and np.isnan(p['trade'][3, 0])


def test_models_train_only_on_outcomes_known_at_the_decision():
    import s1_models as M
    rng, rows = np.random.default_rng(0), []
    for i, m in enumerate(pd.date_range('2019-01-01', periods=40, freq='MS')):
        rows.append(pd.DataFrame({'month': m, 'date': m, 'x': rng.normal(size=30), 'y_12': rng.normal(size=30), 'end_12': m + pd.DateOffset(months=12, days=20)}))
    d, seen = pd.concat(rows, ignore_index=True), []
    def fit(a, y):
        seen.append(a.end_12.max())
        return lambda b: np.zeros((len(b), 1))
    q, _ = M.walk(d, d, 12, {'spy': (fit, 1, 1)})
    first = sorted(q.month.unique())
    assert len(first) == len(seen) and all(s <= t for s, t in zip(seen, first))
    assert first[0] >= pd.Timestamp('2020-12-21')                    # twelve training months plus the holding time


def test_preseason_table_ignores_the_season_it_predicts(monkeypatch):
    import s5_preseason as S
    g = S.log_long()
    g = g[g.season.between(2020, 2023)]
    monkeypatch.setattr(S, 'FIRST', 2021)
    monkeypatch.setattr(S, 'log_long', lambda: g)
    monkeypatch.setattr(S, 'range', lambda a, b: __builtins__['range'](a, min(b, 2024)) if isinstance(__builtins__, dict) else range(a, min(b, 2024)), raising=False)
    a = S.table()
    h = g.copy()
    m = h.season == 2023
    h.loc[m, ['pts', 'x', 'tdl']] = np.random.default_rng(1).normal(size=(m.sum(), 3))
    monkeypatch.setattr(S, 'log_long', lambda: h)
    b = S.table()
    c = ['season', 'key'] + S.FEATS
    pd.testing.assert_frame_equal(a[a.season == 2023][c], b[b.season == 2023][c])
    assert not np.allclose(a[a.season == 2023].ppg.dropna().to_numpy(), b[b.season == 2023].ppg.dropna().to_numpy())


def test_preseason_pages_are_older_than_kickoff():
    from s3_breakouts import preseason
    for s in (2019, 2022, 2025):
        x = preseason(s)
        assert (x.snap < x.kick).all() and x.key.is_unique


def test_same_price_yardstick():
    r = C.same_price_ratio([1000, 1000, 1000, 9000], [500, 1000, 1500, 9000])
    assert np.isclose(r[0], 1.25) and np.isclose(r[1], 1.0) and np.isclose(r[2], .75)      # the player himself never counts


def test_season_t_and_holm_match_reference_libraries():
    from scipy.stats import ttest_1samp
    from statsmodels.stats.multitest import multipletests
    x = np.array([.3, .1, .4, -.05, .2])
    s, t = C.season_t(x), ttest_1samp(x, 0)
    ci = t.confidence_interval()
    assert np.isclose(s['p'], t.pvalue) and np.allclose(s['ci95'], [ci.low, ci.high]) and s['positive'] == 4
    p = [.001, .04, .03, .2, .01]
    assert np.allclose(C.holm_adjust(p), multipletests(p, method='holm')[1])
    assert (C.bh(p, .1) == multipletests(p, alpha=.1, method='fdr_bh')[0]).all()


def test_two_way_bootstrap_centres_on_the_mean():
    rng = np.random.default_rng(2)
    s, p, x = rng.integers(0, 6, 3000), rng.integers(0, 200, 3000), rng.normal(.2, 1, 3000)
    tw = C.TwoWay(s, p)
    e = tw.est(tw.mean(x))
    assert np.isclose(e[0], x.mean()) and e[1] < x.mean() < e[2]


def test_a_signal_that_knows_nothing_finds_nothing():
    import s1_rules as R
    d = R.load('oneqb')
    e = R.excess(d, 12)
    z = R.placebo_effects(d, d.youth.to_numpy(float), np.ones(len(d), bool), e, n=100)
    assert abs(z.mean()) < .03 and z.std() < .12


def test_outcomes_that_are_not_known_yet_are_missing():
    import s6_survival as V
    u = V.seasons()
    for h in (1, 2, 3):
        assert u[u.season + h > 2025][f'y{h}'].isna().all() and u[u.season + h <= 2025][f'y{h}'].notna().all()


def test_results_hold_no_player_ids():
    for p in glob.glob(os.path.join(C.RES, '*.json')):
        s = open(p).read()
        assert not re.search(r'00-00\d{5}', s), p
        assert not re.search(r'"(player|name|fp_id|gsis_id|league_id|franchise_id)"', s), p


def test_exported_formula_gives_the_exported_examples():
    """A plain re-implementation from the text of season_params.json, the way an app would do it."""
    import json, math
    p = json.load(open(os.path.join(C.RES, 'season_params.json')))
    t, g = p['still_useful'], p['value_change']['age_groups']
    for e in t['examples']['rows']:
        lim = g[e['pos']]
        mid, lev, lp = e['age'] - (lim['young_below'] + lim['old_from']) / 2, math.log(e['rank'] / t['useful'][e['pos']]), math.log(e['draft_pick'])
        x = {'mid': mid, 'young': max(lim['young_below'] - e['age'], 0), 'old': max(e['age'] - lim['old_from'], 0), 'lev': lev, 'levmid': lev * mid / 5, 'u_prev': float(e['useful_the_year_before']), 'gps': e['games'] / 17,
             'lpick': lp, 'lpick_y': lp if e['nfl_season'] <= 3 else 0.0, 'new': float(e['nfl_season'] <= 1), 'ppgr': e['ppg_z']}
        for h in ('1y', '2y', '3y'):
            c = t['coefficients'][e['pos']][h]
            assert abs(1 / (1 + math.exp(-(c['intercept'] + sum(c[k] * v for k, v in x.items())))) - e[h]) < 2e-4
