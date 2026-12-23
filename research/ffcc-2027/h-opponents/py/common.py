"""Shared pieces of workstream H. Manager-level tables stay in $FFCC_H_TMP (default /tmp/h-opponents/cache); the repository gets aggregates only."""
from __future__ import annotations
import json, os, pathlib, sys
import numpy as np, pandas as pd
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'shared' / 'py'))
import ffdata as f, realleagues as r  # noqa: E402
TMP = pathlib.Path(os.environ.get('FFCC_H_TMP', '/tmp/h-opponents/cache')); TMP.mkdir(parents=True, exist_ok=True)
RES = HERE.parent / 'results'; RES.mkdir(exist_ok=True)
POS = ['QB', 'RB', 'WR', 'TE']
T0 = pd.Timestamp('2019-02-10')          # start of the first 4-week period
WEEK1 = {2019: pd.Timestamp('2019-09-05'), 2020: pd.Timestamp('2020-09-10')}


def save(name, obj):
    def c(o):
        if isinstance(o, dict): return {str(k): c(v) for k, v in o.items()}
        if isinstance(o, (list, tuple, np.ndarray)): return [c(v) for v in o]
        if isinstance(o, (bool, np.bool_)): return bool(o)
        if isinstance(o, (int, np.integer)): return int(o)
        if isinstance(o, (float, np.floating)): return None if not np.isfinite(o) else round(float(o), 4)
        return o
    (RES / name).write_text(json.dumps(c(obj), indent=1) + '\n', encoding='utf8')


def nested(d, x='x', lg='lg', m='m'):
    """Per-league sums for a nested one-way random-effects analysis (events in managers in leagues)."""
    g = d.groupby([lg, m], sort=False)[x].agg(['size', 'sum', lambda v: float((v * v).sum())]); g.columns = ['n', 's', 'q']
    g['ssw'] = g.q - g.s ** 2 / g.n; g['n2'] = g.n ** 2; g['b'] = g.s ** 2 / g.n
    L = g.groupby(level=0).agg(N=('n', 'sum'), M=('n', 'size'), S=('s', 'sum'), ssw=('ssw', 'sum'), n2=('n2', 'sum'), b=('b', 'sum'))
    L = L[L.M >= 4]; L['ssb'] = L.b - L.S ** 2 / L.N; L['c'] = L.n2 / L.N
    return L


def components(L, w=None):
    """(within-manager variance, between-manager variance inside a league, k). w: league weights of one bootstrap draw."""
    w = np.ones(len(L)) if w is None else w
    s = lambda c: float((w * L[c].to_numpy()).sum())
    s2 = s('ssw') / max(1e-9, s('N') - s('M')); dfb = s('M') - w.sum()
    n0 = (s('N') - s('c')) / dfb; t2 = (s('ssb') / dfb - s2) / n0
    return s2, t2


def draws(n_lg, n=1000, seed=7):
    rng = np.random.default_rng(seed)
    for _ in range(n): yield np.bincount(rng.integers(0, n_lg, n_lg), minlength=n_lg).astype(float)


def icc(d, n=600, **kw):
    """Share of one event that belongs to the person, and k = events at which a manager's own record deserves weight one half."""
    L = nested(d, **kw); s2, t2 = components(L); p = t2 / (t2 + s2)
    b = np.array([(lambda a, c: c / (a + c))(*components(L, w)) for w in draws(len(L), n)])
    lo, hi = np.percentile(b, [2.5, 97.5]); k = lambda v: (1 - v) / v if v > 1e-4 else np.inf
    return {'share_of_one_event': p, 'ci': [lo, hi], 'k': k(p), 'k_ci': [k(hi), k(lo)], 'managers': int(L.M.sum()), 'events': int(L.N.sum()), 'leagues': len(L), 'within_var': s2, 'between_var': max(t2, 0)}


def ci_ratio(num, den, lg, n=1000):
    """Ratio of sums with a league bootstrap. num, den: arrays aligned with lg."""
    g = pd.DataFrame({'l': lg, 'a': num, 'b': den}).groupby('l').sum().to_numpy()
    v = [(w @ g[:, 0]) / (w @ g[:, 1]) for w in draws(len(g), n)]
    return float(g[:, 0].sum() / g[:, 1].sum()), [float(x) for x in np.percentile(v, [2.5, 97.5])]


def auc(score, y):
    from scipy.stats import rankdata
    y = np.asarray(y, bool); a, b = y.sum(), (~y).sum()
    return np.nan if not a or not b else (rankdata(score)[y].sum() - a * (a + 1) / 2) / (a * b)
