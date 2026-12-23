"""The same question as real_lasting.py for the way the app will call the desk: prices from the ORDER of a list, turned into a price by the curve of real trades.
The football review found that the growth of a pick was measured on the consensus scale while its price stood on the curve. How much of the promise arrives before and after the correction?
-> results/lasting_check_curve.json

REAL: the 15,698 accepted trades of real_lasting.py, every asset at its price on the curve on day 0 and 12 months later (whoever is no longer ranked counts as rank 400, a price of about 100).
  before            pick: price x (0.47 + 0.5 x (growth on the consensus scale - average))
  now               pick: price x (0.47 + 0.5 x (growth on the curve - average));  players in both: price x (0.47 + 0.65 x (retention by age - average))
  players as well   growth and ageing both on the curve (not used)
  ageing in full    as "now", but the ageing table counts whole: trust 1 as measured in real_age_trust.py
Usage: python -W ignore research/ffcc-2027/d-trades/real_lasting_curve.py   (working files as for real_lasting.py; 40 seconds)"""
import json, pathlib
import numpy as np, pandas as pd
HERE = pathlib.Path(__file__).resolve().parent; src = (HERE / 'real_lasting.py').read_text(); __file__ = str(HERE / 'real_lasting.py'); exec(src.split("rk = -np.log")[0]) # same trades, same multipliers
exp = np.where(a.sf, 1.333, 1.498); rank = lambda v: np.clip(-np.log(np.maximum(v, 1e-9) / 10376) / .02343, 1, 400); m = lambda v: np.where(np.isnan(v), np.nan, 10000 * ((rank(v) + 12) / 13) ** -exp)
# Growth of a pick as the app will get it: the board of c-picks, average slot, this draft, the next and the one after.
js = "const B='" + str(LAB) + "/';const {makeLeague}=await import(B+'shared/js/fixtures.mjs');const {createPicks}=await import(B+'c-picks/picks.mjs');const {picks}=await import(B+'b-valuation/params.mjs');const o={};for(const f of ['dynastySfTep','dynasty1QbTep']){const L=makeLeague(f,{seed:3}),b=createPicks({params:picks,league:L.league,teams:L.teams.map(t=>({rosterId:t.rosterId,strength:0})),nextDraft:2027});o[f]={};for(let y=0;y<3;y++)for(let r=1;r<5;r++){const v=b.pickValue({season:2027+y,round:r,origRosterId:L.teams[0].rosterId});o[f][`${y}.${r}`]=[v.price,v.price12]}}console.log(JSON.stringify(o))"
B2 = json.loads(subprocess.run(['node', '--input-type=module', '-e', js], capture_output=True, text=True, check=True).stdout); key = [('dynastySfTep' if s else 'dynasty1QbTep', f'{int(min(max(ps - n, 0), 2))}.{int(min(max(r, 1), 4))}') if np.isfinite(ps) and np.isfinite(r) else None for s, ps, r, n in zip(a.sf, a.pick_season, a.pick_round, nxt)]
bp = np.array([B2[k[0]][k[1]] if k else (np.nan, np.nan) for k in key], dtype=float); isPick = ~pl.to_numpy() & np.isfinite(bp[:, 0]) & (bp[:, 0] > 0); a.loc[isPick, 'k1'] = (bp[:, 1] / np.maximum(bp[:, 0], 1e-9))[isPick]
a['p0'] = m(a.v0.to_numpy()); a['p12'] = m(a.v12.to_numpy()); grow = pd.Series(np.where(isPick, m(bp[:, 1]) / m(bp[:, 0]), m((a.v0 * a.k1).to_numpy()) / a.p0), index=a.index); known = pl & a.k1.ne(keep) & (a.v0 > 0); keepC = float((a.p0 * grow)[known].sum() / a.p0[known].sum())
a['before'] = a.p0 * (LASTS + np.where(pl, TA, TP) * (a.k1 - keep)); a['now'] = a.p0 * (LASTS + np.where(pl, TA * (a.k1 - keep), TP * (grow - keep))); a['both'] = a.p0 * (LASTS + np.where(pl, TA, TP) * (grow - keepC)); a['full'] = a.p0 * (LASTS + np.where(pl, a.k1 - keep, TP * (grow - keep))); a['gapOnly'] = a.p0 * LASTS
a['sid'] = a.t * 2 + a.side; a['late'] = (~pl) & (a.pick_round >= 3); a['first'] = (~pl) & (a.pick_round == 1)
S = a.groupby('sid').agg(v0=('v0', 'sum'), p0=('p0', 'sum'), p12=('p12', lambda x: x.sum(min_count=1)), before=('before', 'sum'), now=('now', 'sum'), both=('both', 'sum'), full=('full', 'sum'), gapOnly=('gapOnly', 'sum'), late=('late', 'sum'), picks=('cls', lambda x: int((x != 'player').sum())))
S['nan'] = a[['v0', 'v1', 'v6', 'v12', 'v24']].isna().any(axis=1).groupby(a.sid).any(); b = a.sort_values('r0').drop_duplicates('sid').set_index('sid'); S['top'] = np.where(b.cls.eq('player'), b.pid, 'pick' + b.pick_season.fillna(0).astype(int).astype(str) + '.' + b.pick_round.fillna(0).astype(int).astype(str)); k = a.drop_duplicates('sid').set_index('sid'); S['day'], S['sf'], S['best_ball'] = k.day, k.sf, k.best_ball
ids = np.arange(len(S) // 2); L, R = S.loc[ids * 2].reset_index(drop=True), S.loc[ids * 2 + 1].reset_index(drop=True); ok = ~(L.nan | R.nan) & (L.v0 > 0) & (R.v0 > 0) & ~L.best_ball & (np.maximum(L.v0, R.v0) >= 500); L, R = L[ok], R[ok]; T = L.p0 + R.p0; f = lambda x: ((L[x] - R[x]) / T).to_numpy()
D = pd.DataFrame({'gap': f('p0'), 'y': f('p12'), 'gapOnly': f('gapOnly'), 'before': f('before'), 'now': f('now'), 'both': f('both'), 'full': f('full'), 'ta': L.top.to_numpy(), 'tb': R.top.to_numpy(), 'q': pd.to_datetime(L.day).dt.to_period('Q').astype(str).to_numpy(), 'sf': L.sf.to_numpy(), 'players': (L.picks + R.picks).eq(0).to_numpy(), 'late': (L.late + R.late).to_numpy(), 'lateGap': np.abs(L.late - R.late).to_numpy()})
def ci(z, stat, B=200): one = np.ones(len(z)); return [round(float(stat(one)), 3), *np.round(c.multiway_ci(stat, [z.ta, z.tb, z.q], B, 11), 3).tolist()]
out = {'_meta': {'label': 'REAL', 'source': __doc__.split('Usage')[0].strip(), 'intervals': '95%, stars of both sides and calendar quarters resampled'}, 'averageMultiplier': {'consensus scale': round(keep, 3), 'curve': round(keepC, 3)}, 'growthOfPicks': {}, 'groups': {}}
g = a[~pl & (a.v0 > 0)].assign(cons=a.k1, curve=grow); out['growthOfPicks'] = {f'round {int(r)}': {'consensus scale': round(float((z.v0 * z.cons).sum() / z.v0.sum()), 2), 'curve': round(float((z.p0 * z.curve).sum() / z.p0.sum()), 2), 'really, on the curve': round(float(z.p12.sum() / z.p0[z.p12.notna()].sum()), 2), 'n': int(len(z))} for r, z in g.groupby(g.pick_round.clip(1, 4))}
for nm, z in (('all', D), ('players only', D[D.players]), ('with picks', D[~D.players]), ('more late picks (round 3 and later) on one side', D[D.lateGap > 0]), ('Superflex', D[D.sf]), ('1QB', D[~D.sf])):
    o = {'trades': len(z), 'gap left after a year': ci(z, lambda W: float((W * z.gap * z.y).sum() / (W * z.gap ** 2).sum())), 'formulas': {}}
    for q, x in (('gap only', 'gapOnly'), ('before', 'before'), ('now', 'now'), ('players as well', 'both'), ('ageing trusted in full', 'full')):
        p = z[x].to_numpy(); s = np.sign(p); o['formulas'][q] = {'shareOfPromiseThatArrives': ci(z, lambda W: float((W * s * z.y.to_numpy()).sum() / (W * np.abs(p)).sum())), 'correlation': round(float(np.corrcoef(p, z.y)[0, 1]), 3)}
    out['groups'][nm] = o
(HERE / 'results' / 'lasting_check_curve.json').write_text(json.dumps(out, indent=1) + '\n')
print(out['averageMultiplier'], json.dumps(out['growthOfPicks'], indent=0)); [print(n, o['trades'], o['gap left after a year'], *[f"\n     {q.ljust(18)} {v}" for q, v in o['formulas'].items()]) for n, o in out['groups'].items()]
