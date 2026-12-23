"""Step 4. Prices of picks and price multipliers by position and format, from all trades without startup slots or money. -> results/balance.json, results/pick_prices.json

Players are valued with the market curve ((rank + 12) / 13) ^ -a (premium.py: the steepness a at which 2-for-1, 3-for-1 and 3-for-2 trades balance). Labels that carry no
noise (slot, round, month, position, age) then get the log price that makes the two sides of real trades equal: robust regression on log(side A / side B).
A pick price is reported as the consensus rank of the AVERAGE traded player it trades for (label effects of players averaged out), and as the DynastyProcess value
of that rank, because every other file values players by plain consensus.
"""
import json, sys
import numpy as np, pandas as pd
from scipy.optimize import minimize
import common as c

C0 = 12.
SCALE = .75
BINS = [(2, 4.5, 'January, February of the draft year'), (4.5, 6.5, '10 October to end of November'), (6.5, 8.5, '10 August to 9 October'), (8.5, 10.5, '10 June to 9 August'), (12.5, 17, 'before 10 April, a year ahead')]   # months to the NFL Draft
REF = '10 April to 9 June, a year ahead'
MONTHS = [3.2, 5.5, 7.5, 9.5, 11.5, 13.3]                      # centres, the reference period is number 5


def load():
    a = pd.read_parquet(c.TMP / 'assets.parquet'); w = pd.read_parquet(c.TMP / 'trades.parquet'); w = w[w.kind.isin(['players only', 'players and picks', 'picks only']) & w.snap.notna() & (w.n0 <= 8) & (w.n1 <= 8)].reset_index(drop=True)
    a = a[a.trade_id.isin(w.trade_id)].copy(); a['t'] = a.trade_id.map(pd.Series(w.index, w.trade_id)).to_numpy(); a = a.sort_values('t').reset_index(drop=True)
    s = c.rl.standings(); s = s[s['size'].eq(12)]; s['pct'] = s.groupby(['league_id', 'year']).allplay_winpct.rank(pct=True); st = s.set_index(['league_id', 'year', 'franchise_id']).pct[lambda x: ~x.index.duplicated()]
    fut = a.cls.eq('future'); a['month'] = a.day.dt.month; ref = np.where(a.month.isin([1, 2]) | (a.month >= 9), a.year, a.year - 1)          # last or running season of the pick's original owner
    a['strength'] = pd.Series(st.reindex(pd.MultiIndex.from_arrays([a.league_id, ref, a.pick_orig.fillna('')])).to_numpy(), a.index).where(fut)
    dd = pd.to_datetime(a.pick_season.map(lambda y: c.DRAFT_DAY.get(int(y), f'{int(y)}-04-28') if y == y else None)); a['out'] = (dd - a.day).dt.days / 365.25            # years until the NFL Draft of the pick's season
    a['ov'] = (a.pick_round - 1) * 12 + a.pick_slot; return a, w


def design(a):
    """Column names and matrix of label effects on the log price (every column is exogenous: no column uses a consensus rank)."""
    sf, te, pl, rk, fu = a.sf, a.tep, a.cls.eq('player'), a.cls.eq('rookie'), a.cls.eq('future'); X = {}
    X['QB, Superflex'] = pl & sf & a.pos.eq('QB'); X['QB, 1QB'] = pl & ~sf & a.pos.eq('QB'); X['TE, TE premium'] = pl & te & a.pos.eq('TE'); X['TE, no premium'] = pl & ~te & a.pos.eq('TE'); X['RB'] = pl & a.pos.eq('RB')
    X['per year of age above 26'] = np.where(pl, (a.age.fillna(26) - 26).clip(-5, 10), 0); X['unranked player'] = pl & ~a.ranked
    e, mo = a.day.dt.year - pd.to_numeric(a.draft_year, errors='coerce'), a.day.dt.month; X['rookie, May to August'] = pl & e.eq(0) & mo.between(5, 8); X['rookie, September to November'] = pl & e.eq(0) & (mo >= 9); X['second year, January to April'] = pl & e.eq(1) & (mo <= 4); X['second year, May to November'] = pl & e.eq(1) & (mo >= 5)
    ls = np.log(a.ov.fillna(1).clip(1, 72) + 2) - np.log(3); post = rk & (a.out < -.005); apr = rk & ~post & (a.out < 28 / 365); y = a.day.dt.year
    for f_, m in (('SF', sf), ('1QB', ~sf)):
        X[f'slot 1.01 {f_}'] = rk & m; X[f'slot slope {f_}'] = np.where(rk & m, ls, 0); X[f'slot curve {f_}'] = np.where(rk & m, ls ** 2, 0); X[f'class 2019 {f_}'] = rk & m & y.eq(2019); X[f'class 2021 {f_}'] = rk & m & y.eq(2021); X[f'class 2021 slope {f_}'] = np.where(rk & m & y.eq(2021), ls - 1.4, 0)
        X[f'last 4 weeks before NFL Draft {f_}'] = apr & m; X[f'after NFL Draft {f_}'] = post & m
        for r in (1, 2, 3, 4): X[f'next year round {r} {f_}'] = fu & m & a.pick_round.eq(r)
    X['next year round 5 or 6'] = fu & (a.pick_round >= 5); o = a.out * 12
    for lab, k in (('round 1', a.pick_round.eq(1)), ('rounds 2-4', a.pick_round.gt(1))):
        for lo, hi, nm in BINS: X[f'next year {lab}, {nm}'] = fu & k & (o >= lo) & (o < hi)
    z = (a.strength.fillna(.54) - .54) * 12 / 11; X['round 1: original owner best instead of worst, season known'] = np.where(fu & a.pick_round.eq(1) & a.month.isin([1, 2]), z, 0); X['round 1: same, during the season'] = np.where(fu & a.pick_round.eq(1) & (a.month >= 9), z, 0); X['round 1: same, March to August'] = np.where(fu & a.pick_round.eq(1) & a.month.between(3, 8), z, 0)
    X['next year: startup league'] = fu & a.startup_year; return list(X), np.column_stack([np.asarray(v, float) for v in X.values()])


def base_log(a, steep):
    """log price of a player before label effects; picks start at 0 (= the price of player number 1)."""
    k = np.where(a.sf, steep['superflex'], steep['oneqb']); return np.where(a.cls.eq('player'), -k * np.log((a.r.fillna(420) + C0) / (1 + C0)), 0.)


def residual(b, X, th, t, side, n):
    e = np.exp(b + X @ th); V = np.bincount(2 * t + side, e, 2 * n); return np.log(np.maximum(V[0::2], 1e-12) / np.maximum(V[1::2], 1e-12)), e, V


def fit(b, X, t, side, n, wt=None, start=None, ridge=2e-3):
    """Minimises sum of pseudo-Huber(log ratio / SCALE): close to a median, so a few odd deals do not move prices."""
    wt = np.ones(n) if wt is None else wt; sg = np.where(side == 0, 1., -1.); N = wt.sum()
    def run(th):
        r, e, V = residual(b, X, th, t, side, n); z = r / SCALE; h = np.sqrt(1 + z * z); psi = wt * z / h / SCALE; g = X.T @ (psi[t] * sg * e / np.maximum(V[2 * t + side], 1e-12)); return (wt * (h - 1)).sum() / N + ridge * (th ** 2).sum() / 10, g / N + 2 * ridge * th / 10
    return minimize(run, np.zeros(X.shape[1]) if start is None else start, jac=True, method='L-BFGS-B', options={'maxiter': 800, 'maxfun': 900, 'gtol': 1e-7, 'ftol': 1e-12}).x


def rank_eq(logp, steep): return 13 * np.exp(-np.asarray(logp) / steep) - C0
def dp(r): return 10376 * np.exp(-.02343 * np.asarray(r, float))


PLAYER = ['QB, Superflex', 'QB, 1QB', 'TE, TE premium', 'TE, no premium', 'RB', 'per year of age above 26', 'unranked player', 'rookie, May to August', 'rookie, September to November', 'second year, January to April', 'second year, May to November']
def centre(a, X, ix, th):
    """Average label effect of a traded, ranked player per format: the gap between plain consensus and the full price."""
    j = [ix[n] for n in PLAYER]; e = X[:, j] @ th[j]; k = a.cls.eq('player') & a.ranked; return {'superflex': float(e[k & a.sf].mean()), 'oneqb': float(e[k & ~a.sf].mean())}


def pick_table(th, ix, steep, mid):
    """Rank equivalents: slots by period and class year, next year's rounds by time to the draft."""
    out = {}
    for f_, key in (('SF', 'superflex'), ('1QB', 'oneqb')):
        g = lambda n: th[ix[f'{n} {f_}']]; s = np.arange(1, 49); ls = np.log(s + 2) - np.log(3); base = g('slot 1.01') - mid[key] + g('slot slope') * ls + g('slot curve') * ls ** 2; k = steep[key]; o = {}
        cls = {'2019': g('class 2019') + 0 * ls, '2020': 0 * ls, '2021': g('class 2021') + g('class 2021 slope') * (ls - 1.4)}
        for y, d in cls.items():
            for per, p in (('Jan to Mar', 0.), ('last 4 weeks before the NFL Draft', g('last 4 weeks before NFL Draft')), ('after the NFL Draft', g('after NFL Draft'))): o[f'{y}|{per}'] = rank_eq(base + d + p, k)
        for r in (1, 2, 3, 4): u = [th[ix[f"next year {'round 1' if r == 1 else 'rounds 2-4'}, {nm}"]] for *_, nm in BINS]; o[f'next|{r}'] = rank_eq(g(f'next year round {r}') - mid[key] + np.array([*u[:4], 0., u[4]]), k)
        out[key] = o
    return out


def main(B=60):
    P = json.loads((c.RESULTS / 'premium.json').read_text()); steep = {k: P[k]['balancedSteepness']['a'] for k in ('superflex', 'oneqb')}; a, w = load(); names, X = design(a); ix = {n: i for i, n in enumerate(names)}; b = base_log(a, steep); t, side, n = a.t.to_numpy(), a.side.to_numpy(), len(w)
    th = fit(b, X, t, side, n); mid = centre(a, X, ix, th); T = pick_table(th, ix, steep, mid); rng = np.random.default_rng(5); boots, tabs = [], []; lg = pd.factorize(w.league_id)[0]
    for _ in range(B): q = rng.poisson(1., lg.max() + 1)[lg].astype(float); x = fit(b, X, t, side, n, q, th); boots.append(x); tabs.append(pick_table(x, ix, steep, centre(a, X, ix, x)))
    lo, hi = np.percentile(boots, [2.5, 97.5], axis=0); cnt = (np.abs(X) > 0).astype(float); nt = [int(len(np.unique(t[cnt[:, j] > 0]))) for j in range(len(names))]
    for j, nm in enumerate(names): print(f'{nm:62s} {th[j]:+.3f} [{lo[j]:+.3f},{hi[j]:+.3f}] n={nt[j]}')
    r = residual(b, X, th, t, side, n)[0]; print('residual sd', r.std(), 'median abs', np.median(np.abs(r)), 'average label', mid); lo_, hi_ = np.minimum(w.n0, w.n1), np.maximum(w.n0, w.n1); few = {}
    for key, f_ in (('superflex', w.sf), ('oneqb', ~w.sf)):
        for p, q in ((1, 2), (1, 3), (2, 3)): z = (w.kind.eq('players only') & f_ & ~w.best_ball & (lo_ == p) & (hi_ == q)).to_numpy(); s_ = np.where(w.n0[z] > w.n1[z], 1, -1); few[f'{key} {q} for {p}'] = [float(np.exp(np.median(r[z] * s_))), int(z.sum())]
    print('many over few with labels', few)
    c.save('balance.json', {'_meta': {'label': 'REAL', 'unit': 'log price; multiply a rank: (rank + 12) x exp(-effect / a)', 'steepness': steep, 'trades': n, 'intervals': f'{B} bootstrap draws of leagues; they do not cover that only three draft classes were seen'}, 'averageLabelOfAPlayer': mid, 'manyOverFewWithLabels': few, 'effects': {nm: {'log': th[j], 'ci': [lo[j], hi[j]], 'trades': nt[j]} for j, nm in enumerate(names)}, 'medianAbsLogRatioAfterFit': float(np.median(np.abs(r)))})
    np.save(c.TMP / 'theta.npy', th); out = {}
    for key in ('superflex', 'oneqb'):
        out[key] = {}
        for k, v in T[key].items(): z = np.array([x[key][k] for x in tabs]); l, h = np.percentile(z, [2.5, 97.5], axis=0); out[key][k] = {'rank': v.round(1).tolist(), 'rankLo': l.round(1).tolist(), 'rankHi': h.round(1).tolist()}
    (c.TMP / 'pick_table.json').write_text(json.dumps(out)); f4 = lambda v: [round(float(v[i]), 0) for i in (0, 2, 5, 8, 11, 17, 23, 35)]
    for key in out: print(key, 'slots 1.01 1.03 1.06 1.09 1.12 2.06 2.12 3.12'); [print('  ', k, f4(v['rank']) if not k.startswith('next') else v['rank']) for k, v in out[key].items()]


if __name__ == '__main__':
    main()
