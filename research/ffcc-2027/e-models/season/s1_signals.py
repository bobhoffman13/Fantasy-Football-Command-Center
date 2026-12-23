"""S1b: momentum versus mean reversion, named buy-low and sell-high rules, and the calendar effect. (REAL)

Usage: python3 -W ignore s1_signals.py        -> results/s1_momentum.json, s1_rules.json, s1_calendar.json
All effects are measured against peers: the same month, position, age, value level and season phase are taken out first.
"""
import numpy as np, pandas as pd
from common import *
from s1_models import prepare, AGEPOS, LEVEL, HORIZONS

LABEL = {'dp': 'DynastyProcess 2QB, May 2020 to Dec 2026', 'dsf': 'FantasyPros superflex page, Oct 2020 to Dec 2026',
         'oneqb': 'FantasyPros 1QB page, Feb 2019 to Dec 2026'}
SEASONAL = ['s1o', 'c1o', 's2o', 'c2o', 's1y', 'c1y', 's2y', 'c2y']


def residual(d, col, controls=None):
    """Part of `col` not explained by month, position, age, value level and season phase (least squares within month)."""
    X = d[controls or (AGEPOS + LEVEL + SEASONAL)].to_numpy(float)
    y = d[col].to_numpy(float)
    m = d.month
    X = X - pd.DataFrame(X).groupby(m.to_numpy()).transform('mean').to_numpy()
    y = y - pd.Series(y).groupby(m.to_numpy()).transform('mean').to_numpy()
    b, *_ = np.linalg.lstsq(X, y, rcond=None)
    return y - X @ b


def slope_row(d, xcol, ycol, n=2000):
    ex, ey = residual(d, xcol), residual(d, ycol)
    tw = TwoWay(d.ly, d.key, n=n)
    st = lambda w: np.array([(w * ex * ey).sum() / (w * ex * ex).sum(), wcorr(ex, ey, w)])
    e, c = st(np.ones(len(d))), tw.ci(st)
    by = {int(l): float((ex * ey)[d.ly == l].sum() / (ex * ex)[d.ly == l].sum()) for l in sorted(d.ly.unique())}
    return {'slope': [e[0], c[0][0], c[1][0]], 'partial_corr': [e[1], c[0][1], c[1][1]], 'n': len(d), 'players': int(d.key.nunique()),
            'league_years': len(by), 'years_positive': int(sum(v > 0 for v in by.values()))}


def momentum():
    out = {'_meta': {'evidence': 'REAL, descriptive regression with controls (not a forecast)', 'interval': '95%, league years and players resampled',
                     'reading': 'slope +0.10: a player who gained 10% more than peers in the look-back gains 1% more than peers afterwards; negative = part is given back',
                     'skip': 'look-back ends 2 to 5 weeks before the decision, so noise in the starting value cannot fake a reversal'}}
    for kind in ('dp', 'dsf', 'oneqb'):
        d = prepare(kind)
        d = d[(d.exp >= 1)]                                   # a rookie has no price history of his own
        o = {}
        for k in (1, 3, 6, 12):
            past = np.exp(d.lv - d[f'mom{k}'] if f'mom{k}' in d else d.lv) - 100
            for h in HORIZONS:
                x = d[d[f'y_{h}'].notna() & (d[f'mom{k}_na'] == 0 if f'mom{k}_na' in d else d[f'mom{k}'].notna()) & (past > 30)]
                o[f'lookback {k}m -> next {h}m'] = slope_row(x, f'mom{k}', f'y_{h}')
        for h in HORIZONS:
            x = d[d[f'y_{h}'].notna() & (d.mom3_skip_na == 0) & (np.exp(d.lv - d.mom3) - 100 > 30)]
            o[f'lookback 3m, skipping the last weeks -> next {h}m'] = slope_row(x, 'mom3_skip', f'y_{h}')
            for nm, mask in (('in season (Oct to Jan)', x.cal.isin([10, 11, 12, 1])), ('offseason (Feb to Sep)', ~x.cal.isin([10, 11, 12, 1]))):
                o[f'skip, {nm} -> next {h}m'] = slope_row(x[mask], 'mom3_skip', f'y_{h}')
            for p in SKILL:
                o[f'skip, {p} -> next {h}m'] = slope_row(x[x.pos == p], 'mom3_skip', f'y_{h}')
        out[kind] = {'series': LABEL[kind], 'results': o}
        print('==', kind)
        for n, r in o.items():
            print(f'  {n:58s} slope {r["slope"][0]:+.3f} [{r["slope"][1]:+.3f},{r["slope"][2]:+.3f}]  corr {r["partial_corr"][0]:+.3f} [{r["partial_corr"][1]:+.3f},{r["partial_corr"][2]:+.3f}]  years + {r["years_positive"]}/{r["league_years"]}  n {r["n"]}')
        save('s1_momentum.json', out)


def rules():
    """Fixed, named rules, written down before testing. Effect = later relative change versus peers."""
    out = {'_meta': {'evidence': 'REAL, fixed rules, descriptive with controls', 'unit': 'log(value+100) change versus peers; +0.10 is about +10%',
                     'wrong': 'share of flagged players who then moved against the rule relative to peers (50% = coin flip)',
                     'multiple testing': '8 rules x 4 horizons per series; Holm at 5% over all cells of one series'}}
    for kind in ('dp', 'dsf', 'oneqb'):
        d = prepare(kind)
        raw = pd.read_parquet(f'{TMP}/s1_panel_{kind}.parquet').set_index(['month', 'key'])
        ix = pd.MultiIndex.from_arrays([d.month, d.key])
        r = lambda c: raw[c].reindex(ix).to_numpy()
        sea = d.cal.isin([10, 11, 12, 1]).to_numpy()
        ok = (d.exp >= 1).to_numpy()
        gp = r('gp')
        use = r('trend')
        g10 = d.groupby(['month']).gap.rank(pct=True).to_numpy()
        flags = {
            'BUY price fell 20%+ in 3 months, usage did not fall': (ok & (r('mom3') <= np.log(.8)) & (use >= -0.5) & (gp >= 8), +1),
            'BUY price fell 20%+ in 3 months (any reason)': (ok & (r('mom3') <= np.log(.8)), +1),
            'BUY market far below production (lowest 10% gap)': (ok & (g10 <= .1) & (gp >= 8), +1),
            'BUY scored 2+ below expected per game, last 8 games': (ok & (r('fpoe8') <= -2) & (gp >= 8), +1),
            'SELL price rose 25%+ in 3 months, usage did not rise': (ok & (r('mom3') >= np.log(1.25)) & (use <= 0.5) & (gp >= 8), -1),
            'SELL price rose 25%+ in 3 months (any reason)': (ok & (r('mom3') >= np.log(1.25)), -1),
            'SELL market far above production (highest 10% gap)': (ok & (g10 > .9) & (gp >= 8), -1),
            'SELL scored 2+ above expected per game, last 8 games': (ok & (r('fpoe8') >= 2) & (gp >= 8), -1),
        }
        o, ps = {}, []
        for n, (m, sign) in flags.items():
            for h in HORIZONS:
                x = d[d[f'y_{h}'].notna()].copy()
                fl = pd.Series(m, index=d.index)[x.index].to_numpy().astype(float)
                e = residual(x, f'y_{h}')
                med = pd.Series(e).groupby(x.month.to_numpy()).transform('median').to_numpy()
                tw = TwoWay(x.ly, x.key, n=2000)
                st = lambda w: np.array([wmean(e[fl > 0], w[fl > 0]) - wmean(e[fl == 0], w[fl == 0])])
                draws = np.array([st(w)[0] for w in tw.weights()])
                est = st(np.ones(len(x)))[0]
                p = 2 * min(np.mean(draws <= 0), np.mean(draws >= 0))
                by = [np.mean(e[(fl > 0) & (x.ly == l)]) for l in sorted(x.ly.unique()) if ((fl > 0) & (x.ly == l)).sum() >= 10]
                o[f'{n} | next {h}m'] = {'effect': [est, *np.nanpercentile(draws, [2.5, 97.5])], 'p': max(p, 1 / 2000), 'n_flags': int(fl.sum()),
                                         'players': int(x.key[fl > 0].nunique()), 'wrong': float(np.mean((e[fl > 0] - med[fl > 0]) * sign < 0)),
                                         'years_in_rule_direction': f'{int(np.sum(np.array(by) * sign > 0))}/{len(by)}',
                                         'raw_basket_return': float(x[f'v_{h}'][fl > 0].sum() / x.v[fl > 0].sum() - 1), 'raw_all': float(x[f'v_{h}'].sum() / x.v.sum() - 1)}
                ps.append(o[f'{n} | next {h}m']['p'])
        for k, a, b in zip(o, holm(ps), bh(ps)):
            o[k]['survives_holm'], o[k]['survives_fdr10'] = bool(a), bool(b)
        out[kind] = {'series': LABEL[kind], 'rules': o}
        print('== rules', kind)
        for n, q in o.items():
            print(f'  {n:72s} {q["effect"][0]:+.3f} [{q["effect"][1]:+.3f},{q["effect"][2]:+.3f}] p={q["p"]:.3f} {"HOLM" if q["survives_holm"] else ("fdr" if q["survives_fdr10"] else ""):5s} wrong {q["wrong"]:.2f} yrs {q["years_in_rule_direction"]} n {q["n_flags"]}/{q["players"]} raw {q["raw_basket_return"]:+.2f} vs all {q["raw_all"]:+.2f}')
        save('s1_rules.json', out)


def calendar():
    out = {'_meta': {'evidence': 'REAL', 'unit': 'log(value+100) change of the group minus the average of all top-150 players in the same month; '
                     '+0.02 is about 2% better than average', 'interval': '95%, league years and players resampled'}}
    for kind in ('dp', 'dsf', 'oneqb'):
        d = prepare(kind)
        d['side'] = d.grp.str.split('_').str[1]
        o = {'by_month': {}}
        for h in (1, 3, 6, 12):
            x = d[d[f'y_{h}'].notna()].copy()
            x['rel'] = x[f'y_{h}'] - x.groupby('month')[f'y_{h}'].transform('mean')
            tw = TwoWay(x.ly, x.key, n=1000)
            for side in ('old', 'young'):
                s = (x.side == side).to_numpy()
                rel, cal = x.rel.to_numpy(), x.cal.to_numpy()
                masks = [(s & (cal == c)).astype(float) for c in range(1, 13)]
                allm = s.astype(float)
                st = lambda w: np.array([wmean(rel, w * k) for k in masks] + [wmean(rel, w * allm)])
                e, ci = st(np.ones(len(x))), tw.ci(st)
                o['by_month'][f'{side}, next {h}m'] = {**{c: [e[c - 1], ci[0][c - 1], ci[1][c - 1]] for c in range(1, 13)}, 'all months': [e[12], ci[0][12], ci[1][12]]}
            # out of sample: does last years' month pattern of a group predict this year's better than the group average?
            x['g'] = x.side + '_' + x.pos
            rows = []
            for m, te in x.groupby('month'):
                t = te.date.iloc[0]
                tr = x[x[f'end_{h}'] <= t]
                if tr.month.nunique() < 24:
                    continue
                gm = tr.groupby('g').rel.mean()
                cm = tr.groupby(['g', 'cal']).rel.agg(['sum', 'size'])
                k = 100
                q = te[['ly', 'key', 'rel', 'g', 'cal', 'month']].copy()
                base = q.g.map(gm).fillna(0).to_numpy()
                cc = cm.reindex(pd.MultiIndex.from_arrays([q.g, q.cal])).fillna(0).to_numpy()
                q['base'], q['cal_p'] = base, (cc[:, 0] + k * base) / (cc[:, 1] + k)
                rows.append(q)
            q = pd.concat(rows)
            tw2 = TwoWay(q.ly, q.key, n=2000)
            st = lambda w: np.array([r2(q.rel.to_numpy(), q.cal_p.to_numpy(), q.base.to_numpy(), w), r2(q.rel.to_numpy(), q.base.to_numpy(), np.zeros(len(q)), w)])
            e, ci = st(np.ones(len(q))), tw2.ci(st)
            o[f'out_of_sample_next_{h}m'] = {'r2_gain_of_month_pattern_over_group_mean': [e[0], ci[0][0], ci[1][0]],
                                             'r2_of_group_mean_over_nothing': [e[1], ci[0][1], ci[1][1]], 'n': len(q), 'league_years': int(q.ly.nunique())}
        # spring dilution: how much value do all held players lose when the rookie class enters the list?
        x = d[d.y_1.notna()]
        o['all_players_basket_change_by_month'] = {int(c): float(g.v_1.sum() / g.v.sum() - 1) for c, g in x.groupby('cal')}
        out[kind] = {'series': LABEL[kind], **o}
        print('== calendar', kind)
        for n, r in o['by_month'].items():
            print(f'  {n:18s}', ' '.join(f'{c}:{v[0]:+.3f}{"*" if v[1] * v[2] > 0 else " "}' for c, v in r.items()))
        for h in (1, 3, 6, 12):
            print('  OOS', h, {k: (np.round(v, 4).tolist() if isinstance(v, list) else v) for k, v in o[f'out_of_sample_next_{h}m'].items()})
        print('  basket by month', {k: round(v, 3) for k, v in o['all_players_basket_change_by_month'].items()})
        save('s1_calendar.json', out)


if __name__ == '__main__':
    momentum()
    rules()
    calendar()
