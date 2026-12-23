"""Hierarchical (state-space) estimate of a player's scoring level, from his own box scores only.

State     x_t = points per game the player is good for in game t; it drifts: x_{t+1} = x_t + N(0, q^2)
Prior     x_1 ~ N(prior, p0^2), prior = preseason expectation (build_panel.preseason_prior)
Evidence  every game gives TWO noisy readings of x_t: points and expected points (usage), with correlated errors.
          sd of the points error grows with the level: r = a + b * x.
All parameters are learned per position by maximum likelihood on earlier seasons. This is the optimal version of
"shrink the season average toward the preseason expectation, trust recent games a little more".
"""
import numpy as np
import pandas as pd
from scipy.optimize import minimize
from harness import POS

NAMES = ['p0', 'q', 'a', 'b', 'ux', 'rho', 'gx', 'cx']


def tables(h, prior):
    """(player-season, game number) matrices of points and expected points, plus the prior."""
    d = h[['gsis_id', 'season', 'week', 'position', 'pts', 'xfp']].merge(prior, on=['gsis_id', 'season'])
    d = d.sort_values(['gsis_id', 'season', 'week'])
    d['i'] = d.groupby(['gsis_id', 'season']).cumcount()
    return d


def _pack(d):
    ps = d[['gsis_id', 'season', 'prior']].drop_duplicates(['gsis_id', 'season']).reset_index(drop=True)
    ps['row'] = np.arange(len(ps))
    d = d.merge(ps[['gsis_id', 'season', 'row']], on=['gsis_id', 'season'])
    T = int(d.i.max()) + 1
    Y, X = np.full((len(ps), T), np.nan), np.full((len(ps), T), np.nan)
    Y[d.row, d.i], X[d.row, d.i] = d.pts, d.xfp
    return ps, d, Y, X


def _unpack(t):
    p0, q, a, ux = np.exp(t[0]), np.exp(t[1]), np.exp(t[2]), np.exp(t[4])
    return p0, q, a, max(t[3], 0.0), ux, np.tanh(t[5]), t[6], t[7]


def run(theta, prior, Y, X, collect=False):
    """Filter all player-seasons at once. Returns the log likelihood of points and usage and, if asked, the level
    expected BEFORE each game (uses games 1..t-1 only) and its variance."""
    p0, q, a, b, ux, rho, gx, cx = _unpack(theta)
    m, P = prior.astype(float).copy(), np.full(len(prior), p0 ** 2)
    ll, M, V = 0.0, [], []
    for t in range(Y.shape[1]):
        if collect:
            M.append(m.copy()); V.append(P.copy())
        ok = np.isfinite(Y[:, t])
        lv = np.maximum(m, 0.5)
        r = a + b * lv                      # error sd of points
        u = ux * np.sqrt(lv)                # error sd of expected points
        # observation: y = x + e, z = cx + gx * x + w
        S11, S22, S12 = P + r ** 2, gx ** 2 * P + u ** 2, gx * P + rho * r * u
        det = S11 * S22 - S12 ** 2
        e1, e2 = Y[:, t] - m, X[:, t] - cx - gx * m
        i11, i22, i12 = S22 / det, S11 / det, -S12 / det
        quad = e1 * e1 * i11 + 2 * e1 * e2 * i12 + e2 * e2 * i22
        ll -= 0.5 * np.nansum(np.where(ok, np.log(det) + quad, 0.0))
        K1, K2 = P * (i11 + gx * i12), P * (i12 + gx * i22)
        m = np.where(ok, m + K1 * np.nan_to_num(e1) + K2 * np.nan_to_num(e2), m)
        P = np.where(ok, P * (1 - K1 - gx * K2), P) + q ** 2
    if collect:
        M.append(m.copy()); V.append(P.copy())
        return ll, np.array(M).T, np.array(V).T
    return ll


START = {'QB': [3.0, .5, 6.0, .10, 1.2, .5, .9, 1.5], 'RB': [3.0, .7, 2.5, .30, 1.0, .5, .95, .4], 'WR': [2.0, .5, 2.5, .35, 1.0, .5, .95, .4], 'TE': [1.5, .4, 2.0, .40, .9, .5, .95, .4]}


def fit(d, pos):
    ps, _, Y, X = _pack(d)
    s = START[pos]
    t0 = np.array([np.log(s[0]), np.log(s[1]), np.log(s[2]), s[3], np.log(s[4]), np.arctanh(s[5]), s[6], s[7]])
    pr = ps.prior.to_numpy()
    n = np.isfinite(Y).sum()
    f = lambda t: -run(t, pr, Y, X) / n
    r = minimize(f, t0, method='L-BFGS-B', options={'maxiter': 60})
    return r.x


def predict(d, theta):
    """Level expected before every game and after the last one: gsis_id, season, i (games already played), hier, hier_var."""
    ps, _, Y, X = _pack(d)
    _, M, V = run(theta, ps.prior.to_numpy(), Y, X, collect=True)
    n, T = M.shape
    return pd.DataFrame({'gsis_id': np.repeat(ps.gsis_id.to_numpy(), T), 'season': np.repeat(ps.season.to_numpy(), T), 'i': np.tile(np.arange(T), n), 'hier': M.ravel(), 'hier_var': V.ravel()})


def walk_forward(h, prior, first=2018, last=2026, start=2014):
    """prior: gsis_id, season, prior. Parameters for season s come from seasons < s."""
    d = tables(h[h.season >= start], prior)
    out, par = [], {}
    for pos in POS:
        q = d[d.position == pos]
        for s in range(first, last + 1):
            tr = q[(q.season < s) & (q.prior >= {'QB': 8, 'RB': 4, 'WR': 4, 'TE': 3}[pos])]
            th = fit(tr, pos)
            par[(pos, s)] = dict(zip(NAMES, map(float, _unpack(th))))
            out.append(predict(q[q.season == s], th).assign(pos_k=pos))
    return pd.concat(out, ignore_index=True), par
