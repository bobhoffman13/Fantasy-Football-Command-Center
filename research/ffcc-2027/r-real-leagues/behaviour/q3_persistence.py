"""Question 3 (REAL, 2019 to 2020, same league and franchise slot): what carries over to the next season? Intervals resample leagues.
Only one pair of seasons exists, so every season-to-season number describes 2019 to 2020, not a law."""
from core import *
LAB = ['top 4', 'middle 4', 'bottom 4']


def boot(d, stat, n=600, seed=3):
    g = [x for _, x in d.groupby(level=0)]; rng = np.random.default_rng(seed); return np.array([stat(pd.concat([g[i] for i in rng.integers(0, len(g), len(g))])) for _ in range(n)])


def fast_corr(d, a, b, n=2000, seed=3):
    """Correlation with a league bootstrap, from per-league sums."""
    x = d[[a, b]].dropna().astype(float); q = pd.DataFrame({'n': 1., 'x': x[a], 'y': x[b], 'xx': x[a] ** 2, 'yy': x[b] ** 2, 'xy': x[a] * x[b]}).groupby(level=0).sum().to_numpy()
    c = lambda s: (s[..., 5] / s[..., 0] - s[..., 1] * s[..., 2] / s[..., 0] ** 2) / np.sqrt((s[..., 3] / s[..., 0] - (s[..., 1] / s[..., 0]) ** 2) * (s[..., 4] / s[..., 0] - (s[..., 2] / s[..., 0]) ** 2))
    w = np.random.default_rng(seed).multinomial(len(q), np.ones(len(q)) / len(q), n); return {'r': float(c(q.sum(0))), 'ci': np.percentile(c(w @ q), [2.5, 97.5]), 'n': len(x), 'leagues': len(q)}


def rank_matrix(rho, n=60000, seed=1):
    """P(finish next year | finish this year) in a 12-team league whose two seasons correlate by rho (normal scores)."""
    rng = np.random.default_rng(seed); x = rng.normal(size=(n, 12)); y = rho * x + np.sqrt(1 - rho ** 2) * rng.normal(size=(n, 12)); a, b = (-x).argsort(1).argsort(1), (-y).argsort(1).argsort(1); m = np.zeros((12, 12)); np.add.at(m, (a.ravel(), b.ravel()), 1); return m / m.sum(1, keepdims=True), np.corrcoef(a.ravel(), b.ravel())[0, 1]


def ahead(j, xs, y='ap_20', n=2000):
    """How well data of 2019 predict all-play of 2020 (standardised, league averages removed, leagues resampled)."""
    z = j[xs + [y]].dropna(); z = z - z.groupby(level=0).transform('mean'); z = z / z.std(); g = pd.factorize(z.index.get_level_values(0))[0]; X, Y = z[xs].to_numpy(), z[y].to_numpy(); k = g.max() + 1
    XX, XY = np.zeros((k, len(xs), len(xs))), np.zeros((k, len(xs))); np.add.at(XX, g, X[:, :, None] * X[:, None, :]); np.add.at(XY, g, X * Y[:, None]); YY = np.bincount(g, Y * Y)
    def fit(w): b = np.linalg.solve(np.tensordot(w, XX, 1), w @ XY); return np.r_[b, b @ (w @ XY) / (w @ YY)]
    m = fit(np.ones(k)); lo, hi = np.percentile([fit(w) for w in np.random.default_rng(5).multinomial(k, np.ones(k) / k, n).astype(float)], [2.5, 97.5], axis=0); return {'r2': m[-1], 'r2_ci': [lo[-1], hi[-1]], 'beta': dict(zip(xs, m)), 'ci': {x: [lo[i], hi[i]] for i, x in enumerate(xs)}}


def main():
    a, b = pd.read_parquet(f'{TMP}/ts_2019.parquet'), pd.read_parquet(f'{TMP}/ts_2020.parquet'); j = a.add_suffix('_19').join(b.add_suffix('_20'), how='inner'); full = j.groupby(level=0).size(); j = j[j.index.get_level_values(0).isin(full.index[full == 12])]
    j['same'] = j.nm_19 == j.nm_20; dyn = j.rs_20.ge(18) & j.cluster_20.ne('r16'); red = j[~dyn]; j = j[dyn]; R = {'_meta': {'evidence': 'REAL', 'pairs': '2019 to 2020, same league and franchise slot', 'teams': len(j), 'leagues': int(j.index.get_level_values(0).nunique()), 'interval': '95%, leagues resampled', 'limit': 'one pair of seasons; 2020 was the Covid year; a franchise may have changed hands'}}
    pairs = {'all-play share': 'ap', 'points per week against the league': 'pf', 'best possible line-up (potential points)': 'H_z', 'head-to-head wins': 'h2h_wins', 'preseason roster strength (expert ranks)': 'pre_z', 'line-up efficiency (points / potential points)': 'eff', 'known holes in the line-up': 'holes',
             'gap to a no-expert rule': 'ngap', 'in-season pick-ups': 'adds_season', 'weeks with a pick-up': 'weeks_with_add', 'in-season trades': 'trades_season', 'off-season trades': 'trades_pre', 'bid money spent': 'bid_spent'}
    R['next_year'] = {k: fast_corr(j, v + '_19', v + '_20') for k, v in pairs.items()}
    R['next_year_by_name'] = {n: {k: fast_corr(j[m], v + '_19', v + '_20') for k, v in pairs.items() if v in ('ap', 'eff', 'holes', 'adds_season', 'trades_season')} for n, m in (('same team name', j.same), ('changed team name', ~j.same))}; R['share_with_changed_name'] = float((~j.same).mean())
    ty = j.cluster_20.astype(str) + np.where(j.sf_20.astype(bool), ' superflex', ' 1QB'); R['next_year_by_league_type'] = {t: {'all_play': fast_corr(j[ty.eq(t)], 'ap_19', 'ap_20'), 'wins': fast_corr(j[ty.eq(t)], 'h2h_wins_19', 'h2h_wins_20')} for t in sorted(ty.unique()) if ty.eq(t).sum() >= 240}
    R['keeper_16_man_check'] = {'teams': len(red), 'all_play': fast_corr(red, 'ap_19', 'ap_20') if len(red) > 60 else None}
    sb = lambda x: 2 * x / (1 + x); W = {}
    for y, t in ((2019, a), (2020, b)):
        t = t[t.cluster.ne('r16')]; t = t - t.groupby(level=0).transform('mean') if False else t.select_dtypes('number') - t.select_dtypes('number').groupby(level=0).transform('mean')
        for k, c in {'all-play share': 'ap', 'best possible line-up (potential points)': 'H', 'line-up efficiency (points / potential points)': 'eff', 'known holes in the line-up': 'holes', 'gap to a no-expert rule': 'ngap', **({'distance to expert consensus (promised points)': 'paper', 'real gain from consensus': 'cgap', 'roster strength by weekly consensus': 'EF'} if y == 2020 else {})}.items():
            z = fast_corr(t, c + '_odd', c + '_even'); W.setdefault(k, {})[y] = {'half_season_r': z['r'], 'full_season_reliability': sb(z['r']) if z['r'] > 0 else 0., 'full_season_reliability_ci': [sb(max(v, 0)) for v in z['ci']]}
    R['same_season_reliability'] = W
    # ---- transitions
    T = {}
    both = pd.concat([a[a.cluster.ne('r16') & a.rs.ge(18)], b[b.cluster.ne('r16') & b.rs.ge(18)]], keys=[19, 20], names=['yr']); both['rk_pre'] = both.groupby(level=[0, 1]).pre.rank(ascending=False, method='first'); uid = pd.factorize(pd.Index(zip(both.index.get_level_values(0), both.index.get_level_values(1))))[0]
    jl = pd.factorize(j.index.get_level_values(0))[0]
    jobs = [(nm, j[c + '_19'], j[c + '_20'], jl) for nm, c in (('all_play', 'rk_ap'), ('record', 'rk_rec'), ('potential_points', 'rk_pot'))] + [('preseason_roster_to_record', both.rk_pre, both.rk_rec, uid), ('preseason_roster_to_potential_points', both.rk_pre, both.rk_pot, uid)]
    for nm, x, y, lid in jobs:
        x, y = x.to_numpy(int) - 1, y.to_numpy(int) - 1; nl = lid.max() + 1; cell = np.zeros((nl, 12, 12)); np.add.at(cell, (lid, x, y), 1); raw = cell.sum(0) / cell.sum(0).sum(1, keepdims=True)
        rk = np.corrcoef(x, y)[0, 1]; grid = np.linspace(0, .95, 39); rr = [rank_matrix(g, 8000)[1] for g in grid]; rho = float(np.interp(rk, rr, grid)); sm = rank_matrix(rho)[0]; ter = lambda m: m.reshape(3, 4, 3, 4).sum((1, 3)) / m.reshape(3, 4, 3, 4).sum((1, 2, 3))[:, None]
        w = np.random.default_rng(5).multinomial(nl, np.ones(nl) / nl, 2000); tb = np.array([ter(np.tensordot(v, cell, 1)) for v in w]); lo, hi = np.percentile(tb, [2.5, 97.5], axis=0); t3 = ter(cell.sum(0)); s3 = ter(sm); e = sm * cell.sum(0).sum(1, keepdims=True)
        T[nm] = {'teams': len(x), 'rank_correlation': rk, 'latent_correlation': rho, 'terciles': {LAB[i]: {LAB[k]: {'p': t3[i, k], 'ci': [lo[i, k], hi[i, k]], 'smooth': s3[i, k]} for k in range(3)} for i in range(3)}, 'top6_next_year': {LAB[i]: float(raw[4 * i:4 * i + 4, :6].sum() / 4) for i in range(3)},
                 'next_finish_given_finish_smooth': sm, 'next_finish_given_finish_raw': raw, 'mean_next_finish': (raw * np.arange(1, 13)).sum(1), 'fit_chi2_per_cell': float(((cell.sum(0) - e) ** 2 / e).mean())}
    R['transitions'] = T
    # ---- what predicts next year's all-play: last year, preseason roster, both
    import statsmodels.api as sm_; z = j[['ap_19', 'pre_z_20', 'ap_20', 'H_z_19']].dropna(); z = (z - z.mean()) / z.std(); P = {}
    for k, c in {'last year all-play': ['ap_19'], 'preseason roster by experts': ['pre_z_20'], 'both': ['ap_19', 'pre_z_20']}.items(): m = sm_.OLS(z.ap_20, sm_.add_constant(z[c])).fit(cov_type='cluster', cov_kwds={'groups': pd.factorize(z.index.get_level_values(0))[0]}); P[k] = {'r2': m.rsquared, 'beta': m.params[c].to_dict(), 'ci': {v: m.conf_int().loc[v].tolist() for v in c}}
    R['predict_next_year_all_play'] = {'n': len(z), **P}
    R['predict_a_full_year_ahead'] = {'what': 'only data of 2019 used for the 2020 season: the case of a pick one season further out', 'results of this year (all-play)': ahead(j, ['ap_19']), 'preseason roster of this year': ahead(j, ['pre_z_19']), 'best possible line-up of this year': ahead(j, ['H_z_19']), 'results and preseason roster': ahead(j, ['ap_19', 'pre_z_19'])}
    # ---- how early does the season tell?
    E = {}
    for wk in (3, 6, 9):
        x = pd.concat([a[a.cluster.ne('r16')], b[b.cluster.ne('r16')]], keys=[19, 20]).reset_index(level=0, drop=True); q = x[f'ap_to{wk}'].groupby([x.sf.index.get_level_values(0), np.repeat([19, 20], [(a.cluster.ne('r16')).sum(), (b.cluster.ne('r16')).sum()])]).rank(ascending=False, method='first').to_numpy()
        fin = x.rk_rec.to_numpy(); E[f'after week {wk}'] = {'r_with_rest_of_season': float(np.corrcoef(x[f'ap_to{wk}'], x[f'ap_after{wk}'])[0, 1]), 'bottom4_now_finish_bottom4': float((fin[q > 8] > 8).mean()), 'top4_now_make_top6': float((fin[q <= 4] <= 6).mean()), 'bottom4_now_make_top6': float((fin[q > 8] <= 6).mean())}
    R['how_early_the_season_tells'] = E
    # ---- draft slot rule of these leagues: bottom six by record, ordered by potential points
    D = r._load('draft'); S = r._load('standings'); S['fr'] = S.franchise_id.astype(int); hit = {}
    for y in (2020, 2021):
        d = D[D.year.eq(y)].copy(); d['rd'], d['pk'], d['fr'] = (pd.to_numeric(d[c], errors='coerce') for c in ('round', 'pick', 'franchise_id')); n = d.groupby('league_id').rd.max(); d = d[d.rd.eq(1) & d.pk.between(1, 6) & d.league_id.map(n).le(6)]
        s = S[S.year.eq(y - 1)].copy(); s['q'] = (s.h2h_wins + .5 * s.h2h_ties + s.points_for / 1e5).groupby(s.league_id).rank(method='first'); s = s[s.q <= 6]; s['pk'] = s.potential_points.groupby(s.league_id).rank(method='first'); s['pkr'] = s.q; m = d.merge(s[['league_id', 'pk', 'fr']], on=['league_id', 'pk'], suffixes=('', '_s')); m2 = d.merge(s[['league_id', 'pkr', 'fr']].rename(columns={'pkr': 'pk'}), on=['league_id', 'pk'], suffixes=('', '_s'))
        hit[y] = {'held_by_potential_points_rule': float((m.fr == m.fr_s).mean()), 'held_by_record_rule': float((m2.fr == m2.fr_s).mean()), 'slots': len(m)}
    R['first_round_slots_1_to_6'] = {**hit, 'note': 'share of slots used by the team the rule gives them to; the rest were mostly traded'}
    save('persistence', R); s = lambda o: json.dumps(json.loads(json.dumps(o, default=lambda v: np.round(np.asarray(v, float), 3).tolist()), parse_float=lambda q: round(float(q), 3)))
    print(R['_meta']); [print(k, s(v)) for k, v in R['next_year'].items()]; print('names', R['share_with_changed_name'], s(R['next_year_by_name'])); print('by_type', s(R['next_year_by_league_type'])); print('keeper16', s(R['keeper_16_man_check'])); [print('within', k, s(v)) for k, v in W.items()]
    for k, v in T.items(): print(k, v['teams'], round(v['rank_correlation'], 3), round(v['latent_correlation'], 3), 'chi2', round(v['fit_chi2_per_cell'], 2), {i: {q: round(z['p'], 3) for q, z in x.items()} for i, x in v['terciles'].items()}, s(v['top6_next_year']), s(v['mean_next_finish']))
    print('ahead', s(R['predict_a_full_year_ahead'])); print(s(R['predict_next_year_all_play'])); print(s(E)); print(s(hit))


if __name__ == '__main__': main()
