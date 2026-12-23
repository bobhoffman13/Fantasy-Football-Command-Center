"""PRICE AGAINST WORTH (REAL): is a rookie bought two weeks after the NFL Draft a better buy than an established player of the same price?

price  corrected consensus value of the k-th rookie, first snapshot 12 days or more after the draft (slots.py, column w0)
return value one year later + lambda * points above replacement in the first season (slots.py); lambda makes veterans break even
worth  the price of the ESTABLISHED player that returned the same on average. Cheap players of every age gain on average (a few of
       them become stars and the value scale is exponential), so a plain ratio "return / price" flatters every late slot.
edge   log(worth / price). One number per class first, then the class is the unit for every interval and every test.
Also here: what the edge is made of, whether it is shrinking, whether past classes predicted the next one, how much it depends on the
value scale, and what the 2026 class has done until December.
Writes results/worth.json. Run: python3 -W ignore research/ffcc-2027/c-picks/07_worth.py
"""
import json
import numpy as np
import pandas as pd
from scipy import stats
import lib as L
import rookie_window as R
import slots as S

LO, HI = 60, 10200                    # price range in which there are enough established players for a comparison
GROUPS = [(1, 3), (4, 8), (9, 12), (13, 24), (25, 36)]


def vet_curve(v, col='r1'):
    """E[return | price] for established players: log-quadratic Poisson mean, kept increasing on LO..HI."""
    z = np.log(v.v0.values / 1000); X = np.c_[np.ones_like(z), z, z ** 2]; y = v[col].values; b = np.array([np.log(y.mean() + 1), .8, 0.])
    for _ in range(60):
        mu = np.exp(np.clip(X @ b, -20, 20)); H = X.T @ (X * mu[:, None]) + np.eye(3) * 1e-6 * mu.sum(); st = np.linalg.solve(H, X.T @ (y - mu)); b = b + np.clip(st, -1, 1)
        if np.abs(st).max() < 1e-9:
            break
    grid = np.exp(np.linspace(np.log(LO), np.log(HI), 400)); g = np.exp(np.c_[np.ones(400), np.log(grid / 1000), np.log(grid / 1000) ** 2] @ b)
    return grid, np.maximum.accumulate(g)


def same_as(ret, gc):
    """Price of the established player with this expected return (inverse of vet_curve; outside the range: proportional)."""
    g, y = gc; ret = np.asarray(ret, float)
    return np.where(ret < y[0], ret * g[0] / y[0], np.where(ret > y[-1], g[-1], np.interp(ret, y, g)))


def expect(price, gc):
    g, y = gc; price = np.asarray(price, float)
    return np.where(price < g[0], price * y[0] / g[0], np.interp(price, g, y))


def class_edges(d, a, col='r1', price='w0', who='all', lo=1, hi=24):
    """One edge per class: return of the class against established players of the same date and price (year effect removed)."""
    v = a[~a.rookie & a.v0.between(LO, HI) & a[col].notna()]
    if who == 'year2to4':
        v = v[v.exp.between(1, 3)]
    gc = vet_curve(v, col); out = {}
    for c, q in d[d.slot.between(lo, hi) & d[col].notna() & d[price].notna()].groupby('cls'):
        vc = v[v.cls == c]; year = vc[col].sum() / expect(vc.v0, gc).sum()
        out[int(c)] = float(np.log(q[col].sum() / expect(q[price], gc).sum() / year))
    return out


def ci(x):
    r = L.boot_mean_ci(list(x)); return dict(classes=r['n'], ratio=float(np.exp(r['mean'])), ci95=[float(np.exp(v)) for v in r['t']], positive=int(sum(v > 0 for v in x)))


def forward(e):
    """What should have been believed about class c from the classes before it? Squared error of the log edge."""
    c = sorted(e); rules = {'no edge (price is right)': lambda p: 0., 'average of all earlier classes': np.mean, 'half that average': lambda p: np.mean(p) / 2, 'last class again': lambda p: p[-1],
                            'line through earlier classes': lambda p: np.polyval(np.polyfit(range(len(p)), p, 1), len(p)) if len(p) > 2 else np.mean(p)}
    out = {}
    for k, fn in rules.items():
        err = [(e[c[i]] - fn([e[z] for z in c[:i]])) ** 2 for i in range(2, len(c))]; out[k] = dict(tests=len(err), rmse=float(np.sqrt(np.mean(err))))
    return out


def trend(e):
    c = np.array(sorted(e)); y = np.array([e[k] for k in c]); r = stats.linregress(c, y); n = len(c)
    pr = r.intercept + r.slope * 2027; s = np.sqrt(((y - r.intercept - r.slope * c) ** 2).sum() / max(n - 2, 1)); h = stats.t.ppf(.975, max(n - 2, 1)) * s * np.sqrt(1 + 1 / n + (2027 - c.mean()) ** 2 / ((c - c.mean()) ** 2).sum())
    return dict(per_year=float(r.slope), ci95=[float(r.slope + z * stats.t.ppf(.975, n - 2) * r.stderr) for z in (-1, 1)], p=float(r.pvalue), line_for_2027=float(pr), range_for_2027=[float(pr - h), float(pr + h)])


def parts(d, a, fmt):
    """Where the one-year gain comes from, slots 1-24: rank drift, spread of outcomes (exponential scale), production."""
    q = d[d.slot.le(24) & d.r1.notna() & d.w0.notna()]; v = a[(a.fmt == fmt) & ~a.rookie & a.exp.between(1, 3) & a.v0.between(q.w0.min(), HI)]
    rk = lambda s: pd.Series(L.rank_of_value(s.clip(lower=1)), index=s.index)     # unranked counts as rank 395
    out = {}
    for nm, z, p in (('rookies', q, 'w0'), ('year 2 to 4 players, same price range', v, 'v0')):
        e0, e1 = rk(z[p]), rk(z.v1)
        out[nm] = dict(n=len(z), median_rank_before=float(e0.median()), median_rank_after=float(e1.median()), share_that_gained_value=float((z.v1 > z[p]).mean()),
                       median_value_ratio=float((z.v1 / z[p]).median()), average_value_ratio=float(z.v1.sum() / z[p].sum()), share_of_final_value_in_best_tenth=float(np.sort(z.v1)[::-1][:max(1, len(z) // 10)].sum() / z.v1.sum()),
                       return_with_production=float(z.r1.sum() / z[p].sum()))
    return out


def shares(d, lam, fmt):
    """How much of what a rookie returned was resale value and how much was points, by slot group and horizon."""
    out = {}
    for h in (1, 2, 3):
        q = d[d[f'r{h}'].notna() & d.w0.notna()]
        out[f'{h}y'] = {f'{lo}-{hi}': float(1 - x[f'v{h}'].sum() / x[f'r{h}'].sum()) for lo, hi in [(1, 3), (4, 12), (13, 24), (1, 24)] for x in [q[q.slot.between(lo, hi)]]}
    return out


def chart_or_live(d):
    """Leave one class out: does the price of the actual player on the clock say more about his return than a generic slot chart?"""
    d = d[d.slot.le(24) & d.r1.notna() & d.w0.notna()].assign(v0=lambda z: z.w0); err = {'slot chart': [], 'price of the actual player': [], 'both (average)': []}
    for c in sorted(d.cls.unique()):
        tr, te = d[d.cls != c], d[d.cls == c]; a = S.curve(S.fit_curve(tr.slot, tr.r1), te.slot); b = expect(te.w0, vet_curve(tr)); y = te.r1.values
        for k, p in (('slot chart', a), ('price of the actual player', b), ('both (average)', (a + b) / 2)):
            err[k].append(((y - p) ** 2).mean())
    diff = np.sqrt(err['slot chart']) - np.sqrt(err['price of the actual player'])
    return dict(rmse={k: float(np.sqrt(np.mean(v))) for k, v in err.items()}, gain_of_live_price_by_class=[float(x) for x in diff], gain=L.boot_mean_ci(diff))


def next_class(e_sf, e_1qb):
    """Edge to believe for 2027. Both formats share the same players, so they are averaged by class first (both exist from 2021).
    The rule is the mean of 'last class again' and 'line through the classes', the two rules that did best on unseen classes."""
    e = {c: float(np.mean([x[c] for x in (e_sf, e_1qb) if c in x])) for c in sorted(set(e_sf) | set(e_1qb))}; t = trend(e); last = e[max(e)]
    rule = lambda p: .5 * p[-1] + .5 * (np.polyval(np.polyfit(range(len(p)), p, 1), len(p)) if len(p) > 2 else np.mean(p)); v = [e[c] for c in sorted(e)]
    err = [v[i] - rule(v[:i]) for i in range(2, len(v))]; s = float(np.sqrt(np.mean(np.square(err)))); m = .5 * last + .5 * t['line_for_2027']; h = stats.t.ppf(.975, len(err)) * s * np.sqrt(2)
    return dict(edge_by_class=e, last_class=last, line_for_2027=t['line_for_2027'], trend=t, log_edge=m, ratio=float(np.exp(m)), forward_rmse=s, forward_tests=len(err),
                ratio_range=[float(np.exp(m - h)), float(np.exp(m + h))], range_note='two-class-ahead error taken as sqrt(2) times the one-class-ahead error; t interval')


def scale_test(d, a, fmt, lam_h=1):
    """Same question on flatter and steeper value scales, and on the curve that real trades of 2019-2021 followed (r-real-leagues/markets,
    'power of rank': (1 + rank/e^t1)^-t0). lambda is refitted each time; unranked = 0 on every scale."""
    scales = {f'exponential {k}': (lambda k: lambda r: np.exp(-k * r))(k) for k in (0.010, 0.015, 0.02343, 0.030)}; p = L.HERE.parent / 'r-real-leagues' / 'markets' / 'results' / 'price_curve.json'
    if p.exists():
        t0, t1 = json.loads(p.read_text())[{'sf': 'superflex', 'oneqb': 'oneqb'}[fmt]]['power of rank']['theta']; scales['real trades 2019-2021'] = lambda r: (1 + r / np.exp(t1)) ** -t0
    out = {}
    for k, fn in scales.items():
        re = lambda s: pd.Series(np.where(s > 0, 10376 * fn(L.rank_of_value(s.clip(lower=1))), 0.0), index=s.index)
        q = d[d.slot.le(24) & d.v1.notna() & d.w0.notna()].copy(); z = a[(a.fmt == fmt) & ~a.rookie & a.v0.between(LO, HI)].copy()
        for t, cols in ((q, ('w0', 'v1')), (z, ('v0', 'v1'))):
            for c in cols:
                t[c] = re(t[c])
        lam = (z.v0.sum() - z.v1.sum()) / z.p1.sum(); q['r1'], z['r1'] = q.v1 + lam * q.p1, z.v1 + lam * z.p1
        q['bin'] = pd.cut(q.w0, np.quantile(z.v0, np.linspace(0, 1, 9)), include_lowest=True, labels=False); z['bin'] = pd.cut(z.v0, np.quantile(z.v0, np.linspace(0, 1, 9)), include_lowest=True, labels=False)
        rel = z.groupby('bin').apply(lambda x: x.r1.sum() / x.v0.sum()); e = {}
        for c, g in q.groupby('cls'):
            vc = z[z.cls == c]; year = vc.r1.sum() / (vc.v0 * vc.bin.map(rel)).sum(); e[int(c)] = float(np.log(g.r1.sum() / (g.w0 * g.bin.map(rel).fillna(rel.iloc[-1])).sum() / year))
        out[k] = dict(ci(e.values()), by_class={c: float(np.exp(v)) for c, v in e.items()}, trend=trend(e))
    return out


def december(fmt):
    """Value from the post-draft snapshot to mid December of the same year, rookies against year 2 to 4 players of the same price.
    It covers 2026, whose one-year return is not known yet."""
    x = R.store(); page = S.PAGE[fmt]; w = pd.read_parquet(L.CACHE / 'windows.parquet'); gs = pd.to_numeric(L.f.ids().drop_duplicates('fp_id').set_index('fp_id').draft_year, errors='coerce'); out = {}
    for c in range(2019, 2027):
        T = R.targets(c, L.DRAFT_START[c]); r0, r1 = R.snap(x, page, *T['post']), R.snap(x, page, 'before', pd.Timestamp(f'{c}-12-19'))
        if r0 is None or r1 is None or abs((r0[0] - T['post'][1]).days) > 21:
            continue
        mem = set(w[w.cls == c].pid); q = r0[1][['pid', 'fp_id', 'ecr']].copy(); q['v0'] = np.asarray(L.value(R.settled_rank(r0[1], mem))); q['v1'] = np.nan_to_num(np.asarray(L.value(q.pid.map(r1[1].set_index('pid').ecr)), float))
        ex = c - q.fp_id.map(gs).fillna(q.pid.map(gs)); rk = q.pid.isin(mem); top = q[rk].nlargest(24, 'v0'); v = q[~rk & ex.between(1, 3) & q.v0.between(top.v0.min(), HI)]
        b = np.quantile(v.v0, np.linspace(0, 1, 5)); b[0], b[-1] = 0, 1e5; rel = v.groupby(pd.cut(v.v0, b, labels=False)).apply(lambda z: z.v1.sum() / z.v0.sum())
        out[c] = dict(until=str(r1[0].date()), rookies=float(top.v1.sum() / top.v0.sum()), year2to4_same_price=float((top.v0 * pd.cut(top.v0, b, labels=False).map(rel)).sum() / top.v0.sum()))
        out[c]['edge'] = float(np.log(out[c]['rookies'] / out[c]['year2to4_same_price']))
    return out


def main():
    a = S.assets(); lam = S.lambdas(a); a = S.add_returns(a, lam); t = S.add_returns(S.slot_table(), lam); res = {'_meta': dict(
        evidence='REAL', unit='one draft class', lambda_=({f'{k[0]}_{k[1]}y': v for k, v in lam.items()}), n_note='Superflex 2021-2025 (5 classes), 1QB 2019-2025 (7 classes)',
        caveat='Prices are expert consensus turned into value, not trades. The real-league trade prices are in r-real-leagues/markets/.')}
    for fmt in L.FORMATS:
        d, af = t[t.fmt == fmt], a[a.fmt == fmt]; r = {}
        r['edge_by_class'] = {'against all established players': class_edges(d, af), 'against year 2 to 4 players': class_edges(d, af, who='year2to4'),
                              'published price, not corrected for late experts': class_edges(d, af, price='v0'), 'two years': class_edges(d, af, 'r2'), 'three years': class_edges(d, af, 'r3')}
        r['edge'] = {k: ci(v.values()) for k, v in r['edge_by_class'].items() if len(v) >= 3}
        r['edge_by_slot_group'] = {f'{lo}-{hi}': ci(class_edges(d, af, lo=lo, hi=hi).values()) for lo, hi in GROUPS}
        e = r['edge_by_class']['against all established players']; r['trend'] = trend(e); r['forward_test'] = forward(e)
        r['trend_against_year2to4'] = trend(r['edge_by_class']['against year 2 to 4 players'])
        r['share_from_points'] = shares(d, lam, fmt); r['slot_chart_or_live_price'] = chart_or_live(d)
        r['made_of'] = parts(d, af, fmt); r['value_scale'] = scale_test(d, af, fmt); r['until_december'] = december(fmt)
        de = {c: v['edge'] for c, v in r['until_december'].items()}; r['until_december_trend'] = trend(de); both = [c for c in de if c in e]
        r['december_predicts_full_year'] = float(np.corrcoef([de[c] for c in both], [e[c] for c in both])[0, 1])
        res[fmt] = r
    res['next_class'] = next_class(res['sf']['edge_by_class']['against all established players'], res['oneqb']['edge_by_class']['against all established players'])
    L.save('worth.json', res); return res


if __name__ == '__main__':
    r = main()
    for fmt in L.FORMATS:
        q = r[fmt]; print('=====', fmt)
        for k, v in q['edge_by_class'].items():
            print(f'{k:48s}', {c: round(float(np.exp(x)), 2) for c, x in v.items()}, {a_: (np.round(b, 2).tolist() if a_ == 'ci95' else b if isinstance(b, int) else round(b, 2)) for a_, b in q['edge'].get(k, {}).items()})
        print('groups', {k: (round(v['ratio'], 2), np.round(v['ci95'], 2).tolist()) for k, v in q['edge_by_slot_group'].items()})
        print('trend', L.clean(q['trend'])); print('trend y2-4', L.clean(q['trend_against_year2to4'])); print('forward', {k: round(v['rmse'], 3) for k, v in q['forward_test'].items()})
        print('share from points', L.clean(q['share_from_points'])); print('chart or live', L.clean(q['slot_chart_or_live_price']))
        print('made of', L.clean(q['made_of'])); [print('scale', k, round(v['ratio'], 2), np.round(v['ci95'], 2).tolist(), {c: round(x, 2) for c, x in v['by_class'].items()}, 'trend', round(v['trend']['per_year'], 3), 'p', round(v['trend']['p'], 3)) for k, v in q['value_scale'].items()]
        print('december', {c: (v['until'][5:], round(v['rookies'], 2), round(v['year2to4_same_price'], 2), round(float(np.exp(v['edge'])), 2)) for c, v in q['until_december'].items()}, L.clean(q['until_december_trend']), round(q['december_predicts_full_year'], 2))
    print('NEXT CLASS', L.clean(r['next_class']))
