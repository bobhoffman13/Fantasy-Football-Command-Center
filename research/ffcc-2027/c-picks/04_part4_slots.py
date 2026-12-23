"""PART 4 (REAL): what a rookie slot has been worth, how risky it is, where the curve breaks, and whether it was priced right.
Writes results/part4_slots.json and shared/params/picks.json (aggregates only).
Run: python3 -W ignore research/ffcc-2027/c-picks/04_part4_slots.py   (about 2 minutes)
"""
import json, sys
import numpy as np
import pandas as pd
from scipy import optimize, stats
import lib as L
import slots as S

GROUPS = [(1, 1), (2, 3), (4, 6), (7, 9), (10, 12), (13, 18), (19, 24), (25, 36), (37, 48)]
SL = np.arange(1, 49)
NB = 600 if '--quick' not in sys.argv else 100
lab = lambda a, b: f'{a}-{b}' if a != b else f'{a}'


# ------------------------------------------------------------------ tier probabilities
def fit_tiers(slot, y, w=None):
    """Proportional-odds model of best tier in years 1-3 on log(slot) and slot, both slopes forced to be non-positive."""
    ls, y = np.log(np.asarray(slot, float)), np.asarray(y, int)
    sl = (np.asarray(slot, float) - 1) / 12
    w = np.ones(len(y)) if w is None else np.asarray(w, float)

    def cum(p, ls, sl):
        cut = np.array([p[0], p[0] - np.exp(p[1]), p[0] - np.exp(p[1]) - np.exp(p[2])])
        eta = -np.exp(p[3]) * ls - np.exp(p[4]) * sl
        return 1 / (1 + np.exp(-(cut[None, :] + eta[:, None])))     # P(>=1), P(>=2), P(>=3)

    def nll(p):
        c = cum(p, ls, sl); full = np.c_[np.ones(len(y)), c, np.zeros(len(y))]
        q = np.clip(full[np.arange(len(y)), y] - full[np.arange(len(y)), y + 1], 1e-9, 1)
        return -(w * np.log(q)).sum() + 0.002 * (p ** 2).sum()
    r = optimize.minimize(nll, [3.0, 0.0, 0.3, -0.2, -2.0], method='Nelder-Mead', options=dict(maxiter=4000, xatol=1e-4, fatol=1e-5))
    return r.x, cum


def tier_probs(p, cum, slot=SL):
    c = cum(p, np.log(np.asarray(slot, float)), (np.asarray(slot, float) - 1) / 12)
    return np.c_[1 - c[:, 0], c[:, 0] - c[:, 1], c[:, 1] - c[:, 2], c[:, 2]]   # bust, useful, starter, elite


# ------------------------------------------------------------------ expected value
def groups_of(slot):
    g = np.zeros(len(slot), int)
    for i, (a, b) in enumerate(GROUPS):
        g[(slot >= a) & (slot <= b)] = i
    return g


def ev_curves(d, target='r1'):
    """(price curve, return curve) by slot from a set of classes that have both."""
    d = d[d[target].notna() & d.v0.notna()]
    return S.curve(S.fit_curve(d.slot, d.v0), SL), S.curve(S.fit_curve(d.slot, d[target]), SL)


TG = [(1, 3), (4, 8), (9, 12), (13, 24)]


def forecast_test(d):
    """TIME-ORDERED test. For each class, predict the one-year total return of its slot groups from earlier classes only.
    price      the class's own post-draft consensus price, no adjustment
    price x average premium / x last class / x last two classes: price times how much earlier classes returned on their price
    slot average  the mean return of the slot in earlier classes, ignoring the class's own price
    Error = log(actual group total / predicted)."""
    has = d[d.r1.notna() & d.v0.notna() & (d.slot <= 24)]; cs = sorted(has.cls.unique()); err = {}
    ratio = {c: np.log(g.r1.sum() / g.v0.sum()) for c, g in has.groupby('cls')}
    for c in cs[2:]:
        te = has[has.cls == c]; past = d[(d.cls < c) & d.r1.notna()]; prev = [x for x in cs if x < c]
        lev = S.curve(S.fit_curve(past.slot, past.r1), SL)
        rules = {'price': te.v0, 'price x average premium': te.v0 * np.exp(np.mean([ratio[x] for x in prev])), 'price x last class premium': te.v0 * np.exp(ratio[prev[-1]]),
                 'price x last two premiums': te.v0 * np.exp(np.mean([ratio[x] for x in prev[-2:]])), 'slot average of earlier classes': pd.Series(lev[te.slot.astype(int) - 1], index=te.index)}
        if te.dp.notna().all():
            rules['DynastyProcess formula'] = te.dp
        for nm, pr in rules.items():
            for a_, b_ in TG:
                k = te.slot.between(a_, b_); err.setdefault(nm, []).append((c, np.log(max(te.r1[k].sum(), 1) / pr[k].sum())))
    return dict(test_classes=[int(c) for c in cs[2:]], rules={nm: dict(rmse_log=float(np.sqrt(np.mean([e ** 2 for _, e in v]))), bias_log=float(np.mean([e for _, e in v])),
                bias_by_class={int(c): float(np.mean([e for x, e in v if x == c])) for c in sorted({x for x, _ in v})}) for nm, v in err.items()})


def premium_trend(d, fmt):
    """First-year return on price by class, its trend, and the same ratio on 18 December (the only date the 2026 class has reached)."""
    out = {}
    for lo_, hi_ in ((1, 12), (13, 24), (1, 24)):
        q = d[d.slot.between(lo_, hi_) & d.r1.notna() & d.v0.notna()].groupby('cls').agg(v0=('v0', 'sum'), r1=('r1', 'sum')); r = q.r1 / q.v0
        sp = stats.spearmanr(r.index, r); ls = stats.linregress(r.index, np.log(r))
        out[lab(lo_, hi_)] = dict(by_class={int(k): float(v) for k, v in r.items()}, spearman_with_year=float(sp.statistic), p=float(sp.pvalue), change_per_year=float(np.exp(ls.slope) - 1), slope_p=float(ls.pvalue))
    import rookie_window as R
    x = R.store(); w = pd.read_parquet(L.CACHE / 'windows.parquet'); page = S.PAGE[fmt]; dec = {}
    for c in range(2019, 2027):
        m = w[(w.cls == c) & w[f'{page}_post'].notna()].copy()
        r = R.snap(x, page, 'before', pd.Timestamp(f'{c}-12-18'))
        if m.empty or r is None:
            continue
        m['slot'] = m[f'{page}_post'].rank(method='first'); m = m[m.slot <= 24]
        v = pd.Series(L.value(m.pid.map(r[1].set_index('pid').ecr))).fillna(0)
        dec[c] = dict(date=str(r[0].date()), price_total=float(m[f'v_{page}_post'].sum()), december_total=float(v.sum()), ratio=float(v.sum() / m[f'v_{page}_post'].sum()))
    out['december_check_slots1_24'] = dec
    lev = d[d.r1.notna() & (d.slot <= 24)].groupby('cls').r1.sum(); pr = d[d.v0.notna() & (d.slot <= 24)].groupby('cls').v0.sum()
    j = pd.concat([lev, pr], axis=1).dropna(); e = stats.linregress(np.log(j.v0), np.log(j.r1))
    out['class_strength'] = dict(one_year_return_total={int(k): float(v) for k, v in lev.items()}, cv=float(lev.std() / lev.mean()), price_total={int(k): float(v) for k, v in pr.items()}, price_cv=float(pr.std() / pr.mean()),
                                 elasticity_of_return_to_class_price=dict(slope=float(e.slope), se=float(e.stderr), r=float(e.rvalue), n=len(j)))
    return out


def boot(d, fn, n=NB, seed=11):
    """Resample whole classes."""
    rng = np.random.default_rng(seed); g = {c: x for c, x in d.groupby('cls')}; ks = list(g); out = []
    for _ in range(n):
        out.append(fn(pd.concat([g[ks[i]] for i in rng.integers(0, len(ks), len(ks))], ignore_index=True)))
    return np.array(out, float)


def group_ratio(d, num, den, a, b):
    """Class-level ratio of sums for a slot group -> geometric mean with a t interval on class logs."""
    q = d[d.slot.between(a, b) & d[num].notna() & d[den].notna()]
    r = q.groupby('cls').apply(lambda x: x[num].sum() / x[den].sum())
    z = np.log(r[r > 0]); k = len(z)
    if k < 3:
        return None
    h = stats.t.ppf(.975, k - 1) * z.std(ddof=1) / np.sqrt(k)
    return dict(classes=k, ratio=float(np.exp(z.mean())), ci95=[float(np.exp(z.mean() - h)), float(np.exp(z.mean() + h))],
                classes_above_1=int((r > 1).sum()), pooled=float(q[num].sum() / q[den].sum()))


# ------------------------------------------------------------------ breaks
def dp_segments(mean_by_slot, w, K):
    """Best split of slots 1..n into K flat steps (Poisson deviance of slot sums)."""
    n = len(mean_by_slot); cs = np.r_[0, np.cumsum(mean_by_slot * w)]; cw = np.r_[0, np.cumsum(w)]

    def cost(i, j):
        s, ww = cs[j] - cs[i], cw[j] - cw[i]
        return -(s * np.log(max(s / ww, 1e-9)))
    best = np.full((K + 1, n + 1), np.inf); prev = np.zeros((K + 1, n + 1), int); best[0, 0] = 0
    for k in range(1, K + 1):
        for j in range(k, n + 1):
            for i in range(k - 1, j):
                v = best[k - 1, i] + cost(i, j)
                if v < best[k, j]:
                    best[k, j], prev[k, j] = v, i
    ends, j = [], n
    for k in range(K, 0, -1):
        ends.append(j); j = prev[k, j]
    return sorted(ends)


def step_curve(ends, y, slot, n=48):
    out, a = np.zeros(n), 0
    for e in ends:
        m = (slot > a) & (slot <= e); out[a:e] = max(y[m].mean(), 1e-3) if m.any() else 1e-3; a = e
    return out


def breaks(d, target, max_slot=36):
    """Do discrete tiers predict an unseen class better than the smooth curve? Leave-one-class-out Poisson deviance."""
    d = d[d[target].notna() & (d.slot <= max_slot)]
    dev = lambda y, mu: float(2 * np.mean(np.where(y > 0, y * np.log(np.maximum(y, 1e-9) / mu), 0) - (y - mu)))
    cs = sorted(d.cls.unique()); score = {'smooth': []}; score.update({f'{k} steps': [] for k in range(1, 7)})
    for c in cs:
        tr, te = d[d.cls != c], d[d.cls == c]
        y, s = tr[target].values, tr.slot.values
        cu = S.curve(S.fit_curve(s, y), np.arange(1, max_slot + 1)); score['smooth'].append(dev(te[target].values, cu[te.slot.astype(int) - 1]))
        g = tr.groupby('slot')[target]; m = g.mean().reindex(range(1, max_slot + 1)).fillna(0).values; w = g.size().reindex(range(1, max_slot + 1)).fillna(0).values + 1e-9
        for k in range(1, 7):
            st = step_curve(dp_segments(m, w, k), y, s, max_slot)
            score[f'{k} steps'].append(dev(te[target].values, st[te.slot.astype(int) - 1]))
    out = {k: float(np.mean(v)) for k, v in score.items()}
    bestk = min((k for k in out if k != 'smooth'), key=out.get)
    diff = np.array(score[bestk]) - np.array(score['smooth'])
    g = d.groupby('slot')[target]; m = g.mean().reindex(range(1, max_slot + 1)).fillna(0).values; w = g.size().reindex(range(1, max_slot + 1)).fillna(0).values + 1e-9
    k = int(bestk.split()[0]); full = dp_segments(m, w, k)
    where = {}
    rng = np.random.default_rng(3)                        # how stable are the cut points?
    for _ in range(300):
        q = pd.concat([d[d.cls == cs[i]] for i in rng.integers(0, len(cs), len(cs))])
        gg = q.groupby('slot')[target]; mm = gg.mean().reindex(range(1, max_slot + 1)).fillna(0).values; ww = gg.size().reindex(range(1, max_slot + 1)).fillna(0).values + 1e-9
        for e in dp_segments(mm, ww, k)[:-1]:
            where[e] = where.get(e, 0) + 1
    top = sorted(where.items(), key=lambda z: -z[1])[:6]
    return dict(loco_deviance=out, best_step_model=bestk, step_minus_smooth=L.boot_mean_ci(diff), cuts_after_slot=full[:-1],
                cut_frequency={str(a): round(b / 300, 2) for a, b in top})


def price_gaps(d):
    """Where does the consensus itself drop? Log gap between consecutive slots minus the smooth trend, by class."""
    d = d[d.v0.notna() & (d.slot <= 25)]
    G = d.pivot_table(index='cls', columns='slot', values='v0').apply(np.log)
    gap = -(G.diff(axis=1).iloc[:, 1:]); gap.columns = [int(c) - 1 for c in gap.columns]       # gap AFTER slot k
    k = np.array(gap.columns, float); mean = gap.mean()
    trend = np.poly1d(np.polyfit(np.log(k), mean.values, 2))(np.log(k))
    ex = gap - trend
    t = ex.mean() / (ex.std(ddof=1) / np.sqrt(len(ex)))
    rng = np.random.default_rng(5); mx = []
    E = ex.values                                          # null: within a class the excess gaps are exchangeable
    for _ in range(4000):
        P = np.array([rng.permutation(r) for r in E]); mx.append((P.mean(0) / (P.std(0, ddof=1) / np.sqrt(len(P)))).max())
    out = [dict(after_slot=int(k[i]), mean_gap_pct=float(100 * (np.exp(mean.values[i]) - 1)), excess=float(ex.mean().values[i]), t=float(t.values[i]),
                p_adjusted=float(np.mean(np.array(mx) >= t.values[i])), classes_bigger=int((ex.iloc[:, i] > 0).sum())) for i in np.argsort(-t.values)[:4]]
    return dict(classes=len(ex), largest=out)


def main():
    a = S.assets(); lam = S.lambdas(a)
    t = S.add_returns(S.slot_table(), lam); t.to_parquet(L.CACHE / 'slots.parquet')
    # DynastyProcess price of the same slot on the same date (classes 2020-2025)
    t['dp'] = np.nan
    for (fmt, c), g in t[t.v0.notna() & (t.cls >= 2020)].groupby(['fmt', 'cls']):
        d0 = pd.Timestamp(L.DRAFT_START[c]) + pd.Timedelta(days=12)
        v, d = S.dp_price(d0, fmt, season=c, after=True)
        if v is not None and d <= d0 + pd.Timedelta(days=30):
            t.loc[g.index, 'dp'] = v.reindex(g.slot.astype(int)).values
    res = {'_meta': {'evidence': 'REAL', 'scoring': 'half-PPR, 4-pt pass TD, +0.5 per TE reception', 'tiers': L.TIERS, 'min_games': L.MIN_GAMES,
                     'slot_order': 'consensus rank about two weeks after the NFL Draft (1QB 2019-2026, Superflex 2021-2026); rookie draft position for 2016-2018 and 2019 Superflex; Superflex 2020 uses a modelled order for outcomes only and has no price',
                     'value_scale': '10376*exp(-0.02343*overall consensus rank); unranked = 0',
                     'total_return': 'value h years later + lambda * points above replacement; lambda makes veterans break even',
                     'lambda': {f'{k[0]}_{k[1]}y': v for k, v in lam.items()}, 'dp_price_note': 'DynastyProcess pick values are a formula, not trades'}}
    params = {}
    for fmt in L.FORMATS:
        d = t[t.fmt == fmt]
        r = {'classes_outcomes': sorted(int(c) for c in d[d.best3.notna()].cls.unique()), 'classes_value': sorted(int(c) for c in d[d.r1.notna()].cls.unique()), 'classes_price': sorted(int(c) for c in d[d.v0.notna()].cls.unique())}
        # raw group table
        r['groups'] = {}
        for lo, hi in GROUPS:
            q = d[d.slot.between(lo, hi)]; o = q[q.best3.notna()]
            k = [int((o.best3 == i).sum()) for i in range(4)]
            r['groups'][lab(lo, hi)] = dict(
                n=len(o), **{f'p_{nm}': dict(p=k[i] / len(o), ci95=L.wilson(k[i], len(o))) for i, nm in enumerate(L.TIER_NAMES)},
                starter_or_better=dict(p=(k[2] + k[3]) / len(o), ci95=L.wilson(k[2] + k[3], len(o))), starter_seasons_of_3=float(o.starts3.mean()),
                points_above_repl_3y=float(o.par3.mean()), value_at_draft=float(q.v0.mean()), value_1y=float(q.v1.mean()), value_2y=float(q.v2.mean()), value_3y=float(q.v3.mean()),
                value_1y_p10_p50_p90=[float(v) for v in np.nanpercentile(q.v1, [10, 50, 90])] if q.v1.notna().any() else None,
                lost_most_value_1y=float((q.v1 < 0.5 * q.v0)[q.v0.notna() & q.v1.notna()].mean()))
        # over/under-pricing against the post-draft consensus and against the DynastyProcess formula
        r['priced_vs_consensus'] = {h: {lab(*g): group_ratio(d, h, 'v0', *g) for g in [(1, 3), (4, 8), (9, 12), (13, 24), (1, 12), (1, 24)]} for h in ('v1', 'r1', 'r2', 'r3')}
        r['priced_vs_dp_formula'] = {h: {lab(*g): group_ratio(d, h, 'dp', *g) for g in [(1, 3), (4, 8), (9, 12), (13, 24), (1, 12), (1, 24)]} for h in ('v0', 'v1', 'r1')}
        # does the finding survive other choices?  (slots 1-24, first-year total return)
        sens = {'all classes': group_ratio(d, 'r1', 'v0', 1, 24), 'without 2019': group_ratio(d[d.cls != 2019], 'r1', 'v0', 1, 24),
                'without 2021': group_ratio(d[d.cls != 2021], 'r1', 'v0', 1, 24),
                'value only, no production': group_ratio(d, 'v1', 'v0', 1, 24)}
        for snap_ in ('june', 'camp'):                      # price taken later in the summer instead of mid-May, slots re-ranked
            ww = pd.read_parquet(L.CACHE / 'windows.parquet'); col = f'v_{S.PAGE[fmt]}_{snap_}'
            q = ww[ww[col].notna() & (ww[col] > 0) & (ww.cls <= 2025) & ww[f'v_{S.PAGE[fmt]}_y1'].notna()].copy(); q['slot'] = q.groupby('cls')[col].rank(ascending=False, method='first')
            q['v0'] = q[col]; q['r1'] = q[f'v_{S.PAGE[fmt]}_y1'] + lam[(fmt, 1)] * q[f'p1_{fmt}']; q['v1'] = q[f'v_{S.PAGE[fmt]}_y1']
            sens[f'price from the {snap_} snapshot'] = group_ratio(q, 'r1', 'v0', 1, 24)
        r['sensitivity_slots1_24_r1_over_price'] = sens
        r['share_of_top24_rookies_that_beat_price_by_group'] = {lab(*g): float((lambda q: (q.r1 > q.v0).mean())(d[d.slot.between(*g) & d.r1.notna() & d.v0.notna()])) for g in GROUPS}
        # a fairer yardstick: second- to fourth-year players at the same price
        z = a[(a.fmt == fmt) & (a.v0.between(150, 11000))].copy(); z['r1'] = z.v1 + lam[(fmt, 1)] * z.p1
        z['bin'] = pd.cut(z.v0, [150, 600, 1500, 4000, 11000]).astype(str)
        z['grp'] = np.where(z.rookie, 'rookie', np.where(z.exp.between(1, 3), 'year2to4', 'older'))
        yard = {}
        for b, q in z.groupby('bin'):
            yard[b] = {g: dict(n=len(x), value_ratio=float(x.v1.sum() / x.v0.sum()), total_return=float(x.r1.sum() / x.v0.sum()), median_value_ratio=float((x.v1 / x.v0).median())) for g, x in q.groupby('grp')}
        r['same_price_benchmark_1y'] = yard
        cl = z[z.v0 > 400].groupby(['cls', 'grp']).apply(lambda x: x.r1.sum() / x.v0.sum()).unstack()
        r['rookies_minus_year2to4_total_return'] = dict(by_class={int(k): float(v) for k, v in (cl.rookie - cl.year2to4).items()}, **L.boot_mean_ci((cl.rookie - cl.year2to4).values))
        # how the premium moved, and which rule would have forecast the next class best
        r['premium_over_time'] = premium_trend(d, fmt); r['forecast_test'] = forecast_test(d)
        # expected value = the average LEVEL a slot has delivered (value a year later + production), all classes with a one-year result
        now, now_date = S.dp_price('2026-12-31', fmt)
        base = d[d.v0.notna() & (d.cls >= 2020)]             # price level: dated consensus of recent classes (2019 list was thin)
        p_all = S.curve(S.fit_curve(base.slot, base.v0), SL)
        done = d[d.r1.notna()]; bfull = S.fit_curve(done.slot, done.r1); ev = S.curve(bfull, SL)
        B = boot(done, lambda q: S.curve(S.fit_curve(q.slot, q.r1, floor=bfull[3]), SL)); lo, hi = np.nanpercentile(B, [2.5, 97.5], axis=0)
        q_ = r['premium_over_time']['1-24']['by_class']; last2 = [v for _, v in sorted(q_.items())][-2:]; al = np.log([v for v in q_.values()])
        r['forward_premium'] = dict(estimate=float(np.exp(np.mean(np.log(last2)))), basis='geometric mean of the last two complete classes; the December value of the 2026 class agrees', plausible_range=[1.0, float(np.exp(al.mean()))])
        r['curve_fit_check'] = {lab(*g): dict(fitted=float(ev[g[0] - 1:g[1]].mean()), observed=float(done[done.slot.between(*g)].r1.mean())) for g in GROUPS}
        o = d[d.r1.notna()]; mu = S.curve(S.fit_curve(o.slot, o.r1), o.slot)
        sd = np.sqrt(S.curve(S.fit_curve(o.slot, (o.r1 - mu) ** 2), SL))
        # tiers
        q = d[d.best3.notna()]; pt, cum = fit_tiers(q.slot, q.best3); P = tier_probs(pt, cum)
        BP = boot(q, lambda x: tier_probs(fit_tiers(x.slot, x.best3)[0], cum), n=max(60, NB // 4), seed=4)
        plo, phi = np.nanpercentile(BP, [2.5, 97.5], axis=0)
        # out-of-sample check of the tier curve: leave one class out, against "same probabilities for every slot"
        ll, ll0 = [], []
        for c in sorted(q.cls.unique()):
            tr, te = q[q.cls != c], q[q.cls == c]
            pr = tier_probs(fit_tiers(tr.slot, tr.best3)[0], cum, te.slot.values); f0 = np.bincount(tr.best3.astype(int), minlength=4) / len(tr)
            i = te.best3.astype(int).values
            ll.append(-np.log(np.clip(pr[np.arange(len(te)), i], 1e-9, 1)).mean()); ll0.append(-np.log(f0[i]).mean())
        r['tier_model'] = dict(loco_log_loss=float(np.mean(ll)), loco_log_loss_constant=float(np.mean(ll0)), gain=L.boot_mean_ci(np.array(ll0) - np.array(ll)))
        q20 = q[q.cls != 2020]; P20 = tier_probs(fit_tiers(q20.slot, q20.best3)[0], cum)
        r['tier_model']['max_change_in_any_probability_without_2020'] = float(np.abs(P20 - P).max())
        r['breaks_in_outcomes'] = {k: breaks(d, k) for k in ('r1', 'par3')}
        r['breaks_in_price'] = price_gaps(d)
        res[fmt] = r
        vals = {f'v{h}': S.curve(S.fit_curve(*(lambda q: (q.slot, q[f'v{h}']))(d[d[f'v{h}'].notna()])), SL) for h in (1, 2, 3)}
        par = S.curve(S.fit_curve(q.slot, q.par3), SL)
        params[fmt] = [dict(slot=int(s), label=f'{(s - 1) // 12 + 1}.{(s - 1) % 12 + 1:02d}', expectedValue=round(float(ev[i])), lo95=round(float(lo[i])), hi95=round(float(hi[i])),
                            sd=round(float(sd[i])), pElite=round(float(P[i, 3]), 3), pStarter=round(float(P[i, 2]), 3), pUseful=round(float(P[i, 1]), 3),
                            pBust=round(1 - round(float(P[i, 3]), 3) - round(float(P[i, 2]), 3) - round(float(P[i, 1]), 3), 3), pBustLo=round(float(plo[i, 0]), 3), pBustHi=round(float(phi[i, 0]), 3),
                            marketPrice=round(float(now.loc[s])), consensusAtDraft=round(float(p_all[i])), value1y=round(float(vals['v1'][i])), value2y=round(float(vals['v2'][i])),
                            value3y=round(float(vals['v3'][i])), pointsAboveReplacement3y=round(float(par[i]), 1)) for i, s in enumerate(SL)]
        res['_meta']['market_price_date'] = str(now_date.date())
    L.save('part4_slots.json', res)

    p = L.HERE.parent / 'shared' / 'params' / 'picks.json'
    old = json.loads(p.read_text()) if p.exists() else {}
    out = {'_meta': {
        'owner': 'C picks', 'evidence': 'REAL (historical rookie classes); see research/ffcc-2027/c-picks/REPORT.md',
        'source': 'FantasyPros dynasty consensus and pick values via DynastyProcess (dated), nflverse player stats and draft picks',
        'n': {'classes_for_value': {f: res[f]['classes_value'] for f in L.FORMATS}, 'classes_for_tiers': {f: res[f]['classes_outcomes'] for f in L.FORMATS}},
        'scoring': 'half-PPR, 4-pt pass TD, +0.5 per TE reception, 12 teams', 'asOf': res['_meta']['market_price_date'],
        'method': {
            'expectedValue': 'Consensus value scale (10376*exp(-0.02343*rank)). Average of what the k-th rookie returned in his first year: consensus value a year after the draft plus points above replacement, converted at the rate that makes veterans of the same dates break even. Comparable with a veteran\'s consensus value today. It is a level for an AVERAGE class; class strength varies by about 15 to 20 percent.',
            'consensusAtDraft': 'Price only: average consensus value of the k-th rookie two weeks after the NFL Draft (1QB classes 2020-2026, Superflex 2021-2026). Use this if you want no opinion on mispricing.',
            'premium': 'expectedValue is above consensusAtDraft because past classes beat their price. That premium has SHRUNK almost every year (see the premium block); do not multiply a new class\'s price by the historical average.',
            'marketPrice': 'DynastyProcess exact-slot value on the asOf date. A public FORMULA refitted weekly to recent rookie classes, not observed trades. Replace it with a live trade source when one is available.',
            'sd': 'Standard deviation of ONE pick\'s one-year total return around expectedValue (player outcome risk). lo95/hi95 is the uncertainty of the expected value itself (classes resampled).',
            'tiers': 'Best season in years 1-3 by points per game (8+ games): elite QB 1-6 / RB 1-8 / WR 1-12 / TE 1-4; starter QB 7-24, RB 9-32, WR 13-44, TE 5-16; useful QB 25-32, RB 33-48, WR 45-66, TE 17-24; else bust. 1QB uses QB 1-3 / 4-12 / 13-18. The four probabilities are exclusive and sum to 1.',
            'value1y_2y_3y': 'Average consensus value 12, 24, 36 months after the draft (unranked = 0).'},
        'caveats': ['Only 6 to 8 rookie classes; intervals resample classes, neighbouring slots are not independent evidence.',
                    'Consensus values come from expert rankings, not trades. League mates may ask more for rookies in May than experts do.',
                    'Slot numbers are 12-team overall picks 1-48. The engine converts other league sizes by overall pick number.']},
        'superflex': params['sf'], 'oneQb': params['oneqb'],
        'premium': {k: {'firstYearReturnOnPriceByClass': res[f]['premium_over_time']['1-24']['by_class'], 'decemberValueOverPriceByClass': {c: v['ratio'] for c, v in res[f]['premium_over_time']['december_check_slots1_24'].items()},
                        'forwardPremium': res[f]['forward_premium']} for k, f in (('superflex', 'sf'), ('oneQb', 'oneqb'))},
        'classStrength': {k: {'sdOfClassTotal': res[f]['premium_over_time']['class_strength']['cv']} for k, f in (('superflex', 'sf'), ('oneQb', 'oneqb'))}}
    out = json.loads(json.dumps(out, default=float)); out['premium'], out['classStrength'] = L.clean(out['premium']), L.clean(out['classStrength'])
    for k in ('discount', 'slotOutlook', 'bucketValues', 'future'):
        if k in old:
            out[k] = old[k]
    if 'discount' not in out:
        out['discount'] = {'_note': 'placeholder until part 5 has run', 'perYear': 0.85}
    p.write_text(json.dumps(out, indent=1) + '\n')
    print('wrote', p, p.stat().st_size)
    return t, res


if __name__ == '__main__':
    t, res = main()
    for fmt in L.FORMATS:
        r = res[fmt]; print('=====', fmt, 'classes', r['classes_value'], r['classes_price'], r['classes_outcomes'])
        print('trend', json.dumps(L.clean(r['premium_over_time']))); print('forecast', json.dumps(L.clean(r['forecast_test']))); print('forward', r['forward_premium']); print('fit', json.dumps(L.clean(r['curve_fit_check'])))
        for k in ('priced_vs_consensus', 'priced_vs_dp_formula'):
            for h, q in r[k].items():
                print(k, h, {g: (None if v is None else (round(v['ratio'], 2), [round(x, 2) for x in v['ci95']], f"{v['classes_above_1']}/{v['classes']}")) for g, v in q.items()})
        print('sensitivity', {k: (round(v['ratio'], 2), [round(x, 2) for x in v['ci95']], f"{v['classes_above_1']}/{v['classes']}") for k, v in r['sensitivity_slots1_24_r1_over_price'].items()})
        print('share beating price', {k: round(v, 2) for k, v in r['share_of_top24_rookies_that_beat_price_by_group'].items()})
        print('rookie - year2to4', r['rookies_minus_year2to4_total_return'])
        print('tier model', r['tier_model']); print('breaks', json.dumps(L.clean(r['breaks_in_outcomes']))); print('gaps', json.dumps(L.clean(r['breaks_in_price'])))
