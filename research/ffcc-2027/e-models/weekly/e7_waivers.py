"""E7 (REAL): which free agents become startable within four weeks, who sees it first, and how often is a claim right?

Decision   Wednesday morning after week t (t = 1..13). Available = rostered in fewer than CUT percent of public leagues on the
           Sunday BEFORE week t's games (real ownership from the dated expert file), so the breakout game itself is a surprise.
Useful     half-PPR points per team game over weeks t+1..t+4 (a missed game counts 0) reach the line of the last regular starter
           in a 12-team league: consensus QB18, RB30, WR42, TE12.
Sources    last game's points; last game's usage (expected points); a logistic model and LightGBM on all early signals;
           experts' weekly ranks on that same Wednesday morning; experts plus signals.
Test       2022-2026, each season from earlier ones (first season with ownership: 2021).
"""
import json, time
import numpy as np
import pandas as pd
import lightgbm as lgb
import build_panel as b
import ffdata as f
import harness as H

CUT = 40.0
SIG = ['pts', 'xfp', 'snap', 'target_share', 'cshare', 'b_xfp2', 'b_xfp8', 'b_pts8', 'b_snap4', 'd_snap', 'd_xfp', 'd_share', 'prior', 'opening', 'mate_gap', 'age', 'exp', 'lpick', 'owned', 'played_t', 't']
RANKLINE = {'QB': 18, 'RB': 30, 'WR': 42, 'TE': 12}


def lines():
    p = json.loads((H.HERE.parents[1] / 'shared' / 'params' / 'weekly_dist.json').read_text())['pos']
    return {k: p[k]['pointsByWeeklyRank'][r - 1] for k, r in RANKLINE.items()}


def table(raw=None):
    raw = pd.read_pickle(f'{H.WORK}/raw.pkl') if raw is None else raw
    h = b.game_history(raw)
    g = raw['games']; L = lines()
    fp = pd.read_parquet(f'{H.WORK}/fp_weekly_history.parquet')          # dated expert file with ownership, never written to the repository
    fp['gsis_id'] = fp.fantasypros_id.map(f.fp_to_gsis()); fp = fp.dropna(subset=['gsis_id'])
    snaps = np.array(sorted(fp.commit_utc.unique()))
    kick = g[g.season >= 2021].groupby(['season', 'week']).kick.agg(['min', 'max'])
    team_weeks = pd.concat([g[['season', 'week', c]].rename(columns={c: 'team'}) for c in ('home_team', 'away_team')])
    tw = {k: set(v) for k, v in team_weeks.groupby(['season', 'team']).week}
    pts = h[h.season >= 2021].set_index(['gsis_id', 'season', 'week']).pts.to_dict()
    # his level BEFORE week t, strictly earlier games
    pa = b.player_asof(h)
    hh = b.asof(h[h.season >= 2021].reset_index(drop=True), pa[['gsis_id', 'k', 'ew2_xfp', 'ew8_xfp', 'ew8_pts', 'ew4_snap', 'ew4_tshare', 'ew4_cshare']], 'gsis_id', ['ew2_xfp', 'ew8_xfp', 'ew8_pts', 'ew4_snap', 'ew4_tshare', 'ew4_cshare'])
    pr = H.load()[['gsis_id', 'season', 'pos', 'prior']].drop_duplicates(['gsis_id', 'season'])
    bio = raw['players'].set_index('gsis_id'); ros = raw['ros']
    own_hist = fp[['gsis_id', 'commit_utc', 'player_owned_avg']].dropna().sort_values('commit_utc')
    rows = []
    for (s, t), k in kick.iterrows():
        if t > 13 or (s, t + 1) not in kick.index or (s == 2026 and t > 11):
            continue
        lo, hi = k['max'].tz_convert('UTC') + pd.Timedelta(hours=12), kick.loc[(s, t + 1), 'min'].tz_convert('UTC') - pd.Timedelta(hours=3)
        c = snaps[(snaps >= lo) & (snaps <= hi)]
        first = g[(g.season == s) & (g.week == t)].kick
        sunday = first[first.dt.dayofweek == 6].min()
        o = own_hist[(own_hist.commit_utc < sunday.tz_convert('UTC')) & (own_hist.commit_utc >= sunday.tz_convert('UTC') - pd.Timedelta(days=60 if t > 1 else 12))]
        if len(c) == 0 or o.empty:
            continue
        own = o.drop_duplicates('gsis_id', keep='last').set_index('gsis_id').player_owned_avg
        e = fp[fp.commit_utc == c.min()].sort_values('ecr').drop_duplicates('gsis_id').set_index('gsis_id')
        e['prank'] = e.groupby('pos').ecr.rank(method='first')
        ln = {p: e.r2p_pts[(e.pos == p) & (e.prank == RANKLINE[p])].mean() for p in H.POS}
        x = hh[(hh.season == s) & (hh.week == t)].set_index('gsis_id')
        u = pd.DataFrame(index=x.index.union(e.index).unique())
        u['pos'] = x.position.reindex(u.index).fillna(e.pos.reindex(u.index)); u['team'] = x.team.reindex(u.index).fillna(b.fixt(e.team).reindex(u.index))
        u = u[u.pos.isin(H.POS)]
        u['owned'] = own.reindex(u.index)
        r = ros[(ros.season == s) & (ros.week == t)].drop_duplicates('gsis_id').set_index('gsis_id').ros_rank.reindex(u.index)
        hidden = u.owned.isna() & (r <= u.pos.map({'QB': 24, 'RB': 60, 'WR': 72, 'TE': 18}))     # on bye or hurt and unlisted: ownership unknown, surely rostered
        u = u[~hidden]; u['owned'] = u.owned.fillna(0)
        u = u[u.owned < CUT]
        nxt = g[(g.season == s) & (g.week == t + 1)].kick; nxt = nxt[nxt.dt.dayofweek == 6].min().tz_convert('UTC')
        o2 = own_hist[(own_hist.commit_utc < nxt) & (own_hist.commit_utc > c.min())].drop_duplicates('gsis_id', keep='last').set_index('gsis_id').player_owned_avg
        u['own_wed'], u['own_next'] = e.player_owned_avg.reindex(u.index).fillna(u.owned), o2.reindex(u.index)
        u['snap_hours'] = (c.min() - k['max'].tz_convert('UTC')).total_seconds() / 3600
        for c_ in ('pts', 'xfp', 'snap', 'target_share', 'cshare'):
            u[c_] = x[c_].reindex(u.index).fillna(0)
        u['b_xfp2'], u['b_xfp8'], u['b_pts8'], u['b_snap4'] = (x[c_].reindex(u.index).fillna(0) for c_ in ('ew2_xfp', 'ew8_xfp', 'ew8_pts', 'ew4_snap'))
        u['played_t'] = u.index.isin(x.index).astype(int)
        u['d_snap'], u['d_xfp'] = u.snap - u.b_snap4, u.xfp - u.b_xfp8
        u['d_share'] = (u.target_share + u.cshare) - (x.ew4_tshare + x.ew4_cshare).reindex(u.index).fillna(0)
        # opening: the best teammate at the position missed week t or left early
        full = x[['team', 'position', 'ew8_xfp', 'ew4_snap', 'snap']].copy()
        roster = pa[(pa.k < s * 100 + t) & (pa.season == s)].drop_duplicates('gsis_id', keep='last')
        roster = roster[roster.k >= s * 100 + t - 4].set_index('gsis_id'); roster['position'] = h.drop_duplicates('gsis_id', keep='last').set_index('gsis_id').position.reindex(roster.index)
        roster['now'] = x.snap.reindex(roster.index).fillna(0)
        roster['down'] = roster.ew8_xfp.where((roster.now < 0.5 * roster.ew4_snap) & (roster.ew4_snap > .35), 0.0)
        bye = roster.team.map(lambda q: t not in tw.get((s, q), set())); roster.loc[bye, 'down'] = 0
        dn = roster.groupby(['team', 'position']).down.max()
        u['opening'] = [dn.get((a, p), 0.0) if u.index[i] not in roster.index or roster.down.get(u.index[i], 0) == 0 else 0.0 for i, (a, p) in enumerate(zip(u.team, u.pos))]
        top = roster.groupby(['team', 'position']).ew8_xfp.max()
        u['mate_gap'] = [top.get((a, p), 0.0) for a, p in zip(u.team, u.pos)] - u.b_xfp8
        q = pr[pr.season == s].set_index('gsis_id').prior
        u['prior'] = q.reindex(u.index).fillna(u.pos.map({'QB': 8, 'RB': 3, 'WR': 3, 'TE': 2.5}))
        u['age'] = s - pd.to_datetime(bio.birth_date.reindex(u.index), errors='coerce').dt.year; u['exp'] = s - pd.to_numeric(bio.rookie_season.reindex(u.index), errors='coerce')
        u['lpick'] = np.log(pd.to_numeric(bio.draft_pick.reindex(u.index), errors='coerce').fillna(260))
        u['ex'] = e.r2p_pts.reindex(u.index) - u.pos.map(ln); u['ex'] = u.ex.fillna(-15)
        u['season'], u['t'] = s, t
        wk = [[w for w in range(t + 1, t + 5) if w in tw.get((s, a), set())] for a in u.team]
        u['after'] = [np.mean([pts.get((i, s, w), 0.0) for w in ws]) if ws else np.nan for i, ws in zip(u.index, wk)]
        u['line'] = u.pos.map(L); u['useful'] = (u.after >= u.line).astype(int)
        rows.append(u.reset_index(names='gsis_id'))
    d = pd.concat(rows, ignore_index=True).dropna(subset=['after'])
    return d, L


def fit_predict(d):
    from sklearn.linear_model import LogisticRegression
    from sklearn.preprocessing import StandardScaler
    d['last points'], d['last usage'] = d.pts - d.line, d.xfp - d.line
    d['experts on Wednesday'] = d.ex
    for c in ('signals, logistic', 'signals, boosting', 'experts + signals'):
        d[c] = np.nan
    X0 = pd.concat([d[SIG].astype(float).fillna(0), pd.get_dummies(d.pos).astype(float)], axis=1)
    X0['pts_l'], X0['xfp_l'], X0['b2_l'] = d.pts - d.line, d.xfp - d.line, d.b_xfp2 - d.line
    X1 = X0.assign(ex=d.ex)
    P = dict(objective='binary', learning_rate=.03, num_leaves=6, min_data_in_leaf=80, feature_fraction=.6, bagging_fraction=.7, bagging_freq=1, lambda_l2=30, num_threads=1, verbosity=-1, seed=2, deterministic=True, force_row_wise=True)
    for s in range(2022, 2027):
        tr, te = (d.season < s).to_numpy(), (d.season == s).to_numpy()
        y = d.useful[tr]
        for nm, X in (('signals, logistic', X0), ('experts + signals', X1)):
            sc = StandardScaler().fit(X[tr]); d.loc[te, nm] = LogisticRegression(C=.05, max_iter=500).fit(sc.transform(X[tr]), y).predict_proba(sc.transform(X[te]))[:, 1]
        d.loc[te, 'signals, boosting'] = lgb.train(P, lgb.Dataset(X0[tr], y), num_boost_round=150).predict(X0[te], num_threads=1)
    return ['last points', 'last usage', 'signals, logistic', 'signals, boosting', 'experts on Wednesday', 'experts + signals']


def main():
    t0 = time.time()
    d, L = table()
    M = fit_predict(d)
    t = d[d.season >= 2022].reset_index(drop=True)
    def score(t, k):
        pick, pr, gn = {}, {}, {}
        for m in M:
            top = t.sort_values(m, ascending=False, kind='stable').groupby(['season', 't']).head(k)
            pick[m] = top.groupby(['season', 't']).agg(p=('useful', 'mean'), pts=('after', 'mean'))
            pr[m] = {'right': H.season_ci(pick[m].p.groupby('season').mean()), 'points_per_game_next_4_weeks': float(pick[m].pts.mean()), 'found_share_of_all_useful': float(top.useful.sum() / t.useful.sum()), 'n': int(len(top))}
        for m in M:
            if m != 'experts on Wednesday':
                gn[m] = {'right': H.season_ci((pick[m].p - pick['experts on Wednesday'].p).groupby('season').mean()), 'points': H.season_ci((pick[m].pts - pick['experts on Wednesday'].pts).groupby('season').mean())}
        return pr, gn
    R = {'expert_file_hours_after_the_last_game': {q: float(np.percentile(t.drop_duplicates(['season', 't']).snap_hours, v)) for q, v in (('earliest', 0), ('median', 50), ('latest', 100))}, 'starter_line_points_per_game': L, 'free_agents_per_week': float(t.groupby(['season', 't']).size().mean()), 'useful_per_week': float(t.groupby(['season', 't']).useful.sum().mean()), 'useful_share_of_free_agents': float(t.useful.mean()), 'precision': {}, 'gain_vs_experts': {}}
    deep = t[t.owned < 10]
    R['deep_leagues_rostered_under_10_percent'] = {'useful_per_week': float(deep.groupby(['season', 't']).useful.sum().mean()), 'precision': {}, 'gain_vs_experts': {}}
    for k in (3, 10):
        R['precision'][f'top {k}'], R['gain_vs_experts'][f'top {k}'] = score(t, k)
        R['deep_leagues_rostered_under_10_percent']['precision'][f'top {k}'], R['deep_leagues_rostered_under_10_percent']['gain_vs_experts'][f'top {k}'] = score(deep, k)
    # single early signals: how often is the player useful when the signal fires, against the base rate?
    S = {'any free agent': t.useful >= 0, 'usage of a starter in his last game': t.xfp >= t.line, 'points of a starter in his last game': t.pts >= t.line, 'both': (t.xfp >= t.line) & (t.pts >= t.line),
         'points but not usage': (t.pts >= t.line) & (t.xfp < .7 * t.line), 'snap share up 25 points or more': t.d_snap >= .25, 'starter ahead of him missed or left the game': t.opening >= .6 * t.line,
         'starter out AND his own usage jumped': (t.opening >= .6 * t.line) & (t.d_xfp >= 4), 'experts already rank him as a starter': t.ex >= 0}
    R['signals'] = {k: {'fires_per_week': float(v.sum() / t.groupby(['season', 't']).ngroups), 'useful': H.season_ci(t[v].groupby('season').useful.mean()), 'points_per_game_next_4_weeks': float(t.after[v].mean()), 'n': int(v.sum())} for k, v in S.items()}
    # who is first? useful free agents: first week in the top 10 of each list while still available
    for m in M:
        t[f'r_{m}'] = t.groupby(['season', 't'])[m].rank(ascending=False, method='first')
    hit = t[t.useful == 1][['season', 'gsis_id']].drop_duplicates()
    fw = {m: t[t[f'r_{m}'] <= 10].groupby(['season', 'gsis_id']).t.min() for m in M}
    lead = {}
    for m in ('last usage', 'signals, logistic', 'signals, boosting'):
        a, e = (pd.Series([fw[z].get((s, g), np.nan) for s, g in hit.itertuples(index=False)]) for z in (m, 'experts on Wednesday'))
        lead[m] = {'useful_players': int(len(hit)), 'signals_first': float((a.notna() & (e.isna() | (a < e))).mean()), 'same_week': float((a == e).mean()), 'experts_first': float((e.notna() & (a.isna() | (e < a))).mean()), 'neither': float((a.isna() & e.isna()).mean()),
                   'mean_weeks_ahead_when_both': float((e - a)[a.notna() & e.notna()].mean())}
    R['who_is_first'] = lead
    # the crowd: free agents who turned out useful AND were in the experts' top 10 that Wednesday
    q = t[(t.useful == 1) & (t['r_experts on Wednesday'] <= 10) & t.own_next.notna()]
    R['crowd'] = {'sunday_before': float(q.owned.mean()), 'wednesday': float(q.own_wed.mean()), 'next_sunday': float(q.own_next.mean()), 'share_over_50_percent_by_next_sunday': float((q.own_next >= 50).mean()), 'n': int(len(q)), 'unit': 'percent of public leagues'}
    R['cut_owned_percent'] = CUT
    R['params'] = {'useful_line': L, 'precision_top10': {m: R['precision']['top 10'][m]['right']['mean'] for m in M}, 'signals': {k: v['useful']['mean'] for k, v in R['signals'].items()}, 'label': 'REAL, 2022-2026'}
    H.save('e7_waivers', R, {'label': 'REAL', 'test_seasons': '2022-2026, claims after weeks 1-13 (2026: 1-11)', 'available': f'rostered in under {CUT:.0f}% of public leagues on the Sunday before', 'intervals': '95% t interval over 5 seasons', 'note': 'public redraft-style leagues; in deep dynasty leagues most of these players are already rostered'})
    f3 = lambda c, k=2: f"{c['mean']:+.{k}f} [{c['lo']:+.{k}f},{c['hi']:+.{k}f}] {c['positive_seasons']}/{c['seasons']}"
    print('lines', {k: round(v, 1) for k, v in L.items()}, 'free agents/week', round(R['free_agents_per_week']), 'useful/week', round(R['useful_per_week'], 1), 'rows', len(t), d.groupby('season').t.nunique().to_dict())
    for k in ('top 3', 'top 10'):
        for m in M:
            p = R['precision'][k][m]; print(k, f"{m:22s} right {f3(p['right'])} pts {p['points_per_game_next_4_weeks']:.2f} found {p['found_share_of_all_useful']:.2f}", '' if m == 'experts on Wednesday' else 'vs experts ' + f3(R['gain_vs_experts'][k][m]['right']) + ' pts ' + f3(R['gain_vs_experts'][k][m]['points']))
    for k, v in R['signals'].items():
        print(f"   {k:48s} {v['fires_per_week']:.1f}/week useful {f3(v['useful'])} pts {v['points_per_game_next_4_weeks']:.1f} n {v['n']}")
    x = R['deep_leagues_rostered_under_10_percent']; print('DEEP useful/week', round(x['useful_per_week'], 1))
    for k in ('top 3', 'top 10'):
        print(k, {m: f3(x['precision'][k][m]['right']) for m in M}, 'vs experts', {m: f3(v['right']) for m, v in x['gain_vs_experts'][k].items() if 'signals' in m})
    print(lead, R['crowd'], R['expert_file_hours_after_the_last_game'], round(time.time() - t0))


if __name__ == '__main__':
    main()
