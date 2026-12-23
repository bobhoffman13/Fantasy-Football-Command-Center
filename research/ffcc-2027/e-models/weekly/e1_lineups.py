"""E1 step 3: what each source is worth to a whole team per week.

Real points and real pre-game information; only the rosters are simulated (12 teams, 2 QB, 5 RB, 6 WR, 2 TE each, drawn by a
noisy snake draft on season-long strength). Lineup: QB, 2 RB, 3 WR, TE, 2 FLEX, SUPER_FLEX. Players of the main slate onward.
Label: REAL outcomes on SYNTHETIC rosters.
"""
import sys, time
import numpy as np
import pandas as pd
import harness as H
from e1_evaluate import lineup_sim

NAMES = ['std', 'xfp', 'ens_core', 'ens_all', 'op', 'cons_t', 'cons_s', 'cons_veg', 'blend_core', 'blend_all', 'gbm_resid']


def summarize(t, base='cons_s'):
    out = {}
    for m in [c for c in t.columns if c not in ('season', 'week')]:
        q = t.assign(v=t[m] - t[base])
        out[m] = {k: v for k, v in H.cluster_ci(q, 'v').items()}
    return out


def main():
    t0 = time.time()
    d = pd.read_parquet(f'{H.WORK}/e1.parquet').merge(pd.read_parquet(f'{H.WORK}/extra.parquet')[['season', 'week', 'gsis_id', 'op', 'cons_veg']], how='left', on=['season', 'week', 'gsis_id'])
    d = d[(d.season >= 2021) & d.after_main & d.cons_s.notna()].reset_index(drop=True)
    d['op'] = -d.op.fillna(400)
    for m in NAMES:
        d[m] = d[m].fillna(d.cons_s)
    R = {}
    pl = d[d.played].reset_index(drop=True)
    t = lineup_sim(pl, NAMES)
    R['n_team_weeks'] = int(len(t))
    R['mean_points_consensus_lineup'] = float(t.cons_s.mean())
    R['lineup_sd_consensus'] = float(t.groupby(['season', 'week']).cons_s.std().mean())
    R['gain_vs_sunday_consensus_per_team_week'] = summarize(t)
    # lock at Sunday morning, players who then do not play score 0
    z = lineup_sim(d.assign(pts=d.pts.where(d.played, 0.0)), NAMES, reps=6, zero=True)
    R['gain_vs_sunday_consensus_dnp_zero'] = summarize(z)
    H.save('e1_lineups', R, {'label': 'REAL outcomes, SYNTHETIC rosters', 'scoring': 'half-PPR', 'format': '12 teams, QB 2RB 3WR TE 2FLEX SF', 'intervals': '95% t over 6 seasons; week_* bootstrap over weeks'})
    print('team-weeks', len(t), 'mean', round(t.cons_s.mean(), 1), 'sd', round(R['lineup_sd_consensus'], 1), round(time.time() - t0))
    for nm in ('gain_vs_sunday_consensus_per_team_week', 'gain_vs_sunday_consensus_dnp_zero'):
        print(nm)
        for m, v in R[nm].items():
            print(f"  {m:11s} {v['mean']:+.2f} [{v['lo']:+.2f},{v['hi']:+.2f}] wk[{v['week_lo']:+.2f},{v['week_hi']:+.2f}] {v['by_season']}")


if __name__ == '__main__':
    main()
