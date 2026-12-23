"""Questions 2 and 4 (REAL): what separates good teams from bad ones, and what do active managers gain?

Every team-week is split into parts that add up exactly to the points scored:
  day-1 roster (preseason expert ranks) + outlook of that roster since then (breakouts, injuries, as weekly experts saw them)
  + in-season moves (best line-up of the real roster minus best line-up of the frozen week-1 roster, in expected points)
  + luck against the weekly expectation (consensus line-up, scored minus expected) + own line-up choices (actual minus consensus line-up).
A part's share of the differences between teams = its covariance with the season result divided by the variance of the result; the shares add to 1.
"""
from core import *
import teams as tm, q3_persistence as pe
PART = ['day-1 roster', 'roster outlook since day 1', 'in-season moves', 'scoring luck', 'own line-up choices']


def parts(year, col, short=False):
    """Team-week parts with expectation `col` ('E' = weekly consensus, 'nv' = no-expert average)."""
    info = league_info(year); d = pd.read_parquet(f'{TMP}/pw_{year}.parquet', columns=['lg', 'week', 'fr', 'pid', 'pos', 'score', 'started', 'kout', 'pv', col]); d['cl'] = d.lg.map(info.cluster); d = d[(d.cl.eq('r16') if short else d.cl.ne('r16')) & d.pos.ne(4)].reset_index(drop=True); d[col] = d[col].fillna(.2)
    q = pd.read_parquet(f'{TMP}/rules_{year}.parquet'); q['T'] = q['T'] - q.pk; q['pk'] = 0; tab = d.drop_duplicates(['cl', 'week', 'pid'])[['cl', 'week', 'pid', col, 'kout', 'score']]
    w1 = d.loc[d.week.eq(1), ['lg', 'fr', 'pid', 'pos', 'pv', 'cl']]; fz = pd.concat([w1.assign(week=np.int8(w)) for w in range(1, WEEKS + 1)]).merge(tab, on=['cl', 'week', 'pid'], how='left'); fz['kout'] = fz.kout.isna() | fz.kout.eq(True); fz[col] = fz[col].fillna(.2)
    def best(x, val):
        x = x.sort_values(['lg', 'week', 'fr', 'pos', 'pid'], kind='stable'); off, key = offsets(x); lo, hi, T = rule_arrays(key.lg.to_numpy(), q); v = x[val].to_numpy(float); ok = ~x.kout.to_numpy(bool) if val != 'pv' else np.ones(len(x), bool)
        m = lineup(off, x.pos.to_numpy(), v, ok, np.zeros(len(x), bool), lo, hi, T); return key, seg_sum(off, v, m), seg_sum(off, np.nan_to_num(x.score.to_numpy(float)), m)
    k, ea, fa = best(d, col); k2, ez, fz_ = best(fz, col); k3, pr, _ = best(fz, 'pv'); assert k.equals(k2) and k.equals(k3)
    A = d.assign(a=d.score.fillna(0) * d.started).groupby(['lg', 'week', 'fr']).a.sum().to_numpy(); o = k.copy(); o['A'] = A; o['moves_real'] = fa - fz_
    for n, v in zip(PART, (pr, ez - pr, ea - ez, fa - ea, A - fa)): o[n] = v
    return o


def rescale(s):
    """Preseason ranks overstate the gaps between teams: scale them to predict the season best, the rest belongs to what changed later."""
    b = (s[PART[0]] * s.A).sum() / (s[PART[0]] ** 2).sum(); return s.assign(**{PART[1]: s[PART[1]] + (1 - b) * s[PART[0]], PART[0]: b * s[PART[0]]}), float(b)


def kept():
    """Share of the players of week 13 of 2019 who are on the same team in week 1 of 2020: shows which leagues carry rosters over."""
    x, y = (pd.read_parquet(f'{TMP}/pw_{n}.parquet', columns=['lg', 'week', 'fr', 'pid', 'pos']) for n in (2019, 2020)); x, y = x[x.week.eq(13) & x.pos.ne(4)], y[y.week.eq(1)]; x = x[x.lg.isin(set(y.lg))]
    m = x.merge(y[['lg', 'fr', 'pid']].assign(k=1), on=['lg', 'fr', 'pid'], how='left'); short = m.lg.map(league_info(2020).cluster).eq('r16'); return {n: {'share': m.k[g].notna().mean(), 'leagues': int(m.lg[g].nunique())} for n, g in (('16-man rosters', short), ('deep rosters', ~short))}


def shares(o, ts):
    """Covariance shares of the season differences in points, all-play and head-to-head wins, with a league bootstrap."""
    s = o.groupby(['lg', 'fr'])[PART + ['A']].mean().join(ts[['ap', 'h2h_wins', 'h2h_ties']]); s['w'] = (s.h2h_wins + .5 * s.h2h_ties) / WEEKS; s = s.dropna(); s, b_ = rescale(s - s.groupby(level=0).transform('mean')); c = (s.A * s.ap).sum() / (s.A ** 2).sum()
    lid = pd.factorize(s.index.get_level_values(0))[0]; X = s[PART].to_numpy(); a, ap, w = s.A.to_numpy(), s.ap.to_numpy(), s.w.to_numpy(); nl = lid.max() + 1; rows = {'points': np.c_[X * a[:, None], a * a], 'head-to-head wins': np.c_[c * X * w[:, None], (ap - c * a) * w, (w - ap) * w, w * w]}; out = {}
    W = np.random.default_rng(6).multinomial(nl, np.ones(nl) / nl, 2000)
    for k, names in (('points', PART), ('head-to-head wins', PART + ['points not turned into all-play', 'schedule luck'])):
        g = np.zeros((nl, rows[k].shape[1])); np.add.at(g, lid, rows[k]); f_ = lambda t: t[..., :-1] / t[..., -1:]; b = f_(W @ g); m = f_(g.sum(0)); out[k] = {n: {'share': m[i], 'ci': np.percentile(b[:, i], [2.5, 97.5])} for i, n in enumerate(names)}
    out['sd_between_teams_points_per_week'] = {n: float(s[n].std()) for n in PART + ['A']}; out['preseason_rank_scale'] = b_; out['teams'] = len(s); return out


def origins(year=2020):
    """Share of all started points by how the player last joined the team (trades, waivers, drafts of 2019 and 2020 are on record)."""
    t = r._load('transactions'); t = t[t.type.isin(['BBID_WAIVER', 'FREE_AGENT', 'TRADE']) & t.type_desc.isin(['added', 'traded_for'])]; ev = pd.DataFrame({'lg': t.league_id.astype('int64'), 'fr': pd.to_numeric(t.franchise_id, errors='coerce'), 'pid': pd.to_numeric(t.player_id, errors='coerce'), 'ts': t.timestamp.dt.tz_localize(None).astype('datetime64[ns]'), 'how': np.where(t.type.eq('TRADE'), 'trade', 'pick-up')})
    d = r._load('draft'); n = d.groupby(['league_id', 'year'])['round'].transform(lambda x: pd.to_numeric(x, errors='coerce').max()); ev2 = pd.DataFrame({'lg': d.league_id.astype('int64'), 'fr': pd.to_numeric(d.franchise_id, errors='coerce'), 'pid': pd.to_numeric(d.player_id, errors='coerce'), 'ts': pd.to_datetime(d.timestamp).dt.tz_localize(None).astype('datetime64[ns]'), 'how': np.where(n >= 12, 'startup draft', 'rookie draft')})
    ev = pd.concat([ev, ev2]).dropna(); ev[['fr', 'pid']] = ev[['fr', 'pid']].astype('int64'); ev = ev.sort_values('ts'); kick = pd.Timestamp(tm.KICK[year][0]); info = league_info(year); s = pd.read_parquet(f'{TMP}/pw_{year}.parquet', columns=['lg', 'week', 'fr', 'pid', 'score', 'started']); s = s[s.started & s.lg.map(info.cluster).ne('r16')]
    s['ts'] = (kick + pd.to_timedelta((s.week.astype(int) - 1) * 7 + 3, unit='D')).astype('datetime64[ns]'); s[['lg', 'fr', 'pid']] = s[['lg', 'fr', 'pid']].astype('int64'); m = pd.merge_asof(s.sort_values('ts'), ev.rename(columns={'ts': 'when'}).assign(ts=lambda x: x['when']), on='ts', by=['lg', 'fr', 'pid']); m['how'] = m.how.fillna('held since before the archive'); m['how'] = np.where(m.how.isin(['trade', 'pick-up']), m.how + np.where(m['when'] >= kick, ', this season', ', before the season'), m.how)
    old = set(r.leagues().query('year == 2019').league_id); m['pts'] = m.score.fillna(0); m['new'] = ~m.lg.isin(old); ts = pd.read_parquet(f'{TMP}/ts_{year}.parquet'); m['ap'] = ts.ap.reindex(pd.MultiIndex.from_arrays([m.lg, m.fr])).to_numpy(); f_ = lambda x: (x.groupby('how').pts.sum() / x.pts.sum()).round(4).to_dict()
    late = m[m.week.gt(9)]; return {'all': f_(m), 'leagues with a 2019 record': f_(m[~m.new]), 'leagues new in 2020': f_(m[m.new]), 'weeks 10 to 13': f_(late), 'best quarter of teams': f_(m[m.ap > .62]), 'worst quarter of teams': f_(m[m.ap < .38])}


def activity(o, a, b):
    import statsmodels.api as sm_
    R = {}; mv = o.groupby(['lg', 'fr']).agg(real=('moves_real', 'mean'), exp=('in-season moves', 'mean')); t = b.join(mv, how='inner'); wk = o.groupby(['lg', 'week'])[['moves_real', 'in-season moves']].mean().unstack(); L = o.lg.nunique()
    c = o.moves_real.to_numpy().reshape(-1, WEEKS, TEAMS).mean(2); R['in_season_moves_points_per_week'] = {'real': c.mean(), 'ci': two_way(c), 'expected_by_experts': o['in-season moves'].mean(), 'real_by_week': c.mean(0), 'real_weeks_10_to_13': c[:, 9:].mean()}
    q = t.adds_season.groupby(level=0).rank(pct=True, method='first'); R['by_pick_ups_in_league'] = {n: {'pick_ups': t.adds_season[m].mean(), 'points_per_week_from_moves': t.real[m].mean(), 'expected': t.exp[m].mean(), 'all_play': t.ap[m].mean(), 'preseason_strength': t.pre_z[m].mean()} for n, m in (('least active quarter', q <= .25), ('middle half', (q > .25) & (q <= .75)), ('most active quarter', q > .75))}
    q = t.trades_season; R['by_in_season_trades'] = {n: {'teams': int(m.sum()), 'points_per_week_from_moves': t.real[m].mean(), 'all_play': t.ap[m].mean()} for n, m in (('none', q == 0), ('one or two', (q > 0) & (q < 3)), ('three or more', q >= 3))}
    def ols(d, y, xs):
        d = d[[y] + xs].dropna().astype(float); d = d - d.groupby(level=0).transform('mean'); sd = d[xs].std(); m = sm_.OLS(d[y], d[xs] / sd).fit(cov_type='cluster', cov_kwds={'groups': pd.factorize(d.index.get_level_values(0))[0]}); g = 14 if y.startswith('ap') else 1
        return {'n': len(d), 'r2_within_league': m.rsquared, **{x: {'per_sd': m.params[x] * g, 'ci': (m.conf_int().loc[x] * g).tolist(), 'one_sd': sd[x]} for x in xs}}
    j = b.join(a[['ap', 'weeks_with_add', 'adds_season', 'trades_season', 'trades_pre', 'eff', 'holes']].add_suffix('_19'), how='inner'); j['ladd'], j['ladd_19'] = np.log1p(j.adds_season), np.log1p(j.adds_season_19); b = b.assign(ladd=np.log1p(b.adds_season))
    R['wins_per_14_games_same_season'] = {'unit': 'all-play wins per 14 games for one standard deviation more; league averages removed', 'no controls': ols(j, 'ap', ['ladd', 'trades_season', 'trades_pre']), 'with last year and preseason roster': ols(j, 'ap', ['ladd', 'trades_season', 'trades_pre', 'holes', 'pre_z', 'ap_19'])}
    R['last_years_habits_and_this_years_wins'] = ols(j, 'ap', ['ladd_19', 'trades_season_19', 'trades_pre_19', 'holes_19', 'eff_19', 'pre_z', 'ap_19'])
    # activity in weeks 1 to 4, result in weeks 5 to 13, controls: result so far, strength by experts before the season and after week 4
    x = r._load('transactions'); x = x[x.year.eq(2020)]; x['fr'] = pd.to_numeric(x.franchise_id, errors='coerce'); d_ = x.timestamp.dt.tz_localize(None); e = x[(d_ >= '2020-09-10') & (d_ < '2020-10-08') & x.type.isin(['BBID_WAIVER', 'FREE_AGENT']) & x.type_desc.eq('added')].groupby(['league_id', 'fr']).size(); e2 = x[(d_ >= '2020-09-10') & (d_ < '2020-10-08') & x.type.eq('TRADE')].drop_duplicates(['league_id', 'timestamp', 'fr']).groupby(['league_id', 'fr']).size()
    tw = pd.read_parquet(f'{TMP}/tw_2020.parquet').merge(o[['lg', 'week', 'fr']], on=['lg', 'week', 'fr']); A = tw.A.to_numpy().reshape(-1, TEAMS); tw['ap'] = allplay(A, A).reshape(-1); z = b.copy(); z['ap_early'], z['ap_late'] = tw[tw.week <= 4].groupby(['lg', 'fr']).ap.mean(), tw[tw.week > 4].groupby(['lg', 'fr']).ap.mean(); z['EF4'] = tw[tw.week.eq(4)].set_index(['lg', 'fr']).EF; z = z.dropna(subset=['ap_late'])
    z['add4'] = np.log1p(e.reindex(z.index).fillna(0)); z['tr4'] = e2.reindex(z.index).fillna(0); R['early_activity_later_wins'] = {'only result so far and preseason roster': ols(z, 'ap_late', ['add4', 'tr4', 'ap_early', 'pre_z']), 'also roster strength after week 4': ols(z, 'ap_late', ['add4', 'tr4', 'ap_early', 'pre_z', 'EF4'])}
    return R


def main():
    a, b = pd.read_parquet(f'{TMP}/ts_2019.parquet'), pd.read_parquet(f'{TMP}/ts_2020.parquet'); R = {'_meta': {'evidence': 'REAL', 'seasons': '2020 with weekly consensus; both seasons again with a no-expert expectation', 'interval': '95%, leagues resampled', 'what': __doc__.strip()}}
    o = parts(2020, 'E'); R['decomposition_2020'] = shares(o, b); chk = np.abs(o[PART].sum(axis=1) - o.A).max(); R['_meta']['parts_add_up_error'] = chk
    wk = o.copy(); C_ = PART + ['A']; wk[C_] = wk[C_] - wk.groupby(['lg', 'week'])[C_].transform('mean'); b_ = R['decomposition_2020']['preseason_rank_scale']; wk[PART[1]] += (1 - b_) * wk[PART[0]]; wk[PART[0]] *= b_; rel = {}
    for p in PART[1:]: h = wk.assign(h=wk.week % 2).groupby(['lg', 'fr', 'h'])[p].mean().unstack(); c = h[0].corr(h[1]); rel[p] = {'half_season_r': c, 'full_season_reliability': max(0., 2 * c / (1 + c))}
    R['do_the_parts_repeat_within_the_season'] = rel
    S = {}
    for y, t in ((2019, a), (2020, b)): q = parts(y, 'nv'); R[f'decomposition_no_experts_{y}'] = shares(q, t); m = q.groupby(['lg', 'fr'])[PART + ['A']].mean(); S[y] = rescale(m - m.groupby(level=0).transform('mean'))[0]
    j = S[2019].join(S[2020], lsuffix='_19', rsuffix='_20', how='inner'); R['do_the_parts_repeat_next_year'] = {p: pe.fast_corr(j, p + '_19', p + '_20') for p in PART}
    ty = b.cluster.astype(str) + np.where(b.sf.astype(bool), ' superflex', ' 1QB'); R['decomposition_2020_by_league_type'] = {}
    for g in sorted(ty[b.cluster.ne('r16')].unique()): L_ = set(ty[ty.eq(g)].index.get_level_values(0)); x = shares(o[o.lg.isin(L_)], b); R['decomposition_2020_by_league_type'][g] = {'teams': x['teams'], **{k: {n: v['share'] for n, v in x[k].items()} for k in ('points', 'head-to-head wins')}}
    x = parts(2020, 'E', True); c = x.moves_real.to_numpy().reshape(-1, WEEKS, TEAMS).mean(2); tr = b[b.cluster.eq('r16')]; kp = kept(); R['players_kept_from_week_13_of_2019_to_week_1_of_2020'] = kp; R['keeper_leagues_with_16_man_rosters_2020'] = {'leagues': int(x.lg.nunique()), 'in_season_moves_points_per_week': c.mean(), 'ci': two_way(c), 'weeks_10_to_13': c[:, 9:].mean(), 'pick_ups_per_team': tr.adds_season.mean(), 'decomposition': shares(x, b)}
    R['where_points_come_from_2020'] = origins(); R['activity_2020'] = activity(o, a, b); save('sources', R)
    s = lambda v: json.dumps(json.loads(json.dumps(v, default=lambda q: np.round(np.asarray(q, float), 3).tolist()), parse_float=lambda q: round(float(q), 3)))
    for k in R: print(k, s(R[k]) if k != '_meta' else chk)


if __name__ == '__main__': main()
