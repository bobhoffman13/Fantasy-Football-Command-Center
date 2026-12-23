"""S1e: do the dynasty findings depend on the assumed curve that turns ranks into values? (REAL prices, ASSUMED curves)

Usage: python3 -W ignore s1_robust.py     -> results/s1_robustness.json   (about 40 seconds)
The lab's curve loses 2.3% per rank. Here everything is rebuilt with a flatter one (1.2%) and a steeper one (3.5%).
"""
import os
import numpy as np, pandas as pd
import common as C
import s1_panel as P
import s1_rules as R


def run():
    out, base = {'_meta': {'evidence': 'REAL ranks, ASSUMED value curves', 'unit': 'as in s1_rules.json, 12 months', 'interval': 't interval, one number per league year'}}, C.value
    own = f'{C.TMP}/robust'
    os.makedirs(own, exist_ok=True)
    keep, R.TMP = R.TMP, own
    for name, k in (('flatter, 1.2% per rank', .0117), ('as used, 2.3% per rank', .02343), ('steeper, 3.5% per rank', .035)):
        C.value = lambda e, k=k: np.where(np.isfinite(e), 10376.0 * np.exp(-k * np.asarray(e, float)), 0.0)
        for c in (C.series, C.price_panel):
            c.cache_clear()
        for kind in ('dsf', 'oneqb'):
            s = C.series(kind).copy()
            s['v'], s['v1'] = C.value(s.ecr), C.value(s.ecr1)
            panel = C.make_panel(s)
            P.series, P.price_panel = (lambda q, s=s: s), (lambda q, panel=panel: panel)
            d = P.build(kind)
            d.to_parquet(f'{own}/s1_panel_{kind}.parquet')                       # its own folder: the real panels stay untouched
            d = R.load(kind)
            e = R.excess(d, 12)
            ok = np.ones(len(d), bool)
            f = lambda g: C.season_t((R.by_year(d, e, g, 1.) - R.by_year(d, e, g, -1.)).dropna().to_numpy())
            rook = ((d.rookie == d.month.dt.year) & d.cal.between(5, 8)).to_numpy() * 1.0
            o = {'youth, buy minus sell': f(R.pick_groups(d, d.youth.to_numpy(float), ok)), 'momentum 3 months, buy minus sell': f(R.pick_groups(d, d.mom3.to_numpy(float), ok)),
                 'rookies bought May to August': C.season_t(R.by_year(d, e, rook, 1.).to_numpy())}
            out.setdefault(name, {})[kind] = o
            print(f'{name:26s} {kind:6s}', {n[:22]: f'{v["est"]:+.2f} [{v["ci95"][0]:+.2f},{v["ci95"][1]:+.2f}] {v["positive"]}/{v["seasons"]}' for n, v in o.items()})
    C.value, R.TMP = base, keep
    C.save('s1_robustness.json', out)


if __name__ == '__main__':
    run()
