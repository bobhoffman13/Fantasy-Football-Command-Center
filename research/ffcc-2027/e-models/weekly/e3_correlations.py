"""E3 (REAL): do players' surprises move together? Correlation of standardized residuals after removing each
player's own expectation (points implied by weekly consensus rank, curve from earlier seasons only).

Roles are ex ante: WR1 is the team's best-ranked WR that week, not the one who happened to score most.
Interval: t interval over seasons. A second, longer sample uses our own model's expectation (2018-2026).

Corrected on review: defence points now include fumble-return touchdowns (nflverse keeps them outside def_tds) and blocked
kicks; the lineup spread used for the value of a stack is measured (lineups.py), not assumed. Forced fumbles are left out
because leagues differ; `forced_fumble_check` shows how little that matters.
"""
import json
import numpy as np
import pandas as pd
import build_panel as b
import harness as H

NEED = {'QB1': ('QB', 1), 'RB1': ('RB', 1), 'RB2': ('RB', 2), 'WR1': ('WR', 1), 'WR2': ('WR', 2), 'WR3': ('WR', 3), 'TE1': ('TE', 1)}
SAME = [('QB1', 'WR1'), ('QB1', 'WR2'), ('QB1', 'WR3'), ('QB1', 'TE1'), ('QB1', 'RB1'), ('QB1', 'RB2'), ('RB1', 'RB2'), ('WR1', 'WR2'), ('WR1', 'WR3'), ('WR2', 'WR3'),
        ('WR1', 'TE1'), ('WR2', 'TE1'), ('RB1', 'WR1'), ('RB1', 'WR2'), ('RB1', 'TE1')]
OPP = [('QB1', 'QB1'), ('QB1', 'WR1'), ('QB1', 'WR2'), ('QB1', 'TE1'), ('QB1', 'RB1'), ('WR1', 'WR1'), ('RB1', 'RB1'), ('WR1', 'RB1'), ('TE1', 'TE1')]


def dst_points(raw, first=2018, forced=0.0):
    """Team defence fantasy points, common Sleeper-style scoring, from public defensive box scores and points allowed."""
    out = []
    for y in range(first, 2027):
        d = pd.read_parquet(f'{b.DATA}/nflverse/stats_player_week_{y}.parquet')
        d = d[d.season_type == 'REG']
        g = lambda c: d[c].fillna(0) if c in d else 0.0
        d = d.assign(team=b.fixt(d.team), v=g('def_sacks') + 2 * g('def_interceptions') + 2 * g('fumble_recovery_opp') + 2 * g('def_safeties') + 6 * g('def_tds') + 6 * g('special_teams_tds')
                     + 6 * g('fumble_recovery_tds') * ~d.position.isin(['QB', 'RB', 'FB', 'WR', 'TE', 'T', 'G', 'C', 'OL', 'OT', 'OG'])
                     + 2 * (g('def_punt_blocks') + g('def_fg_blocks') + g('def_pat_blocks')) + forced * g('def_fumbles_forced'))
        out.append(d.groupby(['season', 'week', 'team'], as_index=False).v.sum())
    v = pd.concat(out, ignore_index=True)
    gm = raw['games']
    a = pd.concat([gm[['season', 'week', 'home_team', 'away_team', 'away_score', 'total_line', 'spread_line']].set_axis(['season', 'week', 'team', 'opp', 'pa', 'total', 'sp'], axis=1),
                   gm[['season', 'week', 'away_team', 'home_team', 'home_score', 'total_line', 'spread_line']].set_axis(['season', 'week', 'team', 'opp', 'pa', 'total', 'sp'], axis=1).assign(sp=lambda x: -x.sp)])
    a = a.dropna(subset=['pa'])
    a['opp_implied'] = (a.total - a.sp) / 2
    v = v.merge(a, on=['season', 'week', 'team'])
    v['dst'] = v.v + np.select([v.pa == 0, v.pa <= 6, v.pa <= 13, v.pa <= 20, v.pa <= 27, v.pa <= 34], [10, 7, 4, 1, 0, -1], -4)
    v['e'] = np.nan
    for s in sorted(v.season.unique()):          # expectation from the betting line, earlier seasons only
        tr = v[v.season < s] if (v.season < s).any() else v[v.season == s]
        k = np.polyfit(tr.opp_implied, tr.dst, 1)
        v.loc[v.season == s, 'e'] = np.polyval(k, v[v.season == s].opp_implied)
    v['z'] = (v.dst - v.e) / (v.dst - v.e).std()
    return v[['season', 'week', 'team', 'opp', 'dst', 'z']]


def zscore(d, exp):
    """Residual divided by a position-specific sd that is linear in the expectation."""
    out = pd.Series(np.nan, index=d.index)
    for p in H.POS:
        q = d[d.pos == p]
        r = q.pts - q[exp]
        k = np.polyfit(q[exp], r.abs(), 1)
        out[q.index] = r / np.maximum(np.polyval(k, q[exp]) * np.sqrt(np.pi / 2), 1.0)
    return out


def roles(d, order):
    d = d.sort_values(['season', 'week', 'team', 'pos', order], ascending=[True] * 5)
    d['depth'] = d.groupby(['season', 'week', 'team', 'pos']).cumcount() + 1
    w = {}
    for r, (p, k) in NEED.items():
        w[r] = d[(d.pos == p) & (d.depth == k)].set_index(['season', 'week', 'team'])[['z', 'opp']]
    return w


def corr(m) -> dict:
    s = m.groupby(level='season').apply(lambda g: g.iloc[:, 0].corr(g.iloc[:, 1]))
    r = H.season_ci(s)
    return {'r': float(m.iloc[:, 0].corr(m.iloc[:, 1])), 'lo': r['lo'], 'hi': r['hi'], 'n': int(len(m)), 'seasons': r['seasons']}


def table(w, dst):
    out = {'same_team': {}, 'opposing': {}, 'vs_opposing_defence': {}, 'with_own_defence': {}}
    for a, c in SAME:
        m = w[a][['z']].join(w[c][['z']], how='inner', lsuffix='a', rsuffix='b')
        out['same_team'][f'{a}-{c}'] = corr(m)
    for a, c in OPP:
        x = w[a].reset_index()
        y = w[c][['z']].reset_index().rename(columns={'team': 'opp', 'z': 'zb'})
        m = x.merge(y, on=['season', 'week', 'opp'])
        if a == c:
            m = m[m.team < m.opp]
        out['opposing'][f'{a}-opp {c}'] = corr(m.set_index(['season', 'week'])[['z', 'zb']])
    for a in ('QB1', 'RB1', 'WR1', 'WR2', 'TE1'):
        x = w[a].reset_index()
        y = dst[['season', 'week', 'team', 'z']].rename(columns={'team': 'opp', 'z': 'zd'})
        out['vs_opposing_defence'][a] = corr(x.merge(y, on=['season', 'week', 'opp']).set_index(['season', 'week'])[['z', 'zd']])
        y = dst[['season', 'week', 'team', 'z']].rename(columns={'z': 'zd'})
        out['with_own_defence'][a] = corr(x.merge(y, on=['season', 'week', 'team']).set_index(['season', 'week'])[['z', 'zd']])
    return out


def main():
    p = pd.read_parquet(f'{H.WORK}/preds.parquet')
    raw = pd.read_pickle(f'{H.WORK}/raw.pkl')
    dst = dst_points(raw)
    p = p[p.played]
    # A. consensus expectation 2021-2026 (Sunday snapshot; Thursday archive for 2020)
    d = p[(p.season >= 2020)].copy()
    d['cons'] = d.cons_s.fillna(d.cons_t.where(d.season == 2020))
    d['rk'] = d.prank_s.fillna(d.prank_t.where(d.season == 2020))
    d = d[d.cons.notna() & (d.rk <= d.pos.map(H.RANK_FIT)) & (d.after_main | (d.season == 2020))].reset_index(drop=True)
    d['z'] = zscore(d, 'cons')
    A = table(roles(d, 'rk'), dst)
    # B. own expectation 2018-2026, all games
    e = p[(p.season >= 2018) & p.rel].reset_index(drop=True)
    e['z'] = zscore(e, 'ens_all')
    e['neg'] = -e.ens_all
    B = table(roles(e, 'neg'), dst)
    # C. does a real stack matter for a whole lineup? Calculation from the measured numbers.
    x = d[d.season >= 2021]
    sd = {'QB': float((x.pts - x.cons)[(x.pos == 'QB') & (x.rk <= 12)].std()), 'WR1': float((x.pts - x.cons)[(x.pos == 'WR') & (x.rk <= 24)].std())}
    r = A['same_team']['QB1-WR1']['r']
    team = json.loads((H.RESULTS / 'e1_decisions.json').read_text())['lineups']['superflex_12_teams']['sd_lineup_around_projection']     # measured on drawn rosters
    extra = 2 * r * sd['QB'] * sd['WR1']
    from scipy.stats import norm
    base, new = np.sqrt(2) * team, np.sqrt(team ** 2 + extra + team ** 2)
    C = {'sd_used': sd, 'lineup_sd_without': team, 'lineup_sd_with_qb_wr1_stack': float(np.sqrt(team ** 2 + extra)),
         'win_probability_change_points': {f'underdog by {m}': float(100 * (norm.cdf(-m / new) - norm.cdf(-m / base))) for m in (5, 10, 20)},
         'one_projected_point_is_worth_points_of_win_probability': float(100 * (norm.cdf(1 / base) - .5))}
    ff = table(roles(d, 'rk'), dst_points(raw, forced=1.0))
    F = {g: {k: round(ff[g][k]['r'] - A[g][k]['r'], 4) for k in A[g]} for g in ('vs_opposing_defence', 'with_own_defence')}
    print('change if forced fumbles count 1 point', F)
    H.save('e3_correlations', {'forced_fumble_check': F, 'consensus_expectation_2020_2026': A, 'own_expectation_2018_2026': B, 'what_a_stack_is_worth': C},
           {'label': 'REAL', 'method': 'Pearson correlation of standardized residuals; roles by ex-ante rank within team; 95% t interval over seasons',
            'scoring': 'half-PPR; defence: sack 1, interception 2, fumble recovery 2, safety 2, blocked kick 2, touchdown 6, points-allowed tiers 10/7/4/1/0/-1/-4', 'note': 'A few pairs are tested, so single intervals that barely exclude zero are weak evidence.'})
    for k in A:
        for q in (A[k] if k.endswith('defence') else []):
            a, c = A[k][q], B[k][q]
            print(f"  {q:14s} cons r={a['r']:+.3f} [{a['lo']:+.3f},{a['hi']:+.3f}] n={a['n']:5d} | own r={c['r']:+.3f} [{c['lo']:+.3f},{c['hi']:+.3f}] n={c['n']}")
    print(C)


if __name__ == '__main__':
    main()
