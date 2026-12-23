"""How many observations before a personal number about a manager beats the league average?   -> results/evidence.json

Usage: python -W ignore research/ffcc-2027/d-trades/evidence.py   (needs r-real-leagues/markets/build.py to have written its working files; about 30 seconds)
1. Chance of a yes. A raw personal rate from n offers has error p(1-p)/n; the league average has error tau^2 (tau = how much managers really differ). Break-even n = p(1-p)/tau^2.
   Offers that were refused are in no public archive, so p and tau are ASSUMED and shown as a table.
2. Does a manager systematically pay too much? REAL: margin (log value received / value given) of player-only trades; tau from pairs of different trades of the same manager.
3. How many offers does a simple pooled model need before it beats "everybody says yes equally often"? Simulation with the REAL strength of the direction signal.
"""
import json, os, pathlib
import numpy as np, pandas as pd
HERE = pathlib.Path(__file__).resolve().parent; R1 = pathlib.Path(os.environ.get('FFCC_R1_TMP', '/tmp/r1-markets')); rng = np.random.default_rng(4); out = {}
out['chanceOfAYes'] = {'label': 'ASSUMED acceptance rate and spread, exact formula', 'offersPerManagerUntilRawRateBeatsAverage': {f'average {int(100*p)}%': {f'managers differ by {int(100*t)} points (sd)': int(np.ceil(p * (1 - p) / t ** 2)) for t in (.03, .05, .1, .15)} for p in (.1, .2, .3)}, 'note': 'a rate pulled towards the average is never worse than the average, but with n offers it removes only n / (n + break-even) of the error'}
# --- 2. margins
A = pd.read_parquet(R1 / 'assets.parquet'); A = A[~A.best_ball & (A.cls == 'player')]; T = pd.read_parquet(R1 / 'trades.parquet'); ok = T[(T.kind == 'players only') & (T.unranked == 0) & ~T.best_ball].trade_id; A = A[A.trade_id.isin(ok) & A.rk1.notna()].copy()
A['v'] = np.where(A.sf & A.rkS.notna(), (A.rkS + 12) ** -1.333, (A.rk1 + 12) ** -1.498)            # price curves measured by r-real-leagues/markets
w = A.groupby(['trade_id', 'league_id', 'receiver', 'giver', 'year']).v.sum().reset_index(); w = w[w.groupby('trade_id').trade_id.transform('size') == 2]; o = w[['trade_id', 'receiver', 'v']].rename(columns={'receiver': 'giver', 'v': 'gave'}); m = w.merge(o, on=['trade_id', 'giver']); m['x'] = np.log(m.v / m.gave).clip(-2, 2); m['who'] = m.league_id.astype(str) + '.' + m.receiver.astype(str)
g = m.groupby(['league_id', 'who']).x.agg(s='sum', n='count', q=lambda q: (q ** 2).sum()).reset_index(); g = g[g.n > 1]; g['a'] = (g.s ** 2 - g.q) / g.n; g['b'] = g.n - 1; L = g.groupby('league_id')[['a', 'b']].sum().to_numpy()
tau2 = lambda q: float(q[:, 0].sum() / q[:, 1].sum())   # mean product over pairs of different trades of one manager, weighted by trades - 1; whole leagues resampled
bs = [tau2(L[rng.integers(0, len(L), len(L))]) for _ in range(1000)]
t2, tot = tau2(L), float((m.x ** 2).mean()); n = m.groupby('who').size(); hi = float(np.quantile(bs, .975))
out['paysTooMuch'] = {'label': 'REAL', 'trades': int(m.trade_id.nunique()), 'managers': int(m.who.nunique()), 'managersWithTwoOrMore': int((n > 1).sum()), 'spreadOfOneTrade_sdLog': round(tot ** .5, 3), 'betweenManagerVariance': [round(x, 4) for x in (t2, np.quantile(bs, .025), hi)], 'shareOfVarianceThatIsTheManager': [round(x / tot, 3) for x in (t2, np.quantile(bs, .025), hi)], 'tradesUntilPersonalAverageBeatsZero': None if t2 <= 0 else int(np.ceil((tot - t2) / t2)), 'atLeast': int(np.ceil((tot - hi) / max(hi, 1e-9)))}
d = json.loads((HERE.parent / 'r-real-leagues/behaviour/results/behaviour_params.json').read_text())['activity_per_team']['2020']; out['tradesPerManagerAndYear'] = {'label': 'REAL (r-real-leagues/behaviour)', 'inSeasonMean': d['trades_season']['mean'], 'beforeSeasonMean': d['trades_pre']['mean'], 'inSeasonQuartiles': [d['trades_season'][k] for k in ('q25', 'q50', 'q75')]}
# --- 3. pooled model
auc = json.loads((HERE / 'results' / 'real_accept_auc.json').read_text())['tests']['partner']['all']['auc']['everything together'][0]
from scipy.stats import norm
slope = np.sqrt(2) * norm.ppf(auc); sig = lambda z: 1 / (1 + np.exp(-z)); ll = lambda y, p: -(y * np.log(p) + (1 - y) * np.log(1 - p)); pool = {}
def fit(X, y, l=1.0):
    b = np.zeros(X.shape[1]); R = np.eye(X.shape[1]) * l; R[0, 0] = 1e-6
    for _ in range(12): p = sig(X @ b); b -= np.linalg.solve((X * (p * (1 - p))[:, None]).T @ X + R, X.T @ (p - y) + R @ b)
    return b
for N in (10, 25, 50, 100, 200, 400):
    win, gain = [], []
    for _ in range(400):
        x = rng.normal(size=(N + 2000, 1)); u = rng.normal(0, .5, 11)[rng.integers(0, 11, N + 2000)]; p = sig(-1.5 + slope * x[:, 0] + u); y = (rng.random(N + 2000) < p).astype(float); X = np.c_[np.ones(len(x)), x]; tr, te = slice(0, N), slice(N, None); q0 = np.clip((y[tr].sum() + 1) / (N + 5), .01, .99); b = fit(X[tr], y[tr]); g = ll(y[te], q0).mean() - ll(y[te], np.clip(sig(X[te] @ b), .01, .99)).mean(); win.append(g > 0); gain.append(g)
    pool[N] = {'modelBeatsAverage': round(float(np.mean(win)), 2), 'averageGainLogLoss': round(float(np.mean(gain)), 4)}
out['pooledModel'] = {'label': 'SYNTHETIC offers; strength of the signal REAL, average acceptance 20% ASSUMED', 'aucOfSignal': auc, 'offersInTheWholeLeague': pool}
(HERE / 'results' / 'evidence.json').write_text(json.dumps(out, indent=1)); print(json.dumps(out, indent=0)[:3500])
