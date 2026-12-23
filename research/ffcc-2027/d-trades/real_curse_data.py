"""REAL inputs for exp-curse.mjs real: per season the preseason consensus, workstream E's own out-of-sample projection (linear and tree), and what happened.

Usage: python -W ignore research/ffcc-2027/d-trades/real_curse_data.py  (needs /tmp/season/s5_oos.parquet from e-models/season). Player level data stays in $FFCC_TRADES_TMP.
Reliability k of a private opinion = slope of (what happened - consensus) on (own - consensus) through zero: the share of the difference that comes true.
"""
import json, os, pathlib
import numpy as np, pandas as pd
TMP = pathlib.Path(os.environ.get('FFCC_TRADES_TMP', '/tmp/d-trades')); S = pathlib.Path(os.environ.get('FFCC_SEASON_TMP', '/tmp/season')); HERE = pathlib.Path(__file__).resolve().parent
d = pd.read_parquet(S / 's5_oos.parquet').dropna(subset=['c', 'own', 'own_tree', 'ppg']); print(d.groupby('season').size().to_dict(), d[['c', 'own', 'own_tree', 'ppg', 'weeks', 'blend', 'w']].describe().round(2).to_string())
rng = np.random.default_rng(3)
def k(x, col='own'): o, t = x[col] - x.c, x.ppg - x.c; o = o - o.mean() * 0; return float((o * t).sum() / (o ** 2).sum())
def ci(x, col):
    ss = x.season.unique(); g = {s: x[x.season == s] for s in ss}; b = [k(pd.concat([g[s] for s in rng.choice(ss, len(ss))]), col) for _ in range(500)]; return [round(k(x, col), 3), round(float(np.quantile(b, .025)), 3), round(float(np.quantile(b, .975)), 3)]
rel = {'linear model': ci(d, 'own'), 'tree model': ci(d, 'own_tree'), 'by position (linear)': {p: ci(d[d.pos == p], 'own') for p in ['QB', 'RB', 'WR', 'TE']}, 'by season (linear)': {int(s): round(k(x), 3) for s, x in d.groupby('season')}, 'typical size of the difference (sd, points per game)': round(float((d.own - d.c).std()), 2), 'miss of the consensus (sd, points per game)': round(float((d.ppg - d.c).std()), 2), 'n': int(len(d)), 'correlation of the two models beyond the consensus': round(float(np.corrcoef(d.own - d.c, d.own_tree - d.c)[0, 1]), 2)}
out = [dict(season=int(s), pos=x.pos.tolist(), cons=x.c.round(3).tolist(), own=x.own.round(3).tolist(), tree=x.own_tree.round(3).tolist(), real=x.ppg.round(3).tolist(), sdOwn=float((x.own - x.c).std()), kBefore=max(0.0, k(d[d.season < s])) if (d.season < s).any() else None) for s, x in d.groupby('season')]
(TMP / 'real_points.json').write_text(json.dumps({'formats': {'half PPR, one season': {'reliability': rel, 'seasons': out}}})); print(json.dumps(rel, indent=0)); print([(o['season'], o['kBefore']) for o in out])
