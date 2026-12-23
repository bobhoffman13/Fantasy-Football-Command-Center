"""Writes shared/params/weekly_dist.json (REAL, aggregated only) from the panel and results/*.json.

Descriptive fit on 2021-2026 (2020 adds the Thursday archive for the rank curve). The out-of-sample evidence that this
shape works on unseen seasons is in results/e2_distributions.json.
"""
import json, os
import numpy as np
import pandas as pd
import harness as H

OUT = H.HERE.parents[1] / 'shared' / 'params' / 'weekly_dist.json'
LEVELS = [.02, .05, .1, .15, .2, .25, .3, .35, .4, .45, .5, .55, .6, .65, .7, .75, .8, .85, .9, .95, .98]
NRANK = {'QB': 36, 'RB': 72, 'WR': 96, 'TE': 40}
SHAPE_RANK = {'QB': 30, 'RB': 72, 'WR': 96, 'TE': 40}   # QB ranks 31+ are mostly backups who play a few snaps: not a real spread
GRID = {'QB': range(12, 26, 2), 'RB': range(2, 22, 2), 'WR': range(2, 20, 2), 'TE': range(2, 16, 2)}


def sd_line(mu, r):
    """sd = a + b*projection, from root mean squares in 12 equal-count bins."""
    q = pd.qcut(pd.Series(mu).rank(method='first'), 12, labels=False).to_numpy()
    m = np.array([mu[q == i].mean() for i in range(12)])
    s = np.array([np.sqrt(np.mean(r[q == i] ** 2)) for i in range(12)])
    b, a = np.polyfit(m, s, 1)
    return float(a), float(b)


def rnd(o, k=3):
    if isinstance(o, dict):
        return {str(a): rnd(b, k) for a, b in o.items()}
    if isinstance(o, (list, tuple)):
        return [rnd(b, k) for b in o]
    if isinstance(o, (float, np.floating)):
        return None if not np.isfinite(o) else round(float(o), k)
    if isinstance(o, np.integer):
        return int(o)
    return o


def main():
    d = H.load()
    d['rk'] = d.prank_s.fillna(d.prank_t.where(d.season == 2020))
    d = d[d.rk.notna() & (d.after_main | (d.season == 2020))]
    pos = {}
    for p in H.POS:
        a = d[(d.pos == p) & (d.rk <= NRANK[p])]
        q = a[a.played]
        cur, rec = H.rank_curve(q.rk, q.pts), H.rank_curve(q.rk, q.rec)
        r = np.arange(1, NRANK[p] + 1)
        s = q[(q.season >= 2021) & (q.rk <= SHAPE_RANK[p])]
        mu = cur(s.rk)
        e = s.pts.to_numpy() - mu
        ia, ib = sd_line(mu, e)
        sd = ia + ib * mu
        z = e / sd
        lo, hi = mu < np.median(mu), mu >= np.median(mu)
        zq = np.quantile(z, LEVELS)
        table = []
        for m in GRID[p]:
            w = np.exp(-.5 * ((mu - m) / 1.0) ** 2)      # local weighting around this projection
            if w.sum() < 150:
                continue
            o = np.argsort(z); cw = np.cumsum(w[o]) / w.sum()
            zz = z[o][np.searchsorted(cw, [.1, .25, .5, .75, .9]).clip(0, len(z) - 1)]
            y = np.maximum(m + (ia + ib * m) * zz, 0)
            all_y = np.maximum(m + (ia + ib * m) * z, 0)
            table.append({'proj': m, 'p10': y[0], 'p25': y[1], 'p50': y[2], 'p75': y[3], 'p90': y[4], 'sd': ia + ib * m,
                          **{f'pAtLeast{t}': float(np.average(all_y >= t, weights=w)) for t in (10, 15, 20, 25)}, 'pBelow5': float(np.average(all_y < 5, weights=w))})
        band = {'startable': a[a.rk <= H.STARTABLE[p]].played.mean(), 'rest': a[a.rk > H.STARTABLE[p]].played.mean()}
        pos[p] = {'pointsByWeeklyRank': [float(v) for v in cur(r)], 'receptionsByWeeklyRank': [float(v) for v in rec(r)],
                  'playRateByWeeklyRank': band, 'sd': {'intercept': ia, 'slope': ib, 'projRange': [float(mu.min()), float(mu.max())]},
                  'shape': {'family': 'standardized empirical', 'how': 'points = max(0, proj + sd(proj) * z); draw z by interpolating zLevels -> zQuantiles',
                            'zLevels': LEVELS, 'zQuantiles': [float(v) for v in zq], 'skew': float(pd.Series(z).skew()),
                            'closedForm': 'gamma with mean=proj and sd=sd(proj) (shared/js/prng.mjs gammaMeanSd); QB is close to normal'},
                  'quantilesByProjection': table, 'n': int(len(q))}
    R = {}
    for k in ('e2_distributions', 'e3_correlations', 'e5_availability'):
        fn = H.RESULTS / f'{k}.json'
        R[k] = json.loads(fn.read_text()) if fn.exists() else None
    out = {'_meta': {'changesInVersion2': ['availability.pPlay: players worth starting (was: every relevant player, now pPlayAnyPlayer)', 'availability.gamesMissed: injured reserve from 2022 on only', 'correlations: defence points include fumble-return touchdowns and blocked kicks', 'stackValue: measured lineup spread instead of 24', 'pos.QB: ranges from rank 30 and projection 12 up', 'new: pPlaySundayMorning, lineups, calibration, restOfSeason, roleChange, expectedPoints, waivers'],
             'label': 'REAL', 'version': 2 if R['e2_distributions'] else 1,
                     'source': 'nflverse results joined to FantasyPros weekly expert consensus (DynastyProcess archive and its git history). Aggregates only.',
                     'seasons': [2020, 2026], 'through': '2026 week 15', 'n': {p: v['n'] for p, v in pos.items()}, 'scoring': 'half-PPR, 4-pt pass TD, -1 INT, no TE premium',
                     'method': 'Points given that the player plays, by Sunday-morning consensus positional rank (2020: Thursday). Curve: quadratic in sqrt(rank), non-increasing. sd: line through 12 equal-count bins.',
                     'caveats': ['Consensus ranks come from the full-PPR pages; points here are half-PPR.',
                                 'Projection means the consensus-implied points of that week. A season-long ppg is a noisier projection: add its own error.',
                                 'Points are conditional on playing. Multiply by the play probability separately, once.',
                                 'Six seasons. Ranks beyond the startable range are noisier.',
                                 'Do not give a player his own volatility: see player_volatility.']},
           'pos': pos}
    if R['e3_correlations']:
        A = R['e3_correlations']['consensus_expectation_2020_2026']
        out['correlations'] = {g: {k: {x: v[x] for x in ('r', 'lo', 'hi', 'n')} for k, v in A[g].items()} for g in A}
        out['correlations']['use'] = {'sameTeam': {'QB-WR1': A['same_team']['QB1-WR1']['r'], 'QB-WR2': A['same_team']['QB1-WR2']['r'], 'QB-WR3': A['same_team']['QB1-WR3']['r'],
                                                   'QB-TE1': A['same_team']['QB1-TE1']['r'], 'QB-RB1': A['same_team']['QB1-RB1']['r'], 'RB1-RB2': 0.0, 'WR-WR': 0.0, 'WR-TE': 0.0, 'RB-WR': 0.0},
                                      'sameGame': {'QB-oppQB': A['opposing']['QB1-opp QB1']['r'], 'QB-oppWR': (A['opposing']['QB1-opp WR1']['r'] + A['opposing']['QB1-opp WR2']['r']) / 2},
                                      'vsOpposingDefence': {k[:2]: v['r'] for k, v in A['vs_opposing_defence'].items() if k.endswith('1')},
                                      'note': 'Pairs set to 0 have intervals that include zero.'}
        out['stackValue'] = R['e3_correlations']['what_a_stack_is_worth']
    if R['e5_availability']:
        P = R['e5_availability']; q = P['play_probability_2016_2024']
        rates = lambda x: {'Questionable': {k: v['p'] for k, v in x['Questionable'].items()}, 'Doubtful': x['Doubtful']['p'], 'Out': 0.0,
                           'NoDesignation': {k: v['p'] for k, v in x['NoDesignation'].items()}, 'notListed': x['notListed']['p']}
        out['availability'] = {
            'which': 'pPlay: a player worth starting, judged on the Friday report. pPlaySundayMorning: he is still ranked startable by experts on Sunday morning. pPlayAnyPlayer: includes fringe players whom coaches scratch without an injury (this was pPlay in version 1).',
            'pPlay': rates(P['worth_starting_2016_2026']),
            'pPlayQuestionableByPos': {k: v['p'] for k, v in P['worth_starting_2016_2026']['questionable_by_pos'].items()},
            'pPlaySundayMorning': rates(P['sunday_startable_2021_2026']),
            'pPlayAnyPlayer': {'Questionable': {'all': q['Questionable']['all']['p'], **{k: v['p'] for k, v in q['Questionable']['by_practice'].items()}},
                               'Doubtful': q['Doubtful']['all']['p'], 'Out': 0.0, 'NoDesignation': {k: v['p'] for k, v in q['NoDesignation']['by_practice'].items()}},
            'pointsChangeIfPlays': {'vsOwnForm': {'Questionable': P['production_when_playing_2018_2026']['questionable']['diff_vs_own_expectation'],
                                                  **{f'Questionable+{k}': v['diff_vs_own_expectation'] for k, v in P['production_when_playing_2018_2026']['questionable_by_practice'].items()}},
                                    'vsSundayConsensus': {'Questionable': P['production_when_playing_2018_2026']['questionable']['diff_vs_sunday_consensus'],
                                                          **{f'Questionable+{k}': v.get('diff_vs_sunday_consensus') for k, v in P['production_when_playing_2018_2026']['questionable_by_practice'].items()}}},
            'gamesMissed': {k: {'median': v['median_games_missed'], 'pBackWithin': v['p_back_within'], 'n': v['n']} for k, v in {**P['games_missed_2016_2026']['by_kind'], **P['games_missed_2016_2026']['by_pos'], **P['games_missed_2016_2026']['by_injury']}.items()},
            'practiceStatus': 'last practice status of the week (Friday)', 'injuredReserveRule': 'injured reserve: 2022-2026 only (four-game minimum). Version 1 mixed in the old eight-week rule and was too pessimistic.',
            'seasons': '2016-2026; the 2025-2026 reports agree with earlier ones but carry no time stamps'}
    if R['e2_distributions']:
        E = R['e2_distributions']
        out['player_volatility'] = E.get('player_volatility_verdict')
        m = E['methods']
        out['calibration'] = {'what': 'unseen seasons 2021-2026: share of results at or below the promised percentile, and share inside the 10-90 range (should be 0.80)',
                              **{k: {'atOrBelow': {a: v['mean'] for a, v in m[k]['at_or_below'].items()}, 'inside10to90': m[k]['inside_10_90'], 'crps': m[k]['crps']['mean']} for k in ('empirical', 'gamma', 'normal_line', 'own_games', 'experts')}}
        for p in H.POS:
            best = E.get('chosen', {}).get(p)
            if best:
                pos[p]['shape']['outOfSample'] = best
    fn = H.RESULTS / 'e1_decisions.json'
    if fn.exists():
        L = json.loads(fn.read_text())
        out['lineups'] = {f: {'sdAroundProjection': v['sd_lineup_around_projection'], 'winProbabilityPerPoint': v['win_probability_per_point'], 'meanPoints': v['points_baseline']['mean'],
                              'pointsPerWeek': {'neverUpdatedSinceThursday': L['lineups_when_locked'][f]['gain_per_lineup_week']['thursday']['mean'], 'checkInactivesBeforeEarlyGames': L['last_look'][f]['one look before the early games']['points']['mean'], 'checkInactivesBeforeEveryWindow': L['last_look'][f]['a look before every window']['points']['mean'], 'sameWithLateGamesInTheFlex': L['last_look'][f]['every window, late games in the flex']['points']['mean'],
                                                'bestOwnModelInsteadOfExperts': v['gain_per_lineup_week']['ens_inj']['mean'], 'blendInsteadOfExperts': v['gain_per_lineup_week']['blend_inj']['mean'], 'seasonAverageInsteadOfExperts': v['gain_per_lineup_week']['savg']['mean']}}
                          for f, v in L['lineups'].items()}
    for nm, key in (('e6_rest_of_season', 'restOfSeason'), ('e8_roles', 'roleChange'), ('e4_regression', 'expectedPoints'), ('e7_waivers', 'waivers')):
        fn = H.RESULTS / f'{nm}.json'
        if fn.exists() and 'params' in (x := json.loads(fn.read_text())):
            out[key] = x['params']
    OUT.write_text(json.dumps(rnd(out), indent=1))
    print('wrote', OUT, OUT.stat().st_size, 'bytes, version', out['_meta']['version'])


if __name__ == '__main__':
    main()
