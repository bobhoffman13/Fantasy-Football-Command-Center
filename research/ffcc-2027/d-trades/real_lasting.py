"""Does the next-year promise of a trade come true? Which formula is honest, what do the owner's limits mean, and how wide is the band on a pure rank curve.
-> results/lasting_check.json

REAL: accepted trades of 12-team dynasty leagues, 2019 to 2021 (workstream R1; same sample, orientation and intervals as its shrinkage table), consensus value of
everything that changed hands on the day of the trade and 12 months later. Everything is divided by the value traded on day 0.
  gap      = value received - value given on day 0 (one side of each trade, chosen by a hash)
  opinion  = what we know about age and picks: price x trust x (one-year multiplier - average multiplier), trust 0.65 for age and 0.5 for picks as in desk.mjs
Usage: python -W ignore research/ffcc-2027/d-trades/real_lasting.py   (needs the working files of r-real-leagues/markets/build.py and, for part 2, real-accept.mjs; 30 seconds)"""
import json, os, pathlib, subprocess, sys
import numpy as np, pandas as pd
HERE = pathlib.Path(__file__).resolve().parent; LAB = HERE.parent; sys.path.insert(0, str(LAB / 'r-real-leagues' / 'markets'))
import common as c
R1 = pathlib.Path(os.environ.get('FFCC_R1_TMP', '/tmp/r1-markets')); LASTS, TA, TP = 0.47, 0.65, 0.5; out = {'_meta': {'label': 'REAL', 'source': __doc__.split('Usage')[0].strip(), 'intervals': '95%, stars of both sides and calendar quarters resampled'}}
js = "const B='" + str(LAB) + "/';const {makeLeague}=await import(B+'shared/js/fixtures.mjs');const {picksFromParams}=await import(B+'b-valuation/engine.mjs');const {picks}=await import(B+'b-valuation/params.mjs');const o={};for(const f of ['dynastySfTep','dynasty1QbTep']){const L=makeLeague(f,{seed:3}),v=picksFromParams(picks,{league:L.league,teams:L.teams,season:L.season});o[f]={};for(let y=0;y<3;y++)for(let r=1;r<=4;r++){const q=v({season:L.season+1+y,round:r,origRosterId:-1});o[f][y+'.'+r]=q.price12/q.price;}}console.log(JSON.stringify(o))"
PK = json.loads(subprocess.run(['node', '--input-type=module', '-e', js], capture_output=True, text=True, check=True).stdout); AG = json.loads((LAB / 'shared/params/aging.json').read_text())['pos']
def k_player(pos, age):
    t = AG.get(pos); t = (t.get('valueRetentionMean') or t.get('valueRetention')) if t else None
    if not t or not np.isfinite(age): return np.nan
    ks = [int(k) for k in t]; return float(t[str(int(min(max(np.floor(age), min(ks)), max(ks))))])
a = pd.read_parquet(R1 / 'outcomes.parquet'); pl = a.cls.eq('player'); d = pd.to_datetime(a.day); nxt = d.dt.year + (d.dt.month >= 5)
a['k1'] = [k_player(p, g) if q else PK['dynastySfTep' if s else 'dynasty1QbTep'].get(f'{int(min(max(ps - n, 0), 2))}.{int(min(max(r, 1), 4))}', np.nan) if np.isfinite(ps) and np.isfinite(r) else np.nan for q, p, g, s, ps, r, n in zip(pl, a.pos, a.age, a.sf, a.pick_season, a.pick_round, nxt)]
w = a[pl & a.k1.notna() & (a.v0 > 0)]; keep = float((w.v0 * w.k1).sum() / w.v0.sum()); a['k1'] = a.k1.fillna(keep); a['op'] = a.v0 * np.where(pl, TA, TP) * (a.k1 - keep); a['old'] = a.v0 * keep * np.maximum(0, 1 + np.where(pl, TA, TP) * (a.k1 / keep - 1)); a['eng'] = a.v0 * a.k1
rk = -np.log(np.maximum(a.v0, .55) / 10376) / .02343; a['m0'] = np.where(a.v0 > .6, 10000 * ((rk + 12) / 13).clip(.3) ** -np.where(a.sf, 1.333, 1.498), 0.); a['sid'] = a.t * 2 + a.side
S = a.groupby('sid').agg(v0=('v0', 'sum'), v12=('v12', lambda x: x.sum(min_count=1)), op=('op', 'sum'), old=('old', 'sum'), eng=('eng', 'sum'), m0=('m0', 'sum'), n=('v0', 'size'), picks=('cls', lambda x: int((x != 'player').sum())))
S['nan'] = a[['v0', 'v1', 'v6', 'v12', 'v24']].isna().any(axis=1).groupby(a.sid).any(); b = a.sort_values('r0').drop_duplicates('sid').set_index('sid'); S['top'] = np.where(b.cls.eq('player'), b.pid, 'pick' + b.pick_season.fillna(0).astype(int).astype(str) + '.' + b.pick_round.fillna(0).astype(int).astype(str)); k = a.drop_duplicates('sid').set_index('sid'); S = S.join(k[['sf', 'best_ball', 'day']])
ids = np.arange(len(S) // 2); L, R = S.loc[ids * 2].reset_index(drop=True), S.loc[ids * 2 + 1].reset_index(drop=True); ok = ~(L.nan | R.nan) & (L.v0 > 0) & (R.v0 > 0) & ~L.best_ball & (np.maximum(L.v0, R.v0) >= 500); L, R = L[ok], R[ok]; T = L.v0 + R.v0; f = lambda x: ((L[x] - R[x]) / T).to_numpy()
D = pd.DataFrame({'gap': f('v0'), 'y': f('v12'), 'opinion': f('op'), 'old': f('old'), 'eng': f('eng'), 'ta': L.top.to_numpy(), 'tb': R.top.to_numpy(), 'q': pd.to_datetime(L.day).dt.to_period('Q').astype(str).to_numpy(), 'sf': L.sf.to_numpy(), 'players': (L.picks + R.picks).eq(0).to_numpy(), 'm': np.exp(np.abs(np.log(L.m0 / R.m0))).to_numpy()})
P = {'old: keep x gap + opinion': lambda z: z.old, 'engine of B: ageing in full, minus 0.53 x gap': lambda z: z.eng - .53 * z.gap, 'suggested: keep x 0.47 x gap + opinion': lambda z: keep * LASTS * z.gap + z.opinion, 'used now: 0.47 x gap + opinion': lambda z: LASTS * z.gap + z.opinion}
def ci(z, stat, B=200): one = np.ones(len(z)); return [round(float(stat(one)), 3), *np.round(c.multiway_ci(stat, [z.ta, z.tb, z.q], B, 11), 3).tolist()]
def two(z, i):
    X = z[['gap', 'opinion']].to_numpy(); y = z.y.to_numpy(); return lambda W: np.linalg.solve((X * W[:, None]).T @ X, (X * W[:, None]).T @ y)[i]
out['oneYearLater'] = {'averageMultiplier': round(keep, 3), 'groups': {}}
for nm, g in (('all', D), ('players only', D[D.players]), ('with picks', D[~D.players]), ('Superflex', D[D.sf]), ('1QB', D[~D.sf])):
    o = {'trades': len(g), 'fit': {'gap': ci(g, two(g, 0)), 'opinion (1 = trust is right)': ci(g, two(g, 1)), 'gap alone (R1)': ci(g, lambda W: float((W * g.gap * g.y).sum() / (W * g.gap ** 2).sum()))}, 'formulas': {}}
    for q, fn in P.items():
        p = fn(g).to_numpy(); s = np.sign(p); o['formulas'][q] = {'shareOfPromiseThatArrives': ci(g, lambda W: float((W * s * g.y.to_numpy()).sum() / (W * np.abs(p)).sum())), 'slope': round(float((p * g.y).sum() / (p * p).sum()), 3), 'correlation': round(float(np.corrcoef(p, g.y)[0, 1]), 3)}
    out['oneYearLater']['groups'][nm] = o
out['bandOnRankCurve'] = {n: {k: dict(zip(('q25', 'q50', 'q75'), np.round(np.quantile(z.m, (.25, .5, .75)), 3).tolist())) | {'n': len(z)} for k, z in (('all', g), ('players and picks', g[~g.players]), ('players only', g[g.players]))} for n, g in (('superflex', D[D.sf]), ('oneQb', D[~D.sf]))}
# ---- 2. what managers really paid per weekly line-up point (in-season trades of 2020, line-ups rebuilt; real-accept.mjs)
rows = []
for line in open(pathlib.Path(os.environ.get('FFCC_TRADES_TMP', '/tmp/d-trades')) / 'accept_features.jsonl'):
    r = json.loads(line); s = next(x for x in r['list'] if x[0] == 'real'); x, z = s[1], s[2]
    for me, he in ((x, z), (z, x)):
        rat = np.exp(me['edge']); give = max(0., (r['value'] + 25 - 25 * rat) / (1 + rat)); get = r['value'] - give; size = max(1, get, give); g = (keep - LASTS) * (get - give); lat = me['later'] * size; rows.append((r['league'], me['now'], get - give, lat if r.get('faded') else lat - g, lat + g if r.get('faded') else lat, me['wins'] - he['wins'], me['mode'], size))
F = pd.DataFrame(rows, columns=['lg', 'now', 'paper', 'later', 'laterOld', 'rec', 'mode', 'size']); rg = np.random.default_rng(5)
def rate(z, col):
    v = (-z[col] / z.now).to_numpy(); g = {k: i.to_numpy() for k, i in z.reset_index(drop=True).groupby('lg').groups.items()}; ks = list(g); bs = [np.median(v[np.concatenate([g[k] for k in rg.choice(np.array(ks, dtype=object), len(ks))])]) for _ in range(200)]; return {'n': len(z), 'quartiles': np.round(np.quantile(v, (.25, .5, .75))).tolist(), 'medianCi': np.round(np.quantile(bs, (.025, .975))).tolist()}
buy = lambda q: q[(q.now >= .5) & (q.paper < 0)]; o = {}
for nm, z in (('all buyers of points', buy(F)), ('better record than the partner', buy(F[F.rec > .1])), ('worse record', buy(F[F.rec < -.1]))): z2 = z[z.later < 0]; o[nm] = {'paper value per weekly point': rate(z, 'paper'), 'next-year value per weekly point (used now)': rate(z2, 'later'), 'shareWithin': {str(l): round(float((-z2.later / z2.now <= l).mean()), 3) for l in (120, 170, 250, 320, 560, 700, 1500)}, 'shareThatGivesUpNoNextYearValue': round(float((z.later >= 0).mean()), 3)}
out['pricePerPoint'] = o; out['gainInNextYearValue'] = {'share of real trades in which one side gains at least 10% of the bigger side': round(float((F.later / F['size'] >= .1).mean() * 2), 3), 'same with the old formula': round(float((F.laterOld / F['size'] >= .1).mean() * 2), 3)}
(HERE / 'results' / 'lasting_check.json').write_text(json.dumps(out, indent=1))
print('keep', round(keep, 3), 'trades', len(D))
for n, g in out['oneYearLater']['groups'].items(): print(n, g['trades'], g['fit']); [print('    ', q.ljust(48), v) for q, v in g['formulas'].items()]
print(json.dumps(out['bandOnRankCurve'])); print(json.dumps(out['pricePerPoint'])); print(out['gainInNextYearValue'])
