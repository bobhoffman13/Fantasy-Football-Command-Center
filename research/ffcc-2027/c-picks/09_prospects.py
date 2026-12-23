"""PROSPECT SIGNALS (REAL): do age, combine tests and college metrics of the PlayerProfiler kind add anything to what is already known?

Three separate questions, because the answer decides WHEN such numbers are worth your attention.
  A  after the NFL Draft, long history    outcome: starter season within 3 years. Known already: position and draft pick. Classes 2008-2023
  B  after the NFL Draft, against the crowd   (1) starter within 3 years, known: pick and rookie rank, classes 2016-2023
                                              (2) one-year return against price (worth of the edge), 1QB classes 2019-2025
  C  before the NFL Draft                 (1) where he is drafted, and (2) how his value moves through the draft, given his rank among rookies on
                                              the last page before the draft. 1QB classes 2019-2026 (rank corrected for late experts)
Metrics rebuilt from public data (nflverse combine, cfbfastR-data / CollegeFootballData): age, weight, 40-yard speed score, burst (vertical +
broad jump), agility (cone + shuttle), dominator (share of team yards and touchdowns) in the last and best college season, breakout age, yards per team
pass attempt, receiving share of running backs, passing efficiency and rushing of quarterbacks.
Not rebuilt: target share (the public files name a target on 70% of incompletions in 2014-2019 but on 21% in 2024), yards per route (not public),
and PlayerProfiler's own composite scores (no dated history). Nothing here tests PlayerProfiler itself.
A metric is tested alone, on top of the baseline, leaving one class out. The class is the unit of every interval.
Writes results/prospects.json. Run after 05_fetch_college.py: python3 -W ignore research/ffcc-2027/c-picks/09_prospects.py
"""
import json, re
import numpy as np
import pandas as pd
from scipy import stats
import lib as L
import rookie_window as R

GOOD = {'age_draft': -1, 'wt': 1, 'speed_score': 1, 'burst': 1, 'agility': -1, 'dom_last': 1, 'dom_best': 1, 'breakout_age': -1, 'yards_per_team_att': 1, 'rb_rec_share': 1, 'qb_aya': 1, 'qb_rush_pg': 1}
USE = {'QB': ['age_draft', 'wt', 'speed_score', 'qb_aya', 'qb_rush_pg'], 'RB': ['age_draft', 'wt', 'speed_score', 'burst', 'agility', 'dom_last', 'dom_best', 'breakout_age', 'rb_rec_share'],
       'WR': ['age_draft', 'wt', 'speed_score', 'burst', 'agility', 'dom_last', 'dom_best', 'breakout_age', 'yards_per_team_att'], 'TE': ['age_draft', 'wt', 'speed_score', 'burst', 'agility', 'dom_last', 'dom_best', 'breakout_age', 'yards_per_team_att']}


def school(s):
    s = re.sub(r'\(.*?\)', '', str(s).lower()).replace('&', 'and').replace('.', ''); s = re.sub(r'\bst$', 'state', s.strip()); return re.sub(r'[^a-z]', '', re.sub(r'^(univ(ersity)? of|the) ', '', s))


def college_metrics(p):
    c = pd.read_parquet(L.CACHE / 'college.parquet'); c['key'] = R.key(c.player); c['sch'] = c.team.map(school); c['tot'] = c.rec_yds + c.rush_yds + c.cmp_yds
    by = {k: g for k, g in c.groupby('key')}; out = []
    for r in p.itertuples():
        g = by.get(r.key); q = {}
        if g is not None:
            g = g[g.season.between(r.cls - 5, r.cls - 1)]; own = g[g.sch == school(r.college)]
            if len(own):                                                  # transfers: keep other schools only in years without a season at the draft school
                g = pd.concat([own, g[~g.season.isin(own.season)]])
            g = g.sort_values('tot').drop_duplicates('season', keep='last').sort_values('season')
            g = g[g.season >= g.season.max() - 4] if len(g) else g
        if g is not None and len(g) and g.season.max() >= r.cls - 2:
            if r.pos == 'QB':
                a = g.iloc[-1]; att = a.cmp_n + a.inc_n + a.int_n; q = dict(qb_aya=(a.cmp_yds + 20 * a.cmp_td - 45 * a.int_n) / att if att >= 100 else np.nan, qb_rush_pg=a.rush_yds / max(a.gp, 1))
            else:
                y = (g.rec_yds + g.rush_yds) / (g.t_rec_yds + g.t_rush_yds) if r.pos == 'RB' else g.rec_yds / g.t_rec_yds; t = (g.rec_td + g.rush_td) / (g.t_rec_td + g.t_rush_td).clip(lower=1) if r.pos == 'RB' else g.rec_td / g.t_rec_td.clip(lower=1)
                dom = (y + t) / 2; hit = g.season[dom >= (.20 if r.pos == 'WR' else .15)]; age = lambda s: r.age_draft - (r.cls - s) + .35
                q = dict(dom_last=dom.iloc[-1], dom_best=dom.max(), breakout_age=age(hit.min()) if len(hit) else age(r.cls), yards_per_team_att=(g.rec_yds / g.t_att.clip(lower=1)).iloc[-1], rb_rec_share=(g.rec_yds / g.t_rec_yds).iloc[-1])
        out.append(q)
    return pd.concat([p.reset_index(drop=True), pd.DataFrame(out)], axis=1)


def z(tr, te, m):
    mu, sd = tr[m].mean(), tr[m].std(); f = lambda d: ((d[m] - mu) / (sd if sd > 0 else 1)).clip(-3, 3).fillna(0).values
    return f(tr), f(te)


def logit(X, y, ridge):
    b = np.zeros(X.shape[1]); D = np.diag(np.r_[1e-6, np.full(X.shape[1] - 1, ridge)])
    for _ in range(50):
        p = 1 / (1 + np.exp(-np.clip(X @ b, -30, 30))); st = np.linalg.solve(X.T @ (X * (p * (1 - p))[:, None]) + D, X.T @ (y - p) - D @ b); b += st
        if np.abs(st).max() < 1e-8:
            break
    return b


def loco(d, metrics, base, y='hit'):
    """Log-loss gain per class (baseline minus baseline + metrics), leaving that class out of the fit. Also the sign of the effect."""
    out, sign = {}, []
    for c in sorted(d.cls.unique()):
        tr, te = d[d.cls != c], d[d.cls == c]; B = lambda q: np.column_stack([np.ones(len(q))] + [np.log(q[k]) for k in base] + [q[base[0]] / 50]); Xa, Xb = B(tr), B(te); s = np.where(Xa[:, 1:].std(0) > 1e-9, Xa[:, 1:].std(0), 1); m = Xa[:, 1:].mean(0); Xa[:, 1:], Xb[:, 1:] = (Xa[:, 1:] - m) / s, (Xb[:, 1:] - m) / s
        Z = [z(tr, te, k) for k in metrics]; Ya, Yb = np.column_stack([Xa] + [a for a, _ in Z]), np.column_stack([Xb] + [b for _, b in Z]); yt = tr[y].values.astype(float)
        p0 = 1 / (1 + np.exp(-Xb @ logit(Xa, yt, 1.0))); w = logit(Ya, yt, 1.0 if len(metrics) == 1 else 5.0); p1 = 1 / (1 + np.exp(-Yb @ w)); out[int(c)] = (L.log_loss(te[y], p0) - L.log_loss(te[y], p1), len(te)); sign.append(w[Xa.shape[1]])
    return out, float(np.mean(sign))


def summary(e, extra=None):
    x = [v[0] for v in e.values()]; r = L.boot_mean_ci(x); t = stats.ttest_1samp(x, 0); return dict(classes=len(x), n=int(sum(v[1] for v in e.values())), gain=r['mean'], ci95=r['t'], p=float(t.pvalue), better_in=int(sum(v > 0 for v in x)), **(extra or {}))


def corr(d, m, y, base):
    """Per class: rank correlation of the metric with the outcome after taking out position and the baseline rank. Mean over classes with a t interval."""
    rs = []
    for c, q in d.groupby('cls'):
        q = q[q[m].notna() & q[y].notna()]
        if len(q) < 8:
            continue
        X = np.column_stack([np.ones(len(q)), stats.rankdata(q[base]), stats.rankdata(q[base]) ** 2] + [(q.pos == k).astype(float) for k in q.pos.unique()[1:]]); f = lambda v: v - X @ np.linalg.lstsq(X, v, rcond=None)[0]
        rs.append((float(np.corrcoef(f(stats.rankdata(q[m]).astype(float)), f(stats.rankdata(q[y]).astype(float)))[0, 1]), len(q)))
    x = [r for r, _ in rs]
    if len(x) < 3:
        return None
    r = L.boot_mean_ci(x); return dict(classes=len(x), n=int(sum(k for _, k in rs)), corr=r['mean'], ci95=r['t'], p=float(stats.ttest_1samp(x, 0).pvalue), same_sign=int(max(sum(v > 0 for v in x), sum(v < 0 for v in x))), expected_sign=GOOD.get(m))


def holm(cells):
    k = sorted(cells, key=lambda c: c['p']); run = 0
    for i, c in enumerate(k):
        run = max(run, min(1, c['p'] * (len(k) - i))); c['p_adjusted'] = run


def capital_against_rank(t):
    """Rookies whose NFL pick is better than their rookie rank suggests, against those whose pick is worse. Slots 4-36 (at the very top both agree)."""
    out = {}
    for fmt in L.FORMATS:
        d = t[(t.fmt == fmt) & t.r1.notna() & t.w0.notna() & t.slot.between(4, 36)].copy(); d['edge'] = np.log(d.r1 + 150) - np.log(d.w0 + 150); d['gap'] = np.log(d.slot) - np.log(d['pick'].fillna(270) / 4)
        d['gap'] -= d.groupby(['cls', 'pos']).gap.transform('mean'); d['neg'] = d.gap; c = corr(d, 'neg', 'edge', 'slot'); d['g3'] = d.groupby('cls').gap.rank(pct=True); by = {}
        for k, q in d.groupby('cls'):
            hi, lo = q[q.g3 > 2 / 3], q[q.g3 <= 1 / 3]; by[int(k)] = float(np.log((hi.r1.sum() / hi.w0.sum()) / (lo.r1.sum() / lo.w0.sum())))
        later = {}                                                       # same question with the price of mid June and of late August: is it only that experts update late?
        w = pd.read_parquet(L.CACHE / 'windows.parquet'); pg = dict(sf='sf', oneqb='one')[fmt]; lam = json.loads((L.RESULTS / 'worth.json').read_text())['_meta']['lambda_'][f'{fmt}_1y']
        for s in ('june', 'camp'):
            x = w[(w.cls <= L.LAST_COMPLETE_SEASON) & w[f'w_{pg}_{s}'].notna() & w[f'v_{pg}_y1'].notna()].copy(); x['slot'] = x.groupby('cls')[f'w_{pg}_{s}'].rank(ascending=False, method='first'); x = x[x.slot.between(4, 36)]
            x['edge'] = np.log(x[f'v_{pg}_y1'] + lam * x[f'p1_{fmt}'].fillna(0) + 150) - np.log(x[f'w_{pg}_{s}'] + 150); x['neg'] = -np.log(x['pick'].fillna(270)); later[s] = corr(x, 'neg', 'edge', 'slot')
        adp = pd.read_parquet(L.CACHE / 'real_adp_2019_2021.parquet'); m = d[d.cls <= 2021].merge(adp[adp.fmt == fmt][['cls', 'gsis_id', 'avg_pick']].dropna().drop_duplicates(['cls', 'gsis_id']), on=['cls', 'gsis_id'])
        m['adp'] = m.groupby('cls').avg_pick.rank(method='first'); m['logr'] = np.log(m.r1 + 150); m['neg'] = -np.log(m['pick'].fillna(270)); later['against real draft positions 2019-2021'] = corr(m, 'neg', 'logr', 'adp')
        r = L.boot_mean_ci(list(by.values())); out[fmt] = dict(rank_correlation=c, other_yardsticks=later, best_third_over_worst_third=dict(classes=r['n'], ratio=float(np.exp(r['mean'])), ci95=[float(np.exp(v)) for v in r['t']], by_class={k: float(np.exp(v)) for k, v in by.items()}),
            beat_price={nm: float((q.r1 > q.w0).mean()) for nm, q in (('best third', d[d.g3 > 2 / 3]), ('worst third', d[d.g3 <= 1 / 3]))})
    return out


def main():
    p = pd.read_parquet(L.CACHE / 'panel.parquet'); p['key'] = R.key(p['name']); p = p[p.pos.isin(L.POS) & ~p.was_fb.fillna(False).astype(bool)]; p = college_metrics(p); p['hit'] = (p.best3_sf >= 2).where(p.best3_sf.notna())
    res = {'_meta': dict(evidence='REAL', unit='one draft class', target_share='not rebuilt: targets on incompletions named for 67% (2014), 70% (2019), 21% (2024)', multiple_tests='p_adjusted = Holm within each question',
                         coverage={k: {m: float(p[(p.pos == k) & p.cls.between(2008, 2025)][m].notna().mean()) for m in USE[k]} for k in L.POS})}
    # ---- A: long history, draft pick known
    a = p[p.cls.between(2008, 2023) & p.hit.notna()].copy(); a['hit'] = a.hit.astype(float); A = {}
    for pos in L.POS:
        d = a[a.pos == pos]; A[pos] = {}
        for m in USE[pos]:
            e, s = loco(d, [m], ['pick']); A[pos][m] = summary(e, dict(direction='as claimed' if s * GOOD[m] > 0 else 'opposite', effect_per_sd=s, with_metric=int(d[m].notna().sum())))
        e, _ = loco(d, USE[pos], ['pick']); A[pos]['ALL TOGETHER'] = summary(e)
    holm([v for pos in L.POS for k, v in A[pos].items() if k != 'ALL TOGETHER']); res['A_beyond_draft_pick'] = A
    a['one'] = 1.0                                                       # control: the same metrics when the draft pick is NOT known
    for base, nm in ((['pick'], 'A_all_metrics_all_positions'), (['one'], 'A_control_draft_pick_unknown')):
        pool = {c: [0, 0] for c in a.cls.unique()}
        for pos in L.POS:                                                # all metrics, all positions: one number
            for c, (g, n) in loco(a[a.pos == pos], USE[pos], base)[0].items():
                pool[c][0] += g * n; pool[c][1] += n
        res[nm] = summary({c: (g / n, n) for c, (g, n) in pool.items()})
    pool = {c: [0, 0] for c in a.cls.unique()}                          # and what the draft pick itself is worth on the same scale
    for pos in L.POS:
        d = a[a.pos == pos].assign(lp=lambda q: -np.log(q['pick']))
        for c, (g, n) in loco(d, ['lp'], ['one'])[0].items():
            pool[c][0] += g * n; pool[c][1] += n
    res['A_control_draft_pick_alone'] = summary({c: (g / n, n) for c, (g, n) in pool.items()})
    # ---- B: against the crowd after the draft
    t = pd.read_parquet(L.CACHE / 'slots.parquet'); t = t[t.fmt == 'oneqb']; keep = ['cls', 'gsis_id', 'college', 'hit'] + sorted({m for v in USE.values() for m in v}); m1 = t.merge(p[keep].dropna(subset=['gsis_id']).drop_duplicates(['cls', 'gsis_id']), on=['cls', 'gsis_id'], how='left')
    b = m1[m1.cls.between(2016, 2023) & m1.hit.notna() & m1['pick'].notna()].copy(); b['hit'] = b.hit.astype(float); B = {}
    for pos in ('RB', 'WR'):
        d = b[b.pos == pos]; B[pos] = {}
        for m in USE[pos]:
            e, s = loco(d, [m], ['slot', 'pick']); B[pos][m] = summary(e, dict(direction='as claimed' if s * GOOD[m] > 0 else 'opposite'))
    holm([v for pos in B for v in B[pos].values()]); res['B1_beyond_pick_and_consensus_starter'] = B
    r = m1[m1.cls.between(2019, 2025) & m1.r1.notna() & m1.w0.notna() & (m1.slot <= 36)].copy(); r['edge'] = np.log(r.r1 + 150) - np.log(r.w0 + 150); names = ['age_draft', 'wt', 'speed_score', 'burst', 'agility', 'dom_last', 'dom_best', 'breakout_age', 'yards_per_team_att']
    r['pick_vs_rank'] = np.log(r['pick'].fillna(270)) - r.groupby('cls').slot.transform(np.log); GOOD['pick_vs_rank'] = -1
    B2 = {'all positions': {m: corr(r, m, 'edge', 'slot') for m in names + ['pick_vs_rank']}, 'WR': {m: corr(r[r.pos == 'WR'], m, 'edge', 'slot') for m in names}, 'RB': {m: corr(r[r.pos == 'RB'], m, 'edge', 'slot') for m in names[:8] + ['rb_rec_share']}}
    B2 = {k: {m: v for m, v in q.items() if v} for k, q in B2.items()}; holm([v for q in B2.values() for v in q.values()]); res['B2_one_year_return_against_price'] = B2
    res['B3_draft_capital_against_rank'] = capital_against_rank(pd.read_parquet(L.CACHE / 'slots.parquet'))
    # ---- C: before the draft
    w = pd.read_parquet(L.CACHE / 'windows.parquet'); w = w.merge(p[[k for k in keep if k not in ('age_draft', 'hit')]].dropna(subset=['gsis_id']).drop_duplicates(['cls', 'gsis_id']), on=['cls', 'gsis_id'], how='left'); w = w[w.w_one_pre > 0].copy(); w['pre_rank'] = w.groupby('cls').w_one_pre.rank(ascending=False, method='first'); w = w[w.pre_rank <= 48]
    w['drafted'] = -np.log(w['pick'].fillna(300)); w['move'] = np.log(w.w_one_post + 150) - np.log(w.w_one_pre + 150); C = {}
    for y, nm in (('drafted', 'drafted earlier than his rank'), ('move', 'value through the draft')):
        C[nm] = {k: {m: v for m in names if (v := corr(w if k == 'all positions' else w[w.pos == k], m, y, 'pre_rank'))} for k in ('all positions', 'WR', 'RB')}; holm([v for q in C[nm].values() for v in q.values()])
    C['what does move value'] = corr(w.assign(neg=w.drafted), 'neg', 'move', 'pre_rank'); res['C_before_the_draft'] = C
    L.save('prospects.json', res); return res


if __name__ == '__main__':
    r = main(); f = lambda v: '' if v is None else f"{v.get('gain', v.get('corr')):+.3f} [{v['ci95'][0]:+.3f},{v['ci95'][1]:+.3f}] p{v['p']:.3f}" + (f"/adj {v['p_adjusted']:.2f}" if 'p_adjusted' in v else '') + (f" {v['direction'][:3]}" if 'direction' in v else '') + f" n{v['n']} c{v['classes']}"
    print({k: {m: round(x, 2) for m, x in v.items()} for k, v in r['_meta']['coverage'].items()}); print('A pooled', f(r['A_all_metrics_all_positions'])); print('control, pick unknown', f(r['A_control_draft_pick_unknown'])); print('control, pick alone', f(r['A_control_draft_pick_alone'])); print('capital against rank', L.clean(r['B3_draft_capital_against_rank']))
    for q in ('A_beyond_draft_pick', 'B1_beyond_pick_and_consensus_starter', 'B2_one_year_return_against_price'):
        for pos, v in r[q].items():
            print(q[:2], pos); [print(f'   {m:20s}', f(x)) for m, x in v.items()]
    for nm, v in r['C_before_the_draft'].items():
        if 'corr' in v:
            print('C', nm, f(v)); continue
        for pos, u in v.items():
            print('C', nm, pos); [print(f'   {m:20s}', f(x)) for m, x in u.items()]
