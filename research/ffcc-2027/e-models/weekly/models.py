"""Contenders for weekly half-PPR points, simplest first. Every fit uses earlier seasons only.

  last, l3, savg   last game, average of the last three games, season average (preseason expectation before game 1)
  std    season-to-date mean shrunk toward a preseason prior
  ewm    exponentially weighted mean shrunk toward the same prior
  xfp    like std, but the in-season evidence is a mix of points and expected points (usage)
  hier   Kalman filter: the statistically optimal version of the three above (kalman.py)
  ridge  linear model on all feature groups
  gbm    LightGBM on all feature groups
Hyperparameters are chosen on seasons before 2021 (tune.py, validation 2018-2020), then frozen.
"""
from __future__ import annotations
import itertools, os
import numpy as np
import pandas as pd
import lightgbm as lgb
from harness import POS, WORK


def features(kind: str) -> list:
    """core = own history, opponent and schedule; inj adds the injury report and vacated usage; veg adds the closing
    betting line (NOT known on Sunday morning, so an upper bound); all = everything."""
    import build_panel as b
    core = [c for g in ('form', 'prior', 'usage', 'snaps', 'xfp', 'team', 'opp', 'bio') for c in b.GROUPS[g]]
    return core + {'core': [], 'inj': b.G_INJ, 'veg': b.G_VEGAS, 'all': b.G_INJ + b.G_VEGAS}[kind]

THR = {'QB': 8.0, 'RB': 4.0, 'WR': 4.0, 'TE': 3.0}


def relevant(d: pd.DataFrame) -> pd.Series:
    """Players someone might start: recent or preseason expectation above a floor, or a job just opened."""
    r = d[['prior', 'ew4_xfp', 'ew4_pts']].max(axis=1)
    return (r >= d.pos.map(THR)) | (d.vac_same >= 5) & (r >= 0.6 * d.pos.map(THR))


# ------------------------------------------------------------------ simple shrinkage models
def _shrink(prior, ev, n, k):
    ev = np.where(np.isfinite(ev), ev, prior)
    return (k * prior + n * ev) / (k + n)


GRID = {'std': [dict(k=k) for k in (1, 2, 3, 4, 5, 6, 8, 10, 14)],
        'ewm': [dict(h=h, k=k) for h in (2, 4, 8) for k in (0.5, 1, 2, 3, 4, 6, 8)],
        'xfp': [dict(w=w, k=k) for w in (0, .25, .5, .6, .7, .8, .9, 1.0) for k in (1, 2, 3, 4, 5, 6, 8, 10)]}


def simple(d, kind, p):
    n = d.std_n.to_numpy(float)
    pr = d.prior.to_numpy(float)
    if kind == 'std':
        return _shrink(pr, d.std_pts.to_numpy(float), n, p['k'])
    if kind == 'ewm':
        return _shrink(pr, d[f"ew{p['h']}_pts"].to_numpy(float), n, p['k'])
    ev = (1 - p['w']) * d.std_pts.to_numpy(float) + p['w'] * d.std_xfp.to_numpy(float)
    return _shrink(pr, ev, n, p['k'])


def fit_simple(d, kind):
    """Grid search per position on the training rows: squared error plus a calibration line."""
    best = {}
    for pos in POS:
        q = d[d.pos == pos]
        y = q.pts.to_numpy(float)
        res = []
        for p in GRID[kind]:
            m = simple(q, kind, p)
            b, a = np.polyfit(m, y, 1)
            res.append((np.mean((y - a - b * m) ** 2), p, a, b))
        best[pos] = min(res, key=lambda r: r[0])[1:]
    return best


def pred_simple(d, kind, best):
    out = np.full(len(d), np.nan)
    for pos, (p, a, b) in best.items():
        i = (d.pos == pos).to_numpy()
        out[i] = a + b * simple(d[i], kind, p)
    return out


# ------------------------------------------------------------------ ridge
def _design(d, cols):
    X = d[cols].copy()
    n = d.std_n.to_numpy(float)
    lam = n / (n + 4)
    # let the weight of the prior and of season evidence change with games played
    for c in [c for c in ('prior', 'std_pts', 'std_xfp', 'ew4_pts', 'ew4_xfp', 'prev_ppg') if c in cols]:
        X[c + '_lam'] = X[c].fillna(d.prior if c != 'prev_ppg' else 0) * lam
    return X


def fit_ridge(d, cols, alpha=100.0):
    """One linear model per position; missing values become the training mean."""
    m = {}
    for pos in POS:
        q = d[d.pos == pos]
        X = _design(q, cols)
        mu, sd = X.mean(), X.std().replace(0, 1).fillna(1)
        Z = ((X - mu) / sd).fillna(0).clip(-6, 6).to_numpy()
        y = q.pts.to_numpy(float)
        A = np.c_[np.ones(len(Z)), Z]
        R = np.eye(A.shape[1]) * alpha; R[0, 0] = 0
        m[pos] = (mu, sd, np.linalg.solve(A.T @ A + R, A.T @ y))
    return m


def pred_ridge(d, cols, m):
    out = np.full(len(d), np.nan)
    for pos, (mu, sd, b) in m.items():
        i = (d.pos == pos).to_numpy()
        if i.any():
            Z = ((_design(d[i], cols) - mu) / sd).fillna(0).clip(-6, 6).to_numpy()
            out[i] = np.c_[np.ones(len(Z)), Z] @ b
    return out


# ------------------------------------------------------------------ LightGBM
GBM = dict(objective='regression', learning_rate=0.03, num_leaves=6, min_data_in_leaf=150, feature_fraction=0.5, bagging_fraction=0.7,
           bagging_freq=1, lambda_l2=20.0, max_bin=127, num_threads=1, verbosity=-1, seed=5, deterministic=True, force_row_wise=True)
ROUNDS = {'QB': 350, 'RB': 400, 'WR': 350, 'TE': 150}   # chosen by tune.py on 2018-2020


def fit_gbm(d, cols, params=None, rounds=None, target='pts', weight=None):
    m = {}
    for pos in POS:
        q = d[d.pos == pos]
        w = None if weight is None else weight[q.index]
        ds = lgb.Dataset(q[cols].astype(float), q[target].astype(float), weight=w, free_raw_data=True)
        m[pos] = lgb.train({**GBM, **(params or {})}, ds, num_boost_round=(rounds or ROUNDS)[pos])
    return m


def pred_gbm(d, cols, m):
    out = np.full(len(d), np.nan)
    for pos, b in m.items():
        i = (d.pos == pos).to_numpy()
        if i.any():
            out[i] = b.predict(d.loc[i, cols].astype(float), num_threads=1)
    return out
