"""S2: does the market overreact to points scored above or below expected points, and does the value come back? (REAL)

Usage: python3 -W ignore s2_overreaction.py      -> results/s2_overreaction.json

FPOE = half-PPR points minus expected points (what the same carries, targets and throws are worth on average), per game.
A  how much FPOE persists            B  how strongly value moved on FPOE versus on expected points (usage)
C  what later production justified   D  what value did afterwards         E  the same question for preseason redraft ranks
"""
import numpy as np, pandas as pd
from common import *
from s3_breakouts import preseason, kickoffs
from s4_blend import curve, ROLE

CHECK = [4, 8, 12, 17]


def role_ok(d):
    n = d[['attempts', 'opp', 'targets']]
    return ((d.position == 'QB') & (n.attempts >= 15)) | ((d.position == 'RB') & (n.opp >= 6)) | ((d.position == 'WR') & (n.targets >= 3)) | ((d.position == 'TE') & (n.targets >= 2))


def agg(g):
    return g.groupby(['season', 'gsis_id', 'position']).agg(gp=('pts', 'size'), ppg=('pts', 'mean'), xppg=('xpts', 'mean'), attempts=('attempts', 'mean'), opp=('opp', 'mean'), targets=('targets', 'mean')).reset_index()


def games():
    g = game_log()
    return g[g.week <= g.season.map(last_week)]


# ------------------------------------------------------------ A. persistence
def persistence(g):
    out = {}
    s = agg(g[g.season <= 2025])
    s = s[role_ok(s) & (s.gp >= 8)]
    s['f'] = s.ppg - s.xppg
    n = s.assign(season=s.season - 1)
    j = s.merge(n, on=['season', 'gsis_id', 'position'], suffixes=('', '_next'))
    h = g[g.season <= 2025]
    a, b = agg(h[h.week <= 8]), agg(h[h.week > 8])
    a, b = a[role_ok(a) & (a.gp >= 5)], b[b.gp >= 5]
    w = a.merge(b, on=['season', 'gsis_id', 'position'], suffixes=('', '_next'))
    w['f'], w['f_next'] = w.ppg - w.xppg, w.ppg_next - w.xppg_next
    for nm, d in (('next season', j), ('weeks 1-8 to weeks 9-17', w)):
        for p in SKILL:
            x = d[d.position == p].reset_index(drop=True)
            tw = TwoWay(x.season, x.gsis_id)
            cx, cf = x.xppg - x.xppg.mean(), x.f - x.f.mean()
            out[f'{p}, {nm}'] = {'n': len(x), 'fpoe_kept_per_point': tw.est(tw.corr(x.f.to_numpy(), x.f_next.to_numpy()) * np.sqrt(tw.ratio((x.f_next - x.f_next.mean()) ** 2, (x.f - x.f.mean()) ** 2))),
                                 'fpoe_corr': tw.est(tw.corr(x.f.to_numpy(), x.f_next.to_numpy())), 'expected_points_corr': tw.est(tw.corr(x.xppg.to_numpy(), x.xppg_next.to_numpy())),
                                 'sd_of_fpoe': float(x.f.std())}
            r = out[f'{p}, {nm}']
            print(f'  A {p} {nm:26s} n {len(x):4d} FPOE r {r["fpoe_corr"][0]:.2f} [{r["fpoe_corr"][1]:.2f},{r["fpoe_corr"][2]:.2f}] kept/pt {r["fpoe_kept_per_point"][0]:.2f}  xPPG r {r["expected_points_corr"][0]:.2f}  sd {r["sd_of_fpoe"]:.2f}')
    return out


# ------------------------------------------------------------ B, C, D. value reaction, justification, aftermath
def snap_value(kind, date, side, tol):
    """Snapshot at or before ('before') / strictly after ('after') a date, or nearest ('near')."""
    s = series(kind)
    d = pd.DatetimeIndex(s.date.unique())
    if side == 'before':
        c = d[(d <= date) & (d >= date - pd.Timedelta(days=tol))]
        t = c.max() if len(c) else None
    elif side == 'after':
        c = d[(d > date) & (d <= date + pd.Timedelta(days=tol))]
        t = c.min() if len(c) else None
    else:
        k = np.abs((d - date).days)
        t = d[np.argmin(k)] if k.min() <= tol else None
    return (None, None) if t is None else (t, s[s.date == t].set_index('key').v)


def reaction_rows(g, kind):
    t = team_games()
    b = bio()
    rows = []
    for s in range(2019, 2027):
        kick = kickoffs()[s]
        d0, v0 = snap_value(kind, kick - pd.Timedelta(days=1), 'before', 14)
        if v0 is None:
            continue
        x = g[g.season == s]
        pre = preseason(s).set_index('key').prank
        nx = g[g.season == s + 1].groupby('gsis_id').agg(ppg=('pts', 'mean'), n=('pts', 'size'))
        for n in CHECK:
            wk = min(n, last_week(s))
            end = t[(t.season == s) & (t.week == wk)].gameday.max()
            if x.week.max() < wk or pd.isna(end):
                continue
            d1, v1 = snap_value(kind, end, 'after', 10)
            if v1 is None:
                continue
            a = agg(x[x.week <= wk])
            a = a[role_ok(a) & (a.gp >= np.ceil(wk / 2))].copy()
            a['f'] = a.ppg - a.xppg
            ros = x[x.week > wk].groupby('gsis_id').agg(ppg=('pts', 'mean'), n=('pts', 'size'))
            src = ros if n < 17 else nx
            a['later'], a['later_n'] = a.gsis_id.map(src.ppg), a.gsis_id.map(src.n)
            a['v0'], a['v1'] = a.gsis_id.map(v0).fillna(0), a.gsis_id.map(v1).fillna(0)
            a['prank'] = a.gsis_id.map(pre)
            for h in (3, 6, 12):
                d2, v2 = snap_value(kind, d1 + pd.DateOffset(months=h), 'near', 12)
                a[f'v_{h}'] = a.gsis_id.map(v2).fillna(0) if v2 is not None else np.nan
            a['check'], a['season'], a['date'] = n, s, d1
            a['age'] = (d1 - a.gsis_id.map(b.birth)).dt.days / 365.25
            a['exp'] = s - a.gsis_id.map(b.rookie) + 1
            rows.append(a)
    d = pd.concat(rows, ignore_index=True)
    lim = d.position.map({'QB': 40, 'RB': 90, 'WR': 110, 'TE': 40})
    d['prank'] = d.prank.fillna(lim).clip(upper=lim)
    d['age'] = d.age.fillna(d.groupby('position').age.transform('median'))
    d = d[(d.v0 >= 100) | (d.v1 >= 100)].copy()
    d['dv'] = np.log((d.v1 + 100) / (d.v0 + 100))
    for h in (3, 6, 12):
        d[f'dv_{h}'] = np.log((d[f'v_{h}'] + 100) / (d.v1 + 100))
    d['lv0'], d['lv1'] = np.log(d.v0 + 100), np.log(d.v1 + 100)
    d['c'] = 0.0
    for p in SKILL:                                              # preseason rank -> points per game, one curve per position (descriptive)
        k = (d.position == p) & d.ppg.notna()
        d.loc[k, 'c'] = curve(d.prank[k], d.ppg[k], d.gp[k])(d.prank[k])
    return d.reset_index(drop=True)


def controls(d, lv):
    X = [np.ones(len(d))]
    for p in SKILL:
        m = d.position.eq(p).to_numpy(float)
        X += [m, m * d.age, m * np.maximum(d.age - AGE_CUTS[p][1], 0), m * d.c, m * d[lv]]
    X += [d[lv] ** 2, (d.exp <= 1) * 1.0, (d.exp == 2) * 1.0]
    X += [(d.season == s) * 1.0 for s in sorted(d.season.unique())[1:]]
    return np.column_stack(X)


def partial(d, ycol, xcols, lv, weight=None):
    """Residualise outcome and each regressor on the controls, return bootstrap vectors of the joint slopes."""
    d = d[d[ycol].notna()].reset_index(drop=True)
    w = np.ones(len(d)) if weight is None else d[weight].to_numpy(float)
    C = controls(d, lv) * np.sqrt(w)[:, None]
    P = lambda v: v * np.sqrt(w) - C @ np.linalg.lstsq(C, v * np.sqrt(w), rcond=None)[0]
    y, X = P(d[ycol].to_numpy(float)), [P(d[c].to_numpy(float)) for c in xcols]
    tw = TwoWay(d.season, d.gsis_id)
    if len(X) == 1:
        return [tw.ratio(X[0] * y, X[0] * X[0])], tw, d
    a, b = X
    aa, bb, ab, ay, by = tw.S(a * a), tw.S(b * b), tw.S(a * b), tw.S(a * y), tw.S(b * y)
    det = aa * bb - ab ** 2
    return [(bb * ay - ab * by) / det, (aa * by - ab * ay) / det], tw, d


def reaction(g):
    out = {}
    for kind in ('oneqb', 'dsf'):
        d = reaction_rows(g, kind)
        d.to_parquet(f'{TMP}/s2_rows_{kind}.parquet')
        d['ux'] = d.xppg - d.c                                   # usage surprise: expected points versus what the preseason rank implied
        o = {}
        for n in CHECK:
            x = d[d.check == n]
            x = x[x.season <= 2025] if n == 17 else x
            (bx, bf), tw, z = partial(x, 'dv', ['ux', 'f'], 'lv0')
            y = x[x.later_n >= (4 if n < 17 else 6)]
            (gx, gf), tw2, z2 = partial(y, 'later', ['ux', 'f'], 'lv0', 'later_n')
            r = {'n': len(z), 'value_change_per_point_of_usage_surprise': tw.est(bx), 'value_change_per_point_of_fpoe': tw.est(bf),
                 'market_weight_fpoe_vs_usage': tw.est(bf / bx), 'n_later': len(z2), 'later_points_per_point_of_usage_surprise': tw2.est(gx),
                 'later_points_per_point_of_fpoe': tw2.est(gf), 'justified_weight_fpoe_vs_usage': tw2.est(gf / gx)}
            # same resampling for both ratios, on the rows that have a later outcome
            (bx2, bf2), t3, z3 = partial(y, 'dv', ['ux', 'f'], 'lv0')
            m = min(len(bx2), len(gx))
            r['market_minus_justified_weight'] = t3.est((bf2 / bx2)[:m] - (gf / gx)[:m])
            for h in (3, 6, 12):
                q = x[x[f'dv_{h}'].notna()]
                if q.season.nunique() < 4:
                    continue
                (ax, af), t4, z4 = partial(q, f'dv_{h}', ['ux', 'f'], 'lv1')
                r[f'next_{h}m_value_change_per_point_of_fpoe'] = t4.est(af)
                r[f'next_{h}m_value_change_per_point_of_usage_surprise'] = t4.est(ax)
            o[f'after week {n}'] = r
            print(f'  B {kind} wk{n:2d} n {r["n"]}  value/pt usage {bx[0]:+.3f} fpoe {bf[0]:+.3f} ratio {r["market_weight_fpoe_vs_usage"][0]:.2f} [{r["market_weight_fpoe_vs_usage"][1]:.2f},{r["market_weight_fpoe_vs_usage"][2]:.2f}]'
                  f' | justified {r["justified_weight_fpoe_vs_usage"][0]:.2f} [{r["justified_weight_fpoe_vs_usage"][1]:.2f},{r["justified_weight_fpoe_vs_usage"][2]:.2f}] diff {np.round(r["market_minus_justified_weight"], 2).tolist()} | later fpoe slope ' + ' '.join(f'{h}m {np.round(r.get(f"next_{h}m_value_change_per_point_of_fpoe", [np.nan]), 3).tolist()}' for h in (3, 6, 12)))
        # extreme groups
        ext = {}
        for n in CHECK:
            x = d[(d.check == n)].copy()
            for h in (3, 6, 12):
                q = x[x[f'dv_{h}'].notna()].reset_index(drop=True)
                if q.season.nunique() < 4:
                    continue
                C = controls(q, 'lv1')
                e = q[f'dv_{h}'].to_numpy() - C @ np.linalg.lstsq(C, q[f'dv_{h}'].to_numpy(), rcond=None)[0]
                tw = TwoWay(q.season, q.gsis_id)
                for nm, k, sg in (('ran hot: 2+ points above expected', q.f >= 2, -1), ('ran cold: 2+ points below expected', q.f <= -2, 1)):
                    if k.sum() < 25:
                        continue
                    v = tw.mean(e, k) - tw.mean(e, ~k)
                    ext[f'after week {n}, {nm}, next {h}m'] = {'n': int(k.sum()), 'value_change_vs_peers': tw.est(v), 'p': tw.p(v), 'value_change_during_the_run': float(q.dv[k].mean()),
                                                               'rule_wrong': float(np.mean((e[k] - np.median(e)) * sg < 0))}
        o['extremes'] = ext
        for a, r in ext.items():
            print(f'    {kind} {a:62s} n {r["n"]:4d} {np.round(r["value_change_vs_peers"], 3).tolist()} p {r["p"]:.3f} wrong {r["rule_wrong"]:.2f} during {r["value_change_during_the_run"]:+.2f}')
        out[kind] = o
    return out


# ------------------------------------------------------------ E. preseason redraft ranks after a lucky or unlucky year
def redraft(g):
    rows = []
    for s in range(2019, 2026):
        p = preseason(s)
        a = agg(g[g.season == s - 1])
        a = a[role_ok(a) & (a.gp >= 8)].set_index('gsis_id')
        y = g[g.season == s].groupby('gsis_id').agg(ppg=('pts', 'mean'), n=('pts', 'size'))
        p['f'], p['x'], p['pp'] = p.key.map(a.ppg - a.xppg), p.key.map(a.xppg), p.key.map(a.ppg)
        p['y'], p['n'] = p.key.map(y.ppg), p.key.map(y.n)
        rows.append(p)
    d = pd.concat(rows, ignore_index=True)
    d = d[d.y.notna() & (d.n >= 6) & d.f.notna() & (d.prank <= d.pos.map({'QB': 32, 'RB': 60, 'WR': 80, 'TE': 30}))].reset_index(drop=True)
    d['r'] = np.nan
    for p in SKILL:
        k = d.pos == p
        d.loc[k, 'r'] = d.y[k] - curve(d.prank[k], d.y[k], d.n[k])(d.prank[k])
    out = {}
    for nm, x in [('all', d)] + [(p, d[d.pos == p]) for p in SKILL]:
        x = x.reset_index(drop=True)
        tw = TwoWay(x.season, x.key)
        c = lambda v: v - x.groupby(['season', 'pos'])[v.name].transform('mean')
        fr, rr = c(x.f), c(x.r)
        sl = tw.ratio(fr * rr, fr * fr)
        hot, cold = x.f >= 2, x.f <= -1.5
        out[nm] = {'n': len(x), 'surprise_per_point_of_last_years_fpoe': tw.est(sl), 'ran_hot_next_year_vs_rank': tw.est(tw.mean(x.r, hot)) + [int(hot.sum())], 'ran_cold_next_year_vs_rank': tw.est(tw.mean(x.r, cold)) + [int(cold.sum())]}
        print('  E', nm, len(x), 'slope', np.round(out[nm]['surprise_per_point_of_last_years_fpoe'], 3).tolist(), 'hot', np.round(out[nm]['ran_hot_next_year_vs_rank'], 2).tolist(), 'cold', np.round(out[nm]['ran_cold_next_year_vs_rank'], 2).tolist())
    return out


if __name__ == '__main__':
    g = games()
    out = {'_meta': {'evidence': 'REAL, descriptive regressions with controls (position, age, preseason rank, value level, season)', 'interval': '95%, seasons and players resampled',
                     'unit': 'log(value+100): +0.05 is about +5% in value', 'series': 'oneqb: 1QB consensus since Feb 2019; dsf: superflex consensus since Oct 2020'}}
    out['A_persistence'] = persistence(g)
    out['BCD_value'] = reaction(g)
    out['E_preseason_redraft_rank'] = redraft(g)
    save('s2_overreaction.json', out)
