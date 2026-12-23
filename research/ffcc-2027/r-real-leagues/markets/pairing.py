"""Which price system fits real trades? A good one makes the two REAL sides of a trade recognisable among look-alikes.

For each side of a trade: 20 candidate partners = the real other side + 19 sides of the same shape from other trades of the same format and month.
A price system gives every side a log price x. The matching rule u(y | x) = a*x*y - b*y*y/2 + c*y is the exact likelihood ratio when both sides are noisy
views of one deal value; a, b, c are fitted per trade shape on training leagues, so no price system profits from its scale or offset.
x is a Box-Cox transform (exponent gamma, fitted) of minus the log value: disagreement about a star is small and about a bench player large, and without this
step a curve wins only because it happens to even out that noise, not because it prices packages better.
A fitted share eps of trades is allowed to have nothing to do with value (injury news, roster dumps), otherwise a few odd trades decide the comparison.
Everything is scored on leagues that were not used for fitting (5 folds by league).
"""
import numpy as np, pandas as pd, numba as nb
from scipy.optimize import minimize
import common as c

K = 20


@nb.njit(cache=True)
def _nll(x, anchor, cand, cls, crit, gx, gc, ll, rk, eps):
    N, M = cand.shape; u = np.empty(M); loss = 0.0; geps = 0.0
    for i in range(N):
        xa = x[anchor[i]]; s = cls[i]; a, b, q = crit[s, 0], crit[s, 1], crit[s, 2]; m = -1e300
        for k in range(M):
            y = x[cand[i, k]]; u[k] = a * xa * y - .5 * b * y * y + q * y
            if u[k] > m: m = u[k]
        Z = 0.0
        for k in range(M): Z += np.exp(u[k] - m)
        P0 = np.exp(u[0] - m) / Z; mix = (1 - eps) * P0 + eps / M; ll[i] = np.log(mix); loss -= ll[i]; f = (1 - eps) * P0 / mix; geps -= (1. / M - P0) / mix; r = 0.0
        for k in range(M):
            y = x[cand[i, k]]; d = f * (np.exp(u[k] - m) / Z - (k == 0)); gx[cand[i, k]] += d * (a * xa - b * y + q); gx[anchor[i]] += d * a * y
            gc[s, 0] += d * xa * y; gc[s, 1] -= .5 * d * y * y; gc[s, 2] += d * y
            if k > 0: r += 1.0 if u[k] > u[0] else (.5 if u[k] == u[0] else 0.0)
        rk[i] = r
    return loss, geps


class Sides:
    """Two sides per trade; assets in one flat table with column `sid` (side id = 2 * trade index + side)."""
    def __init__(self, a: pd.DataFrame, w: pd.DataFrame, seed=c.SEED):
        w = w.reset_index(drop=True); self.w = w; idx = pd.Series(w.index, w.trade_id); a = a[a.trade_id.isin(w.trade_id)].copy(); a['sid'] = 2 * a.trade_id.map(idx).to_numpy() + a.side.to_numpy()
        self.a = a.sort_values('sid').reset_index(drop=True); self.sid = self.a.sid.to_numpy(np.int64); self.n = 2 * len(w)
        pl = np.bincount(self.sid, self.a.cls.eq('player'), self.n).astype(int); al = np.bincount(self.sid, minlength=self.n); self.npl, self.nas = pl, al; code = pl * 20 + (al - pl); other = code.reshape(-1, 2)[:, ::-1].ravel()
        self.month = np.repeat(w.day.dt.to_period('M').astype(str).to_numpy(), 2); self.fmt = np.repeat(w.sf.to_numpy(), 2); self.lg = np.repeat(w.league_id.to_numpy(), 2)
        self.code, self.other = code, other; self.fold = pd.util.hash_array(self.lg.astype('int64')) % 5
        j = self.a.groupby('sid').cumcount(); P = np.full((self.n, 8), -1); q = pd.factorize(self.a.pid.fillna('pick'))[0]; q = np.where(self.a.cls.eq('player'), q, -1); ok = (j < 8).to_numpy(); P[self.sid[ok], j[ok]] = q[ok]; self.P = P
        big = np.minimum(al, 3); o = big.reshape(-1, 2)[:, ::-1].ravel(); self.cls = {(1, 1): 0, (1, 2): 1, (2, 1): 2, (1, 3): 3, (3, 1): 4, (2, 2): 5}; self.cls = np.array([self.cls.get((x, y), 6) for x, y in zip(big, o)]); self.rng = np.random.default_rng(seed)

    def candidates(self, mask):
        """anchor ids and a K-column candidate matrix (column 0 = the real partner), all drawn from sides where mask is True."""
        ids = np.flatnonzero(mask); q = pd.DataFrame({'sid': ids, 'm': self.month[ids], 'f': self.fmt[ids], 's': self.code[ids], 'o': self.other[ids]}); anchors, C = [], []
        levels = [['f', 's', 'o', 'm'], ['f', 's', 'o']]; pools = [{k: g.sid.to_numpy() for k, g in q.groupby(l)} for l in levels]
        for (f, s, o, m), g in q.groupby(['f', 's', 'o', 'm']):
            pool = pools[0].get((f, o, s, m), np.empty(0, int)); pool = pool if len(pool) >= 30 else pools[1].get((f, o, s), np.empty(0, int))
            if len(pool) < 30: continue
            x = g.sid.to_numpy(); d = pool[self.rng.integers(0, len(pool), (len(x), K - 1))]
            for _ in range(12):
                bad = (d // 2 == x[:, None] // 2) | ((self.P[x][:, None, :, None] == self.P[d][:, :, None, :]) & (self.P[x][:, None, :, None] >= 0)).any((2, 3))
                if not bad.any(): break
                d[bad] = pool[self.rng.integers(0, len(pool), int(bad.sum()))]
            anchors.append(x); C.append(np.column_stack([x ^ 1, d]))
        return np.concatenate(anchors), np.concatenate(C)


def fit_eval(S: Sides, model, folds=None, l2=0.0, warm=None):
    """model(theta) -> (g, G) with g = log price per asset and G = d g / d theta (or None). Extra ridge parameters per group: model.groups = (index per asset, size).
    Returns held-out log likelihood, rank and anchor per row, plus the parameters of each fold."""
    out, pars = [], []
    for k, (tr, te) in enumerate(folds):
        nt, nc = len(model.start), int(S.cls.max()) + 1; ng = model.groups[1] if model.groups else 0; ix = nt + 3 * nc                    # layout: theta, critic, gamma, logit eps, group effects

        def side_logs(th, dl):
            g, G = model(th); g = g + dl[model.groups[0]] if ng else g; e = np.exp(g); V = np.bincount(S.sid, e, S.n); return g, G, e, V

        def run(p, D, grad=True):
            th, crit, gam, eps, dl = p[:nt], p[nt:ix].reshape(nc, 3), p[ix], 1 / (1 + np.exp(-p[ix + 1])), p[ix + 2:]; g, G, e, V = side_logs(th, dl); l = 1. - np.log(np.maximum(V, 1e-12)); lp = np.logaddexp(0, l); lpg = lp ** gam; x = -(lpg - 1) / gam / 2.
            gx, gc, ll, rk = np.zeros(S.n), np.zeros((nc, 3)), np.zeros(len(D[0])), np.zeros(len(D[0])); loss, geps = _nll(x, D[0], D[1], S.cls[D[0]], crit, gx, gc, ll, rk, eps)
            if not grad: return ll, rk
            n = len(D[0]); dgam = (gx * -(lpg * (gam * np.log(lp) - 1) + 1) / gam ** 2 / 2.).sum(); gv = gx * lpg / lp / (1 + np.exp(-l)) / 2.; da = gv[S.sid] * e / np.maximum(V[S.sid], 1e-12); gt = G.T @ da if nt else np.zeros(0); gd = np.bincount(model.groups[0], da, ng) + 2 * l2 * dl if ng else np.zeros(0)
            return (loss + l2 * (dl ** 2).sum()) / n + 1e-4 * (crit ** 2).sum(), np.concatenate([gt, gc.ravel(), [dgam, geps * eps * (1 - eps)], gd]) / n + np.concatenate([np.zeros(nt), 2e-4 * crit.ravel(), np.zeros(2 + ng)])
        p0 = np.concatenate([model.start, np.tile([1., 1., 0.], nc), [.6, -1.5], np.zeros(ng)]) if warm is None else np.concatenate([warm[k], np.zeros(ng)]); r = minimize(run, p0, args=(tr,), jac=True, method='L-BFGS-B', bounds=model.bounds + [(None, None)] * (3 * nc) + [(.05, 2.), (-6, 3)] + [(None, None)] * ng, options={'maxiter': 500, 'maxfun': 700, 'gtol': 1e-8, 'ftol': 1e-10})
        ll, rk = run(r.x, te, False); pars.append(r.x); out.append(pd.DataFrame({'fold': k, 'anchor': te[0], 'll': ll, 'rank': rk}))
    return pd.concat(out, ignore_index=True), pars


class Model:
    def __init__(self, fn, start=(), bounds=(), groups=None): self.fn, self.start, self.bounds, self.groups = fn, np.array(start, float), list(bounds), groups
    def __call__(self, th): return self.fn(th)


def make_folds(S, use=None):
    use = np.ones(S.n, bool) if use is None else use
    return [(S.candidates(use & (S.fold != k)), S.candidates(use & (S.fold == k))) for k in range(5)]


def curves(r, cap=421.):
    """Named one-asset price curves on overall rank r."""
    r = np.asarray(r, float); lr = np.log(r)                                  # every curve is 1 (log 0) near rank 1, so the noise transform sees comparable numbers
    def stretched(t): z = np.exp(t[1] * lr); return -t[0] * z, np.column_stack([-z, -t[0] * z * lr])
    return {'raw rank (straight line)': Model(lambda t: (np.log(np.maximum(cap - r, 1.) / cap), np.zeros((len(r), 0)))),
            'DynastyProcess curve': Model(lambda t: (-0.02343 * r, np.zeros((len(r), 0)))),
            'exponential, own steepness': Model(lambda t: (-t[0] * r, -r[:, None]), [.0234], [(.001, .2)]),
            'power of rank': Model(lambda t: (-t[0] * np.log1p(r / np.exp(t[1])), np.column_stack([-np.log1p(r / np.exp(t[1])), t[0] * r / (r + np.exp(t[1]))])), [2.5, 4.], [(.05, 30), (0, 7)]),
            'stretched exponential': Model(stretched, [.06, .8], [(.001, 3), (.15, 1.6)])}


def score(e: pd.DataFrame, S: Sides, B=400, base=None, seed=1):
    """Share of pairwise wins against look-alikes (chance 50%), top-1 of 20 (chance 5%), information in bits; intervals resample leagues."""
    lg = S.lg[e.anchor.to_numpy()]; u, i = np.unique(lg, return_inverse=True); cols = {'pairwise': 1 - e['rank'] / (K - 1), 'top1': (e['rank'] < .5).astype(float), 'bits': (e.ll + np.log(K)) / np.log(2)}
    if base is not None: cols['bitsVsBase'] = (e.ll - base.ll) / np.log(2); cols['pairwiseVsBase'] = (base['rank'] - e['rank']) / (K - 1)
    n = np.bincount(i, minlength=len(u)); rng = np.random.default_rng(seed); W = rng.multinomial(len(u), np.ones(len(u)) / len(u), B); out = {'n': len(e)}
    for k, v in cols.items():
        s = np.bincount(i, v, len(u)); b = (W @ s) / (W @ n); out[k] = float(v.mean()); out[k + 'Ci'] = [float(z) for z in np.percentile(b, [2.5, 97.5])]
    return out
