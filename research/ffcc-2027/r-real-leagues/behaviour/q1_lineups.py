"""Question 1 (REAL, 2020 with dated consensus; 2019 only for rules that need no consensus): what are line-up decisions worth?

Gain = points of the alternative line-up minus points of the manager's own line-up, same roster, same week, in the league's own scoring.
Wins = all-play inside the league and week with ONLY this team's line-up changed, scaled to a 14-game regular season.
Intervals resample leagues and NFL weeks together, because every league shares the same players and the same Sundays.
"""
from core import *
G = 14


def cube(tw, col):
    """[league, week, team] array."""
    return tw[col].to_numpy(float).reshape(-1, WEEKS, TEAMS)


def split_rel(x):
    """x: [managers, weeks], week means removed. Correlation of odd and even weeks, stepped up to the full season (Spearman-Brown), and the SD of the true manager level."""
    x = x - x.mean(0); a, b = x[:, ::2].mean(1), x[:, 1::2].mean(1); c = np.cov(a, b)[0, 1]; r_ = np.corrcoef(a, b)[0, 1]
    return {'half_season_r': r_, 'season_reliability': 2 * r_ / (1 + r_) if r_ > 0 else 0.0, 'true_sd': float(np.sqrt(max(c, 0))), 'observed_sd': float(x.mean(1).std())}


def variant(tw, name):
    A, X = cube(tw, 'A'), cube(tw, name); L = A.shape[0]
    wa, wx = allplay(A.reshape(-1, TEAMS), A.reshape(-1, TEAMS)).reshape(A.shape), allplay(A.reshape(-1, TEAMS), X.reshape(-1, TEAMS)).reshape(A.shape)
    p, w = X - A, (wx - wa) * G
    mp, mw = p.mean(1).reshape(-1), w.mean(1).reshape(-1); by = p.mean((0, 2))
    o = {'points_per_week': p.mean(), 'points_ci': two_way(p.mean(2)), 'wins_per_14_games': w.mean(), 'wins_ci': two_way(w.mean(2)), 'weeks_with_gain': int((by > 0).sum()), 'weeks': WEEKS,
         'managers': int(mp.size), 'leagues': L, 'one_season_as_it_happened': {'wins_q10_q50_q90': np.percentile(mw, [10, 50, 90]), 'share_gaining_over_half_a_win': (mw > .5).mean(), 'share_losing_or_nothing': (mw <= 0).mean(), 'share_losing_over_half_a_win': (mw < -.5).mean()}}
    if name + '_n' in tw: o['changed_starters_per_week'] = tw[name + '_n'].mean()
    rel = split_rel(p.transpose(0, 2, 1).reshape(-1, WEEKS)); o['manager_differences_points'] = rel
    slope = w.mean() / p.mean() if abs(p.mean()) > .3 else np.polyfit(p.reshape(-1), w.reshape(-1), 1)[0]
    if rel['true_sd'] > 0:                                    # what a manager could EXPECT, luck of one season removed (normal spread around the mean)
        from scipy.stats import norm
        o['expected_long_run'] = {'share_gaining_over_half_a_win': float(1 - norm.cdf((.5 / slope - p.mean()) / rel['true_sd'])), 'share_gaining_nothing': float(norm.cdf((0 - p.mean()) / rel['true_sd'])), 'wins_q10_q50_q90': [(p.mean() + z * rel['true_sd']) * slope for z in (-1.2816, 0, 1.2816)]}
    return o


def sunday_extra(pw, tw, cur, n_rep=1):
    """2020 has only the Thursday-night ranks. What would Sunday-morning ranks add? Real 2020 rosters, described by position and Thursday rank, are filled with
    the players who held those ranks in a random week of 2021 to 2025; both line-ups know the final injury report."""
    import build as b
    h = pd.read_parquet('/tmp/weekly/fp_weekly_history.parquet', columns=['commit_utc', 'fantasypros_id', 'pos', 'page_pos', 'ecr', 'rank']); h['et'] = pd.to_datetime(h.commit_utc, utc=True).dt.tz_convert('America/New_York')
    g = f.games(); g = g[(g.game_type == 'REG') & g.season.between(2021, 2025)]; out = []
    for (s, w), x in g.groupby(['season', 'week']):
        cut = pd.Timestamp(x.gameday[x.gameday.dt.dayofweek.eq(6)].min()).tz_localize('America/New_York') + pd.Timedelta(hours=12, minutes=55); y = h[(h.et <= cut) & (h.et > cut - pd.Timedelta(hours=40))]
        if len(y): y = y[y.et == y.et.max()]; y = y[y.page_pos.str.upper().eq(y.pos)] if y.page_pos.str.upper().eq(y.pos).any() else y; out.append(y.assign(season=s, week=w))
    sun = pd.concat(out); sun['fp_id'] = sun.fantasypros_id.astype(str); sun['ecr'] = pd.to_numeric(sun.ecr, errors='coerce').fillna(pd.to_numeric(sun['rank'], errors='coerce'))
    sun = sun.dropna(subset=['ecr']).sort_values(['season', 'week', 'pos', 'ecr']).drop_duplicates(['season', 'week', 'pos', 'fp_id']); sun['sr'] = sun.groupby(['season', 'week', 'pos']).cumcount() + 1
    t = weekly_pages(2021, 2025).merge(sun[['season', 'week', 'fp_id', 'pos', 'sr']].rename(columns={'pos': 'pg'}), on=['season', 'week', 'fp_id', 'pg'], how='left'); t['gsis_id'] = t.fp_id.map(f.fp_to_gsis())
    k = pd.concat([b.nfl_week(y).assign(season=y) for y in range(2021, 2026)]); t = t.merge(k, on=['season', 'week', 'gsis_id'], how='left').merge(b.points(2021, 2025).drop(columns='position'), on=['season', 'week', 'gsis_id'], how='left')
    t['out'] = (t.gameday.isna() | t.report_status.isin(['Out', 'Doubtful']) | t.status.isin(OUT_STATUS)) & t['std'].isna()
    t['thu'] = t.gameday <= t.snap                        # already played when the Thursday page was saved
    wk = t.groupby(['season', 'week']).sr.apply(lambda x: x.notna().mean()); wk = wk[wk > .5].index; t = t[t.set_index(['season', 'week']).index.isin(wk)]
    code = {k_: i for i, k_ in enumerate(wk)}; t['wk'] = [code[k_] for k_ in zip(t.season, t.week)]
    P = 150; t['ina'] = t.status.eq('INA'); tab = np.full((len(wk), 4, P + 1, 7), np.nan)          # points std, points tep, thursday rank, sunday rank, out, played thursday, inactive
    t = t[t.prank <= P]; ix = (t.wk.to_numpy(), t.pg.map(PC).to_numpy(), t.prank.to_numpy()); inc = t[['std', 'tep']].fillna(0).to_numpy()
    for j, v in enumerate((inc[:, 0], inc[:, 1], t.prank, t.sr.fillna(999), t.out, t.thu, t.ina)): tab[ix + (np.full(len(t), j),)] = np.asarray(v, float)
    d = pw[pw['rank'].notna() & (pw['rank'] <= P) & pw.pos.lt(4)].sort_values(['lg', 'week', 'fr', 'pos', 'pid'], kind='stable'); d = d[d.lg.map(league_info(2020).cluster).ne('r16')]
    off, key = offsets(d); lo, hi, T = rule_arrays(key.lg.to_numpy(), pd.read_parquet(f'{TMP}/rules_2020.parquet')); rng = np.random.default_rng(3); pos = d.pos.to_numpy(); rk = d['rank'].to_numpy(int); tep = np.repeat(key.lg.map(league_info(2020).cluster).eq('tep').to_numpy(), np.diff(off))
    C = {c: np.vstack([cur[c][p][:P] for p in POS[:4]]) for c in ('std', 'tep')}; res = []
    for _ in range(n_rep):
        w = np.repeat(rng.integers(0, len(wk), len(off) - 1), np.diff(off)); z = tab[w, pos, rk]; pts = np.where(tep, z[:, 1], z[:, 0]); ok = np.isfinite(z[:, 2]) & (z[:, 4] == 0) & (z[:, 5] == 0); none = np.zeros(len(d), bool)
        val = lambda q: np.where(tep, C['tep'][pos, np.clip(np.nan_to_num(q, nan=P), 1, P).astype(int) - 1], C['std'][pos, np.clip(np.nan_to_num(q, nan=P), 1, P).astype(int) - 1]) - 1e-4 * np.nan_to_num(q, nan=999)
        a = seg_sum(off, np.nan_to_num(pts), lineup(off, pos, val(z[:, 2]), ok, none, lo, hi, T)); s = seg_sum(off, np.nan_to_num(pts), lineup(off, pos, val(z[:, 3]), ok, none, lo, hi, T)); ply = z[:, 6] == 0; i_ = seg_sum(off, np.nan_to_num(pts), lineup(off, pos, val(z[:, 3]), ok & ply, none, lo, hi, T)); res.append(pd.DataFrame({'wk': w[off[:-1]], 'd': s - a, 'i': i_ - a}))
    r_ = pd.concat(res); m = r_.groupby('wk').d.mean(); mi = r_.groupby('wk').i.mean(); bi = np.random.default_rng(1).choice(mi.to_numpy(), (4000, len(mi))).mean(1); ssn = m.groupby([wk[i][0] for i in m.index]).mean(); bs = np.random.default_rng(1).choice(m.to_numpy(), (4000, len(m))).mean(1)
    return {'points_per_week': m.mean(), 'ci_weeks': few(bs, m.mean(), len(m)), 'nfl_weeks': len(m), 'by_season': ssn.to_dict(), 'seasons_positive': int((ssn > 0).sum()), 'roster_weeks': len(r_), 'with_inactives_removed_too': {'points_per_week': mi.mean(), 'ci_weeks': few(bi, mi.mean(), len(mi))}}


def flex_page_check(pw):
    """Same test without any rank-to-points curve: the experts' own cross-position pages (flex page in weeks 1 to 5, superflex page from week 6),
    in leagues without a tight-end premium. Superflex leagues only from week 6, when the superflex page starts."""
    import duckdb
    e = duckdb.connect().sql(f"""select id fp, ecr, page_type, scrape_date from '{f.DATA}/dp/db_fpecr.parquet' where ((page_type='weekly-offense' and ecr_type='wo') or page_type='weekly-op') and scrape_date between '2020-09-09' and '2020-12-04'""").df()
    snap = weekly_pages(2020, 2020)[['week', 'snap']].drop_duplicates(); e['snap'] = pd.to_datetime(e.scrape_date); e = e.merge(snap, on='snap'); e = e[e.week <= WEEKS].sort_values('ecr').drop_duplicates(['week', 'fp']); info = league_info(2020)
    d = pw[pw.lg.map(info.cluster).eq('std') & ((pw.week >= 6) | ~pw.lg.map(info.sf).astype(bool))].copy(); ids = r._ids(); fp = ids.assign(pid=pd.to_numeric(ids.mfl_id, errors='coerce')).dropna(subset=['pid']).drop_duplicates('pid').set_index('pid').fp_id
    d['fp'] = d.pid.map(fp); d = d.merge(e[['week', 'fp', 'ecr']], on=['week', 'fp'], how='left').sort_values(['lg', 'week', 'fr', 'pos', 'pid'], kind='stable'); v = np.where(d.ecr.notna(), 1000 - d.ecr.fillna(0), np.where(d.pos.eq(0) & (d.week < 6), 1000 - d['rank'].fillna(300), 1.)) + .01 * d.started
    off, key = offsets(d); lo, hi, T = rule_arrays(key.lg.to_numpy(), pd.read_parquet(f'{TMP}/rules_2020.parquet')); st, k, lk = d.started.to_numpy(), d.kout.to_numpy(bool), d.locked.to_numpy(bool); sc = np.nan_to_num(d.score.to_numpy(float)); fo = st & lk
    x = seg_sum(off, sc, lineup(off, d.pos.to_numpy(), v, (~k & ~lk) | fo, fo, lo, hi, T)) - seg_sum(off, sc, st); cv = pd.read_parquet(f'{TMP}/tw_2020.parquet', columns=['lg', 'week', 'fr', 'fri', 'A']).merge(key, on=['lg', 'week', 'fr']); w = pd.Series(x).groupby(key.week.to_numpy()).mean()
    return {'points_per_week': x.mean(), 'same_team_weeks_with_the_curve': (cv.fri - cv.A).mean(), 'team_weeks': len(x), 'by_week_sd': float(w.std())}


def coverage(n=1000):
    """How often a 95% interval holds the truth in made-up data: 80 leagues, 13 shared weeks (SYNTHETIC)."""
    rng = np.random.default_rng(1); hit = np.zeros(2)
    for i in range(n):
        m = .5 + rng.normal(0, 1.5, WEEKS)[None] + rng.normal(0, 2, (80, WEEKS))
        for j, p in enumerate((True, False)): lo, hi = two_way(m, 400, i, p); hit[j] += lo <= .5 <= hi
    return {'plain bootstrap': hit[0] / n, 'widened for few weeks (used here)': hit[1] / n}


def main():
    t20, t19 = pd.read_parquet(f'{TMP}/tw_2020.parquet'), pd.read_parquet(f'{TMP}/tw_2019.parquet'); pw = pd.read_parquet(f'{TMP}/pw_2020.parquet')
    for t in (t19, t20): assert (t.fr.to_numpy().reshape(-1, WEEKS, TEAMS) == t.fr.to_numpy().reshape(-1, WEEKS, TEAMS)[:, :1]).all()
    R = {'_meta': {'evidence': 'REAL', 'seasons': '2020 for consensus, 2019 as a second season for rules without experts', 'scoring': "each league's own (full PPR, 6-point passing touchdowns, most with +1 per tight-end catch)",
                   'consensus': 'FantasyPros weekly ranks as saved on Thursday night (Saturday night in week 6); players of games already played are locked to the manager\'s own choice', 'interval': '95%, leagues and NFL weeks resampled together',
                   'variants': {'thu': 'Thursday ranks only', 'fri': 'MAIN: Thursday ranks plus final injury report, reserve lists and byes (what is known on Sunday morning)', 'sun': 'the same plus the inactives announced 90 minutes before each kickoff', 'free': 'like fri but Thursday-night players also chosen by rank',
                                'hole': "manager's own line-up, only starters known to be out on Sunday morning replaced", 'holed': 'the same, official inactives (90 minutes before kickoff) replaced too', 'nfri': 'no experts: preseason rank worth 5 games plus own average so far', 'pre': 'preseason rank only', 'H': 'perfect hindsight'}}}
    R['2020'] = {v: variant(t20, v) for v in ('thu', 'fri', 'sun', 'free', 'hole', 'holed', 'nfri', 'pre', 'H')}; R['2019'] = {v: variant(t19, v) for v in ('nhole', 'nfri', 'pre', 'H')}
    A = cube(t20, 'A'); Fr = cube(t20, 'fri'); pap = cube(t20, 'EF') - cube(t20, 'EA'); g = Fr - A
    R['actual_points_per_week'] = {'2020': A.mean(), '2019': cube(t19, 'A').mean()}
    # --- paper gain against real gain
    x, y = pap.reshape(-1), g.reshape(-1); edges = [-1e9, .5, 2, 4, 7, 12, 1e9]; bins = {}
    for a, b_ in zip(edges[:-1], edges[1:]):
        m = (pap > a) & (pap <= b_); cnt = m.sum(2).sum(0); tot = np.where(m, g, 0).sum(2)
        W = np.random.default_rng(2).multinomial(WEEKS, np.ones(WEEKS) / WEEKS, 2000); bs = (W @ np.where(m, g, 0).sum((0, 2))) / np.maximum(W @ m.sum((0, 2)), 1)
        bins[f'{max(a,0):g} to {b_:g}' if b_ < 1e8 else f'over {a:g}'] = {'share_of_team_weeks': m.mean(), 'promised': pap[m].mean(), 'real': g[m].mean(), 'real_ci_weeks': few(bs, g[m].mean(), WEEKS)}
    wsl = [np.polyfit(np.delete(pap, w, 1).reshape(-1), np.delete(g, w, 1).reshape(-1), 1)[0] for w in range(WEEKS)]; sl = np.polyfit(x, y, 1); se = np.std(wsl) * np.sqrt(WEEKS - 1)
    R['paper_vs_real'] = {'promised_points_per_week': pap.mean(), 'real_points_per_week': g.mean(), 'slope': sl[0], 'slope_ci_week_jackknife': [sl[0] - 2.18 * se, sl[0] + 2.18 * se], 'intercept': sl[1], 'by_size_of_promise': bins}
    # --- the same without the holes: pure start/sit between players who can play
    pure = cube(t20, 'fri') - cube(t20, 'hole'); R['pure_start_sit_vs_manager'] = {'points_per_week': pure.mean(), 'ci': two_way(pure.mean(2)), 'note': 'consensus line-up minus the manager\'s line-up after its known holes are filled'}
    pp, pr = cube(t20, 'EF') - cube(t20, 'EH'), pure; bins = {}
    for a, b_ in zip([0, 1, 3, 5, 8], [1, 3, 5, 8, 1e9]):
        m = (pp > a) & (pp <= b_); W = np.random.default_rng(2).multinomial(WEEKS, np.ones(WEEKS) / WEEKS, 2000); bs = (W @ np.where(m, pr, 0).sum((0, 2))) / np.maximum(W @ m.sum((0, 2)), 1); bins[f'{a:g} to {b_:g}' if b_ < 1e8 else f'over {a:g}'] = {'share_of_team_weeks': m.mean(), 'promised': pp[m].mean(), 'real': pr[m].mean(), 'real_ci_weeks': few(bs, pr[m].mean(), WEEKS)}
    # where does the real gain come from? 'hole' = a starter who was out by the final report (whether or not he then played), on bye, on reserve, or an empty slot: all known in advance
    kh = pw[pw.started & pw.kout.astype(bool)].groupby(['lg', 'week', 'fr']).size().reindex(pd.MultiIndex.from_frame(t20[['lg', 'week', 'fr']])).fillna(0).to_numpy(); hl = cube(t20.assign(kh=kh + t20['empty'].to_numpy()), 'kh') > 0; p2, g2, g3 = cube(t20, 'EF') - cube(t20, 'EA'), cube(t20, 'fri') - cube(t20, 'A'), cube(t20, 'sun') - cube(t20, 'A'); W = np.random.default_rng(2).multinomial(WEEKS, np.ones(WEEKS) / WEEKS, 2000)
    def part(m): return {'share_of_team_weeks': m.mean(), 'team_weeks': int(m.sum()), 'promised': p2[m].mean(), 'real': g2[m].mean(), 'real_ci_weeks': few((W @ np.where(m, g2, 0).sum((0, 2))) / np.maximum(W @ m.sum((0, 2)), 1), g2[m].mean(), WEEKS), 'real_when_inactives_are_removed_too': g3[m].mean()}
    R['_meta']['interval_coverage_in_simulation'] = coverage(); R['gain_by_known_hole'] = {'known hole': part(hl), 'no known hole': part(~hl), **{f'{n}, by promise': {f'{a:g} to {b_:g}' if b_ < 1e8 else f'over {a:g}': part(m & (p2 > a) & (p2 <= b_)) for a, b_ in zip(c[:-1], c[1:])} for n, m, c in (('known hole', hl, [0, 6, 12, 1e9]), ('no known hole', ~hl, [0, 2, 4, 7, 12, 1e9]))}}
    R['pure_start_sit_vs_manager']['by_size_of_promise'] = bins; R['check_experts_own_flex_pages'] = flex_page_check(pw)
    # --- typical, good, careless: groups formed on one half of the season, gain measured on the other half
    P2, S2, D2 = pap.transpose(0, 2, 1).reshape(-1, WEEKS), None, cube(t20, 'dnp_known').transpose(0, 2, 1).reshape(-1, WEEKS)
    ap = allplay(A.reshape(-1, TEAMS), A.reshape(-1, TEAMS)).reshape(A.shape); AP = ap.transpose(0, 2, 1).reshape(-1, WEEKS); lgid = np.repeat(np.arange(A.shape[0]), TEAMS)
    wv = {v: (allplay(A.reshape(-1, TEAMS), cube(t20, v).reshape(-1, TEAMS)).reshape(A.shape) - ap).transpose(0, 2, 1).reshape(-1, WEEKS) * G for v in ('fri', 'sun', 'hole')}; pv = {v: (cube(t20, v) - A).transpose(0, 2, 1).reshape(-1, WEEKS) for v in ('fri', 'sun', 'hole')}
    def groups(score, labels, cuts):
        o = {}
        for lab, (a, b_) in zip(labels, cuts):
            acc = {f'{v}_{k}': [] for v in wv for k in ('points', 'wins')}; n = 0
            for h in (0, 1):
                s = score[:, h::2].mean(1); q = pd.Series(s).rank(pct=True, method='first').to_numpy(); m = (q > a) & (q <= b_); n += m.sum()
                for v in wv: acc[f'{v}_points'].append(pv[v][m][:, 1 - h::2].reshape(m.sum(), -1)); acc[f'{v}_wins'].append(wv[v][m][:, 1 - h::2].reshape(m.sum(), -1))
            o[lab] = {'manager_halves': int(n), **{k: np.mean([z.mean() for z in v]) for k, v in acc.items()}}
            wk = np.concatenate([z.mean(0) for z in acc['fri_wins']]); bs = np.random.default_rng(4).choice(wk, (4000, len(wk))).mean(1); o[lab]['fri_wins_ci_weeks'] = few(bs, wk.mean(), len(wk))
        return o
    R['by_team_strength_other_half'] = groups(AP, ['weakest quarter', 'middle half', 'strongest quarter'], [(0, .25), (.25, .75), (.75, 1)])
    R['by_distance_to_consensus_other_half'] = groups(P2, ['closest quarter', 'middle half', 'farthest quarter', 'farthest tenth'], [(0, .25), (.25, .75), (.75, 1), (.9, 1)])
    R['by_known_holes_other_half'] = groups(D2 + 1e-9 * np.arange(len(D2))[:, None], ['most careful half', 'most careless tenth'], [(0, .5), (.9, 1)])
    # --- league types
    R['by_league_type_fri_points'] = {f'{c}, {"superflex" if s else "1QB"}': {'points': (z.fri - z.A).mean(), 'ci': two_way((cube(z, 'fri') - cube(z, 'A')).mean(2)), 'sun_points': (z.sun - z.A).mean(), 'leagues': int(z.lg.nunique())} for (c, s), z in t20.groupby(['cluster', 'sf'])}
    # --- starters who did not play
    Z = {}
    for y, t in ((2019, t19), (2020, t20)):
        q = pd.read_parquet(f'{TMP}/pw_{y}.parquet', columns=['why', 'started', 'pos', 'kout', 'score', 'lg', 'fr']); s = q[q.started & q.pos.ne(4)]; m = s.score.isna(); per = t.groupby(['lg', 'fr']).agg(d=('dnp', 'sum'), k=('dnp_known', 'sum')); srt = np.sort(per.k.to_numpy())[::-1]
        Z[y] = {'starts': len(s), 'share_of_starts': m.mean(), 'team_weeks_with_one': (t.dnp > 0).mean(), 'per_team_and_14_weeks': t.dnp.mean() * G, 'known_on_sunday_morning_per_14_weeks': t.dnp_known.mean() * G, 'reasons': (s.why[m].value_counts() / m.sum()).to_dict(), 'share_known_on_sunday_morning': (m & s.kout).sum() / m.sum(),
                'managers_with_none_known': (per.k == 0).mean(), 'worst_tenth_makes_share': srt[:len(srt) // 10].sum() / srt.sum(), 'cost_points_per_mistake_known': ((t.hole if y == 2020 else t.nhole) - t.A).sum() / t.dnp_known.sum(), 'empty_slots_per_14_weeks': t['empty'].mean() * G}
    R['starters_who_did_not_play'] = Z
    import build as b
    cur, _ = b.rank_curves(); R['sunday_ranks_instead_of_thursday'] = sunday_extra(pw, t20, cur)
    # --- numbers the title simulation needs
    for y, t in ((2019, t19), (2020, t20)):
        a = cube(t, 'A'); a = (a - a.mean(2, keepdims=True)).transpose(0, 2, 1).reshape(-1, WEEKS); rl = split_rel(a); R[f'team_scores_{y}'] = {'true_sd_of_team_level': rl['true_sd'], 'weekly_sd_around_team_level': float(np.sqrt(a.var(1, ddof=1).mean())), 'observed_sd_of_season_mean': rl['observed_sd']}
    save('lineups', R)
    for v in R['2020']: z = R['2020'][v]; print(v, round(z['points_per_week'], 2), z['points_ci'], 'wins', round(z['wins_per_14_games'], 3), z['wins_ci'], '| season>half', round(z['one_season_as_it_happened']['share_gaining_over_half_a_win'], 3), '<=0', round(z['one_season_as_it_happened']['share_losing_or_nothing'], 3), '| true sd', round(z['manager_differences_points']['true_sd'], 2), 'rel', round(z['manager_differences_points']['season_reliability'], 2), {k: np.round(q, 3).tolist() for k, q in z.get('expected_long_run', {}).items()})
    for v in R['2019']: z = R['2019'][v]; print('2019', v, round(z['points_per_week'], 2), z['points_ci'], 'wins', round(z['wins_per_14_games'], 3), z['wins_ci'])
    for k in ('paper_vs_real', 'gain_by_known_hole', 'pure_start_sit_vs_manager', 'check_experts_own_flex_pages', 'by_team_strength_other_half', 'by_distance_to_consensus_other_half', 'by_known_holes_other_half', 'by_league_type_fri_points', 'starters_who_did_not_play', 'sunday_ranks_instead_of_thursday', 'team_scores_2019', 'team_scores_2020'): print(k, json.dumps(json.loads(json.dumps(R[k], default=lambda o: np.round(np.asarray(o, float), 3).tolist()), parse_float=lambda s: round(float(s), 3))))


if __name__ == '__main__': main()
