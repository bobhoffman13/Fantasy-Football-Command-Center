"""REAL: how good is a free price built from real Sleeper trades (Dynasty Dealer) next to the expert consensus?

Input  A public GitHub repository of an unrelated user (abealberts/715-dynasty-data) stores one copy of Dynasty Dealer's public value
       file per day since 31 August 2026. Clone it outside this repository; only aggregates are written here.
         git clone --filter=blob:none --no-checkout https://github.com/abealberts/715-dynasty-data.git $FFCC_DD
       Values are Superflex with 0.5 TE premium. The consensus is the raw Superflex expert page (no TE premium).
Asks   1 Do the two agree?  2 When they disagree, which one moves toward the other in the next four weeks?  3 How jumpy is the price?
Usage: FFCC_DD=/tmp/j-data/715 python3 -W ignore research/ffcc-2027/j-data/price_sources.py
"""
import json, os, subprocess, sys
import numpy as np
import pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'shared', 'py'))
import ffdata as f
REPO, PATH, RNG = os.environ.get('FFCC_DD', '/tmp/j-data/715'), 'data/external/dynasty_values.json', np.random.default_rng(4)
git = lambda *a: subprocess.run(['git', '-C', REPO, *a], capture_output=True, text=True, check=True).stdout
day = {}
for l in git('log', '--reverse', '--format=%H %cI', '--', PATH).split('\n'):
    if l: h, t = l.split(' '); day[t[:10]] = h                                                       # last copy of each day
D = {}
for d, h in day.items():
    p = json.loads(git('show', f'{h}:{PATH}'))['players'].values()
    D[pd.Timestamp(d)] = pd.Series({str(x['sleeper_id']): float(x['current_value'] or 0) for x in p if x['position'] in f.SKILL and x.get('sleeper_id')})
V = pd.DataFrame(D).T.sort_index()
c = f.sf_values(); c = c[c.commit_date >= '2026-08-28'].drop_duplicates(['commit_date', 'fp_id']); ids = f.ids().dropna(subset=['fp_id', 'sleeper_id']).drop_duplicates('fp_id').set_index('fp_id')
c['sid'] = c.fp_id.map(ids.sleeper_id); C = c.dropna(subset=['sid']).pivot_table(index='commit_date', columns='sid', values='ecr_2qb'); pos = c.drop_duplicates('sid').set_index('sid').pos
rk = lambda s: s.rank(ascending=False, method='first')
rows, agree, prev = [], [], None
for t in C.index:
    near = V.index[V.index >= t]
    if not len(near) or (near[0] - t).days > 3: continue
    a, b = C.loc[t].dropna().rank(), rk(V.loc[near[0]].dropna()); both = a.index.intersection(b.index); a, b = a[both].rank(), b[both].rank(); gap = np.log(a) - np.log(b); top = both[(a <= 200) | (b <= 200)]
    agree.append({'spearman_top200': a[top].corr(b[top], method='spearman'), 'top100_overlap': len(set(a.nsmallest(100).index) & set(b.nsmallest(100).index)) / 100, **{p: np.median((np.log(b[top]) - np.log(a[top]))[pos[top] == p]) for p in f.SKILL}})
    t4 = C.index[(C.index >= t + pd.Timedelta(days=25)) & (C.index <= t + pd.Timedelta(days=31))]; v4 = V.index[(V.index >= t + pd.Timedelta(days=25)) & (V.index <= t + pd.Timedelta(days=31))]
    if len(t4) and len(v4):
        a2, b2 = C.loc[t4[0]].reindex(both).rank(), rk(V.loc[v4[0]].reindex(both).fillna(0)); x = pd.DataFrame({'gap': np.log(a) - np.log(b), 'dc': np.log(a2.fillna(len(both))) - np.log(a), 'dd': np.log(b2) - np.log(b), 'pos': pos[both], 't': t, 'old': prev.reindex(both) if prev is not None else np.nan})[(a <= 200) & (b <= 200)]
        for k in ('gap', 'dc', 'dd', 'old'): x[k] -= x.groupby('pos')[k].transform('mean')                      # the TE premium and position-wide drifts are not opinions
        rows.append(x.reset_index(names='sid'))
    prev = gap
x = pd.concat(rows)
slope = lambda z, k: float((z[:, 0] * z[:, k]).sum() / (z[:, 0] ** 2).sum())
def boot(k, sign, use='gap'):
    y = x.dropna(subset=[use]); g = {i: v[[use, 'dc', 'dd']].to_numpy() for i, v in y.groupby('sid')}; keys = list(g)
    b = [slope(np.concatenate([g[keys[i]] for i in RNG.integers(0, len(keys), len(keys))]), k) * sign for _ in range(1000)]
    return {'mean': round(slope(y[[use, 'dc', 'dd']].to_numpy(), k) * sign, 3), 'lo': round(float(np.percentile(b, 2.5)), 3), 'hi': round(float(np.percentile(b, 97.5)), 3)}
top = V.columns[V.iloc[-1].rank(ascending=False) <= 200]; dl = np.log(V[top]).diff().abs(); a = pd.DataFrame(agree)
out = {'_meta': {'label': 'REAL, one season (31 Aug to 22 Dec 2026)', 'days': len(V), 'consensus_dates': len(agree), 'players_last_day': int(V.iloc[-1].notna().sum()), 'interval': '95%, resampling players; one season is one season'},
       'agreement': {'spearman_top200_mean': round(a.spearman_top200.mean(), 3), 'top100_overlap_mean': round(a.top100_overlap.mean(), 3), 'median_log_rank_difference_by_position_negative_means_dealer_higher': {p: round(a[p].mean(), 3) for p in f.SKILL}},
       'share_of_the_gap_closed_in_4_weeks': {'pairs': len(x), 'players': x.sid.nunique(), 'consensus_moves_toward_trade_price': boot(1, -1), 'trade_price_moves_toward_consensus': boot(2, 1),
                                                  'same_with_the_gap_measured_one_week_earlier': {'why': 'a one-day error in a list looks like a gap that closes; an older gap does not share that error', 'consensus_moves_toward_trade_price': boot(1, -1, 'old'), 'trade_price_moves_toward_consensus': boot(2, 1, 'old')}},
       'jumpiness_top200': {'median_daily_change': round(float(dl.stack().median()), 4), 'share_of_days_over_5_percent': round(float((dl.stack() > .0488).mean()), 3), 'median_28_day_change': round(float(np.log(V[top]).diff(28).abs().stack().median()), 3)}}
json.dump(out, open(f'{HERE}/results/price_sources.json', 'w'), indent=1); print(json.dumps(out))
