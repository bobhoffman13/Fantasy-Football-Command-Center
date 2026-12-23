"""PART 3 (REAL): what the NFL Draft does to a rookie's consensus value, what predicts outcomes, and whether timing pays.
1QB overall page: classes 2019-2026 (8). Raw Superflex page: classes 2021-2026 (6). Outcomes need finished seasons.
Writes results/part3_window.json.   Run: python3 -W ignore research/ffcc-2027/c-picks/07_part3_window.py
"""
import importlib, json
import numpy as np
import pandas as pd
from scipy import stats
import lib as L
import rookie_window as R
P1 = importlib.import_module('03_part1_capital')
PG = {'oneqb': 'one', 'sf': 'sf'}
GR = [(1, 3), (4, 8), (9, 12), (13, 24), (25, 36)]
lab = lambda a, b: f'{a}-{b}'


def geo(r):
    """Geometric mean of class-level ratios with a t interval on the logs."""
    r = pd.Series(r).replace([np.inf, 0], np.nan).dropna(); z = np.log(r); k = len(z)
    if k < 3:
        return dict(classes=k, ratio=float(np.exp(z.mean())) if k else None, ci95=[None, None])
    h = stats.t.ppf(.975, k - 1) * z.std(ddof=1) / np.sqrt(k)
    return dict(classes=k, ratio=float(np.exp(z.mean())), ci95=[float(np.exp(z.mean() - h)), float(np.exp(z.mean() + h))], classes_up=int((r > 1).sum()), by_class={int(c): float(v) for c, v in r.items()})


def ratio(d, a, b):
    g = d.groupby('cls').agg(a=(a, 'sum'), b=(b, 'sum')); return g.b / g.a


def moves(w, page):
    """Change in value from the last snapshot before the draft to about two weeks after it."""
    a, b = f'v_{page}_pre', f'v_{page}_post'
    d = w[w[a].notna() & w[b].notna()].copy(); out = {}
    d['r0'] = d.groupby('cls')[a].rank(ascending=False, method='first'); d['r1'] = d.groupby('cls')[b].rank(ascending=False, method='first')
    out['class_total'] = geo(ratio(d, a, b))
    # A pick, not a prospect, is what most leagues can trade in spring: compare the k-th best on each date
    out['slot_value_post_over_pre'] = {}
    for lo, hi in GR + [(1, 12), (1, 24)]:
        x = d[d.r0.between(lo, hi)].groupby('cls')[a].sum(); y = d[d.r1.between(lo, hi)].groupby('cls')[b].sum(); out['slot_value_post_over_pre'][lab(lo, hi)] = geo(y / x)
    # the same PROSPECTS, chosen only on what was known before the draft
    out['same_prospects_by_predraft_rank'] = {lab(lo, hi): geo(ratio(d[d.r0.between(lo, hi)], a, b)) for lo, hi in GR + [(1, 24)]}
    top = d[(d.r0 <= 36) | (d.r1 <= 36)].copy(); top['lr'] = np.log((top[b] + 25) / (top[a] + 25)); known = d[d.r0 <= 24].copy(); known['lr'] = np.log((known[b] + 25) / (known[a] + 25))
    desc = lambda g: dict(n=len(g), ratio_of_sums=float(g[b].sum() / max(g[a].sum(), 1)), median_ratio=float(np.exp(g.lr.median())), p10=float(np.exp(g.lr.quantile(.1))), p90=float(np.exp(g.lr.quantile(.9))), share_up=float((g.lr > 0).mean()), sd_log=float(g.lr.std()))
    out['by_position_predraft_top24'] = {p: dict(desc(g), class_level=geo(ratio(g, a, b))) for p, g in known.groupby('pos')}
    rd = lambda q: np.where(q['round'].isna(), 'undrafted', np.where(q['round'] == 1, 'round 1', np.where(q['round'] == 2, 'round 2', np.where(q['round'] == 3, 'round 3', 'rounds 4-7'))))
    known['rd'] = rd(known); out['by_draft_round_predraft_top24'] = {r: dict(desc(g), class_level=geo(ratio(g, a, b))) for r, g in known.groupby('rd')}
    out['by_position_and_round_predraft_top24'] = {f'{p} {r}': desc(g) for (p, r), g in known.groupby(['pos', 'rd']) if len(g) >= 4}
    # how strongly does value follow the draft-capital SURPRISE (actual pick versus what the pre-draft rank implied)?
    k = d[d.r0 <= 36].copy(); k['pk'] = k['pick'].fillna(300); k['lr'] = np.log((k[b] + 25) / (k[a] + 25)); res = []
    for c in k.cls.unique():                                   # expected pick from other classes only
        tr, te = k[k.cls != c], k[k.cls == c]; X = lambda q: np.c_[np.ones(len(q)), np.log(q.r0), *(q.pos == p for p in ('QB', 'RB', 'TE'))].astype(float)
        be = np.linalg.lstsq(X(tr), np.log(tr.pk), rcond=None)[0]; res.append(te.assign(sur=X(te) @ be - np.log(te.pk)))   # positive = went earlier than expected
    k = pd.concat(res); s = [stats.linregress(g.sur, g.lr) for _, g in k.groupby('cls')]
    out['draft_capital_surprise'] = dict(meaning='value change (log) per log-unit of being drafted earlier than the pre-draft rank implied; 0.69 = half the pick number', slope=L.boot_mean_ci([x.slope for x in s]), r=float(np.mean([x.rvalue for x in s])), n=len(k))
    return out


def timeline(page, classes):
    """Value of the k-th best class member through spring and summer, relative to two weeks after the draft."""
    x = R.store(); out = {}
    for off in (-60, -45, -30, -14, -2, 12, 30, 45, 75, 120):
        rows = {}
        for c in classes:
            T = pd.Timestamp(L.DRAFT_START[c]); m = set(WIN[WIN.cls == c].pid)
            q = {}
            for o in (off, 12):
                t = T + pd.Timedelta(days=o); r = R.snap(x, page, 'before' if o < 0 else 'after', t)
                if r is None or abs((r[0] - t).days) > 16:
                    break
                v = np.sort(L.value(r[1][r[1].pid.isin(m)].ecr.values))[::-1]; q[o] = np.r_[v, np.zeros(40)][:36]
            if len(q) == (1 if off == 12 else 2):
                for lo, hi in ((1, 3), (4, 12), (13, 24)):
                    rows.setdefault(lab(lo, hi), {})[c] = q[off][lo - 1:hi].sum() / q[12][lo - 1:hi].sum()
        out[str(off)] = {g: dict(mean=float(np.mean(list(v.values()))), lo=float(min(v.values())), hi=float(max(v.values())), classes=len(v)) for g, v in rows.items()}
    return out


def capital_score(w, fmt):
    """Expected 3-year points above replacement from position and pick, fitted on classes <= y-3 (no look-ahead)."""
    a = P1.load(); col = f'par3_{fmt}'; out = pd.Series(np.nan, index=w.index)
    for c in sorted(w.cls.unique()):
        tr = a[(a.cls <= c - 3) & (a.cls >= 2005)]
        for p in L.POS:
            q = tr[tr.pos == p]; X = np.c_[np.ones(len(q)), np.log(q['pick'])]; b = np.array([np.log(q[col].mean() + 1), 0.0])
            for _ in range(60):                                # Poisson quasi-likelihood on log(pick)
                mu = np.exp(np.clip(X @ b, -10, 8)); st = np.linalg.solve(X.T @ (X * mu[:, None]) + 1e-6 * np.eye(2), X.T @ (q[col].values - mu)); b += np.clip(st, -1, 1)
            i = (w.cls == c) & (w.pos == p); out[i] = np.exp(b[0] + b[1] * np.log(w.loc[i, 'pick'].fillna(300)))
    return out


def prediction(w, fmt):
    """Within-class rank correlation of each signal with later outcomes, on the same players: top 48 before OR after the draft."""
    page = PG[fmt]; d = w[w[f'v_{page}_pre'].notna() & w[f'v_{page}_post'].notna()].copy()
    for s in ('pre', 'post'):
        d[s] = d[f'v_{page}_{s}'] + 1e-6 * d[f'rk_{s}'].fillna(200).rsub(200)       # rookie page order breaks ties among unranked
        d[f'k_{s}'] = d.groupby('cls')[s].rank(ascending=False, method='first')
    d = d[(d.k_pre <= 48) | (d.k_post <= 48)].copy(); d['pick number'] = -d['pick'].fillna(300); d['capital curve'] = capital_score(d, fmt)
    sig = {'pre-draft rank': 'pre', 'post-draft rank': 'post', 'pick number': 'pick number', 'capital + position curve': 'capital curve'}
    out = {}
    tg = {'points year 1': f'p1_{fmt}', 'points year 2': f'p2_{fmt}', 'points year 3': f'p3_{fmt}', 'points years 1-3': f'par3_{fmt}', 'value after 1 year': f'v_{page}_y1', 'value after 2 years': f'v_{page}_y2', 'value after 3 years': f'v_{page}_y3'}
    lastc = {'points year 1': 2025, 'points year 2': 2024, 'points year 3': 2023, 'points years 1-3': 2023, 'value after 1 year': 2025, 'value after 2 years': 2024, 'value after 3 years': 2023}
    for t, c in tg.items():
        q = d[(d.cls <= lastc[t]) & d[c].notna()]; r = {n: {int(k): stats.spearmanr(g[s], g[c]).statistic for k, g in q.groupby('cls')} for n, s in sig.items()}
        out[t] = dict(n=len(q), classes=q.cls.nunique(), spearman={n: float(np.mean(list(v.values()))) for n, v in r.items()},
                      post_minus_pre=L.boot_mean_ci([r['post-draft rank'][k] - r['pre-draft rank'][k] for k in r['pre-draft rank']]),
                      post_minus_capital=L.boot_mean_ci([r['post-draft rank'][k] - r['capital + position curve'][k] for k in r['pre-draft rank']]),
                      pre_minus_capital=L.boot_mean_ci([r['pre-draft rank'][k] - r['capital + position curve'][k] for k in r['pre-draft rank']]))
    # does one signal add to another? within-class regression of outcome ranks on signal ranks
    q = d[d.cls <= 2023].copy(); z = lambda s: q.groupby('cls')[s].transform(lambda v: (v.rank() - v.rank().mean()) / v.rank().std())
    Z = {n: z(s) for n, s in sig.items()}; y = z(f'par3_{fmt}'); joint = {}
    for nm, use in {'pre + post': ['pre-draft rank', 'post-draft rank'], 'capital curve + post': ['capital + position curve', 'post-draft rank'], 'all three': ['pre-draft rank', 'post-draft rank', 'capital + position curve']}.items():
        co = [np.linalg.lstsq(np.column_stack([Z[u][i] for u in use]), y[i], rcond=None)[0] for _, i in q.groupby('cls').groups.items()]
        joint[nm] = {u: L.boot_mean_ci([c[j] for c in co]) for j, u in enumerate(use)}
    out['joint_weights_points_years_1_3'] = joint
    return out


def overreaction(w, page, fmt):
    """Do players whose value jumped at the draft give it back? Later value versus post-draft price, by size of the draft move."""
    d = w[(w.cls <= 2025) & w[f'v_{page}_pre'].notna() & w[f'v_{page}_post'].notna() & w[f'v_{page}_y1'].notna()].copy()
    d['k'] = d.groupby('cls')[f'v_{page}_post'].rank(ascending=False, method='first'); d['k0'] = d.groupby('cls')[f'v_{page}_pre'].rank(ascending=False, method='first')
    d = d[d.k <= 36].copy(); d['jump'] = np.log(d.k0 / d.k)                          # rank gain inside the class
    d['later'] = np.log((d[f'v_{page}_y1'] + 100) / (d[f'v_{page}_post'] + 100)); sl = []
    for _, g in d.groupby('cls'):
        X = np.c_[np.ones(len(g)), g.jump, np.log(g.k)]; sl.append(np.linalg.lstsq(X, g.later, rcond=None)[0][1])
    hi, lo = d[d.jump >= np.log(1.5)], d[d.jump <= -np.log(1.5)]; f_ = lambda q: geo(ratio(q, f'v_{page}_post', f'v_{page}_y1'))
    return dict(slope_later_return_on_draft_jump=L.boot_mean_ci(sl), risers_first_year=dict(n=len(hi), **f_(hi)), fallers_first_year=dict(n=len(lo), **f_(lo)), note='riser/faller = class rank improved/worsened by at least 1.5x at the draft, among the post-draft top 36')


if __name__ == '__main__':
    w = pd.read_parquet(L.CACHE / 'windows.parquet'); WIN = w
    res = {'_meta': dict(evidence='REAL', price='FantasyPros expert consensus, not trades', classes={'oneqb': [2019, 2026], 'sf': [2021, 2026]}, snapshots=json.loads((L.CACHE / 'window_dates.json').read_text()))}
    for fmt, page in PG.items():
        q = w[w.cls >= (2019 if fmt == 'oneqb' else 2021)]
        res[fmt] = dict(draft_move=moves(q, page), timeline_slot_value_relative_to_day12=timeline(page, sorted(q.cls.unique())), prediction=prediction(q[q.cls <= 2025], fmt), overreaction=overreaction(q, page, fmt))
    L.save('part3_window.json', res)
    for fmt in PG:
        r = res[fmt]; m = r['draft_move']; f2 = lambda v: (round(v['ratio'], 2), [round(x, 2) for x in v['ci95']] if v['ci95'][0] else None, f"{v.get('classes_up')}/{v['classes']}")
        print('=====', fmt); print('class total', f2(m['class_total']), {k: round(v, 2) for k, v in m['class_total']['by_class'].items()})
        print('slot post/pre', {k: f2(v) for k, v in m['slot_value_post_over_pre'].items()}); print('same prospects', {k: f2(v) for k, v in m['same_prospects_by_predraft_rank'].items()})
        for t in ('by_position_predraft_top24', 'by_draft_round_predraft_top24'):
            for k, v in m[t].items():
                print('  ', k, 'n', v['n'], 'sum ratio', round(v['ratio_of_sums'], 2), 'median', round(v['median_ratio'], 2), 'p10-p90', round(v['p10'], 2), round(v['p90'], 2), 'up', round(v['share_up'], 2), 'class-level', f2(v['class_level']))
        print('pos x round', {k: (v['n'], round(v['median_ratio'], 2), round(v['share_up'], 2)) for k, v in m['by_position_and_round_predraft_top24'].items()})
        print('surprise', m['draft_capital_surprise'])
        print('timeline', {o: {g: (round(v['mean'], 2), round(v['lo'], 2), round(v['hi'], 2), v['classes']) for g, v in t.items()} for o, t in r['timeline_slot_value_relative_to_day12'].items()})
        for t, v in r['prediction'].items():
            if 'spearman' in v:
                print('  ', t, 'n', v['n'], 'cls', v['classes'], {k: round(x, 3) for k, x in v['spearman'].items()}, '| post-pre', round(v['post_minus_pre']['mean'], 3), np.round(v['post_minus_pre']['t'], 3), '| post-cap', round(v['post_minus_capital']['mean'], 3), np.round(v['post_minus_capital']['t'], 3), '| pre-cap', round(v['pre_minus_capital']['mean'], 3), np.round(v['pre_minus_capital']['t'], 3))
        print('joint', {k: {u: (round(x['mean'], 2), np.round(x['t'], 2).tolist()) for u, x in v.items()} for k, v in r['prediction']['joint_weights_points_years_1_3'].items()})
        print('overreaction', json.dumps(L.clean(r['overreaction'])))
