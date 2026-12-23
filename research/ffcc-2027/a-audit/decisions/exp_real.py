"""REAL. Exports what exp-real.mjs needs from the public league archive (shared/py/realleagues.py, CC0) into a temporary folder:
  scores.json  weekly team scores of 12-team leagues that set line-ups, 2019 and 2020 (leagues get running numbers)
  trades.json  accepted two-team dynasty trades with the expert-consensus value of every player that day
  untouched.json  what leaving last week's line-up untouched would have cost real teams (weeks 2 to 13)
Nothing goes into the repository.   python -W ignore research/ffcc-2027/a-audit/decisions/exp_real.py   (about 1 minute)"""
import json, os, pathlib, sys, tempfile
import numpy as np, pandas as pd
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / 'shared' / 'py'))
import realleagues as R  # noqa: E402
TMP = pathlib.Path(os.environ.get('FFCC_DECISIONS_TMP', pathlib.Path(tempfile.gettempdir()) / 'ffcc-decisions')); TMP.mkdir(parents=True, exist_ok=True)
out, idle = [], []
for y in (2019, 2020):
    s = R.starters(y); every = s
    s = s[~s.best_ball.astype(bool) & s['size'].eq(12) & s.started & (s.week <= 13)]
    t = s.groupby(['league_id', 'week', 'franchise_id']).score.sum().unstack(['week']).dropna()
    for _, g in t.groupby(level=0):
        if len(g) == 12 and g.shape[1] == 13 and (g.to_numpy() > 40).all(): out.append({'year': y, 'scores': np.round(g.to_numpy(), 1).tolist()})
    # A player scores (nearly) the same in every league; the median over all leagues says what he did that week. No row or 0 points anywhere = did not play.
    med = every[every.score.ne(0)].groupby(['week', 'player_id']).score.median(); now = s[s.week <= 12][['league_id', 'week', 'franchise_id', 'player_id']].copy(); now['next'] = now.week + 1
    now['pts'] = med.reindex(pd.MultiIndex.from_arrays([now.next, now.player_id])).to_numpy(); now['idle'] = now.pts.isna()
    a = now.groupby(['league_id', 'next', 'franchise_id']).agg(untouched=('pts', 'sum'), idle=('idle', 'sum'), n=('idle', 'size')); b = s.groupby(['league_id', 'week', 'franchise_id']).agg(actual=('score', 'sum'), k=('score', 'size')); b.index.names = a.index.names
    j = a.join(b, how='inner'); j = j[(j.n == j.k) & (j.actual > 40)].reset_index(); j['year'] = y; idle.append(j)
J = pd.concat(idle); J['lost'] = J.actual - J.untouched; L = J.groupby(['year', 'league_id']); rngs = np.random.default_rng(1)
def boot(f):
    g = f.groupby(level=[0, 1]).agg(['sum', 'count']).to_numpy(); return [round(float(x), 3) for x in np.percentile([(lambda i: g[i, 0].sum() / g[i, 1].sum())(rngs.integers(0, len(g), len(g))) for _ in range(1000)], [2.5, 97.5])]
K = J.set_index(['year', 'league_id'])
(TMP / 'untouched.json').write_text(json.dumps({'leagueSeasons': int(L.ngroups), 'teamWeeks': int(len(J)), 'startersPerTeam': round(float(J.n.mean()), 2), 'idleNextWeekPerTeam': round(float(J.idle.mean()), 2), 'teamWeeksWithAnIdleStarter': round(float(J.idle.gt(0).mean()), 3), 'pointsLostPerWeek': round(float(J.lost.mean()), 2), 'ci': boot(K.lost), 'whenSomebodyIsIdle': round(float(J[J.idle > 0].lost.mean()), 2), 'whenNobodyIsIdle': round(float(J[J.idle == 0].lost.mean()), 2)})); print((TMP / 'untouched.json').read_text())
(TMP / 'scores.json').write_text(json.dumps(out)); print('league-seasons with 13 full weeks:', len(out))
T = R.trades(); T = T[~T.best_ball.astype(bool) & T.dynasty.astype(bool) & T['size'].eq(12)].copy()
g = T.groupby('trade_id'); two = g.receiver.nunique().eq(2) & g.giver.nunique().eq(2); T = T[T.trade_id.isin(two[two].index)]
allk = T.groupby('trade_id').agg(picks=('kind', lambda k: k.isin(['pick', 'future']).any()), money=('kind', lambda k: k.eq('money').any()), unknown=('kind', lambda k: k.eq('unknown').any()), sf=('sf', 'first'), year=('year', 'first'))
P = T[T.trade_id.isin(allk.index[~allk.picks & ~allk.money & ~allk.unknown])].copy()
vals = []
for fmt, sub in (('sf', P[P.sf.astype(bool)]), ('1qb', P[~P.sf.astype(bool)])):
    c = R.consensus_at(sub.ts, sub.fp_id, fmt); sub = sub.reset_index(drop=True); sub['value'] = c.value.to_numpy(); vals.append(sub.assign(fmt=fmt))
P = pd.concat(vals); good = P.groupby('trade_id').value.apply(lambda v: v.notna().all()); P = P[P.trade_id.isin(good[good].index)]; first = P.groupby('trade_id').giver.transform('min')
rows = [{'fmt': d.fmt.iloc[0], 'a': d[d.side == 1].value.round().tolist(), 'b': d[d.side == 0].value.round().tolist()} for _, d in P.assign(side=(P.giver == first).astype(int)).groupby('trade_id')]
(TMP / 'trades.json').write_text(json.dumps({'all': {'n': int(len(allk)), 'withPicks': int(allk.picks.sum()), 'withMoney': int((allk.money & ~allk.picks).sum()), 'playersOnly': int((~allk.picks & ~allk.money & ~allk.unknown).sum())}, 'trades': rows}))
print(json.dumps({'all two-team dynasty trades': int(len(allk)), 'with picks': int(allk.picks.sum()), 'players only with a value that day': len(rows)}))
