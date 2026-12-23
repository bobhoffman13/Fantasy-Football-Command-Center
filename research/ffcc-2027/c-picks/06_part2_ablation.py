"""PART 2 (REAL ablation): do age, combine tests, athletic composites and college production add anything once draft
capital and position are known?

Design    The baseline is the part 1 curve: position and pick number. Extra features enter as a correction to its log-odds,
          with a ridge penalty chosen on earlier classes. An infinite penalty returns the baseline, so a useless feature set
          can only cost a little noise. Gradient boosting (LightGBM) gets the same baseline and features.
Folds     Chronological. Class y is predicted from classes <= y-3, whose three-year windows had finished.
Interval  t interval on per-class differences in log loss (classes, not players, are the independent unit).
Missing   Combine and pro-day numbers are often missing and that is informative, so each group has a "missing" flag.
          EXCEPTION: age is missing only for players who never appeared in the NFL (102 of 102 were busts). That is hindsight,
          so those rows get a random age from their position and no flag.
Writes results/part2_ablation.json.   Run: python3 -W ignore research/ffcc-2027/c-picks/06_part2_ablation.py
"""
import importlib, json, sys
import numpy as np
import pandas as pd
import lightgbm as lgb
import lib as L
P1 = importlib.import_module('03_part1_capital')

COMBINE = ['ht_in', 'wt', 'forty', 'vertical', 'broad_jump', 'cone', 'shuttle', 'bench']
COMPOSITE = ['speed_score', 'burst', 'agility']
COLLEGE = {'WR': ['dom_best', 'dom_last', 'yptpa_best', 'breakout_age', 'no_breakout'], 'TE': ['dom_best', 'dom_last', 'yptpa_best', 'breakout_age', 'no_breakout'],
           'RB': ['rshare_best', 'rshare_last', 'recsh_best'], 'QB': ['aya_last', 'rypg_last']}
ALLCOL = sorted({c for v in COLLEGE.values() for c in v})
LAMS = [3, 10, 30, 100, 300, 1000, 1e5]


def data():
    a = P1.load(); rng = np.random.default_rng(1)
    miss = a.age_draft.isna()
    for p in L.POS:                                            # no flag, random donor: hides a hindsight-only signal
        k = miss & (a.pos == p); a.loc[k, 'age_draft'] = rng.choice(a[~miss & (a.pos == p) & (a['round'] >= 5)].age_draft, k.sum())
    c = pd.read_parquet(L.CACHE / 'college_features.parquet').drop(columns=['how'])
    a = a.merge(c, on=['cls', 'pick'], how='left')
    for col in ALLCOL:                                         # a feature is defined only for the positions it is meant for
        a.loc[~a.pos.isin([p for p, v in COLLEGE.items() if col in v]), col] = np.nan
    return a


def design(tr, te, sets):
    """Within-position z-scores (training statistics), clipped at 3; one pooled column plus one per position; missing flags."""
    X, Y, names = [], [], []

    def add(col, flag):
        z1, z2 = np.zeros(len(tr)), np.zeros(len(te))
        for p in L.POS:
            i, j = (tr.pos == p).values, (te.pos == p).values; v = tr[col].values[i]
            if np.isfinite(v).sum() < 25:
                continue
            m, s = np.nanmean(v), np.nanstd(v) + 1e-9
            z1[i] = np.clip(np.nan_to_num((v - m) / s), -3, 3); z2[j] = np.clip(np.nan_to_num((te[col].values[j] - m) / s), -3, 3)
        X.append(z1); Y.append(z2); names.append(col)
        for p in L.POS:
            i, j = (tr.pos == p).values, (te.pos == p).values
            if np.abs(z1[i]).sum() > 0:
                X.append(np.where(i, z1, 0) * 0.7); Y.append(np.where(j, z2, 0) * 0.7); names.append(f'{col}:{p}')
        if flag:
            f1, f2 = tr[col].isna().astype(float).values, te[col].isna().astype(float).values
            X.append(f1 - f1.mean()); Y.append(f2 - f1.mean()); names.append(f'missing {col}')
    if 'age' in sets:
        add('age_draft', False)
    if 'combine' in sets:
        for c in COMBINE:
            add(c, c in ('forty', 'vertical', 'cone'))
        X.append(tr.invited.astype(float).values - .8); Y.append(te.invited.astype(float).values - .8); names.append('invited')
    if 'composite' in sets:
        for c in COMPOSITE:
            add(c, 'combine' not in sets)
    if 'college' in sets:
        for c in ALLCOL:
            add(c, False)
        f1, f2 = (~tr.col_found.fillna(False).astype(bool)).astype(float).values, (~te.col_found.fillna(False).astype(bool)).astype(float).values
        X.append(f1); Y.append(f2); names.append('college not found')
    return np.column_stack(X), np.column_stack(Y), names


def ridge_offset(X, y, off, lam, iters=50):
    b = np.zeros(X.shape[1] + 1); A = np.c_[np.ones(len(y)), X]; R = np.diag([1.0] + [lam] * X.shape[1])
    for _ in range(iters):
        p = 1 / (1 + np.exp(-np.clip(off + A @ b, -30, 30)))
        st = np.linalg.solve(A.T @ (A * (p * (1 - p))[:, None]) + R, A.T @ (y - p) - R @ b); b += st
        if np.abs(st).max() < 1e-8:
            break
    return b


def baseline(tr, te, y):
    pooled = P1.fit_logit(tr['pick'], y); o1, o2 = np.zeros(len(tr)), np.zeros(len(te))
    for p in L.POS:
        i, j = (tr.pos == p).values, (te.pos == p).values; b = P1.fit_logit(tr[i]['pick'], y[i], prior=pooled)
        o1[i], o2[j] = P1.pred_logit(b, tr[i]['pick']), P1.pred_logit(b, te[j]['pick'])
    lo = lambda q: np.log(np.clip(q, 1e-4, 1 - 1e-4) / (1 - np.clip(q, 1e-4, 1 - 1e-4)))
    return lo(o1), lo(o2)


def pos_only(tr, te, y):
    m = pd.Series(y, index=tr.index).groupby(tr.pos).mean().clip(.01, .99); lo = np.log(m / (1 - m))
    return tr.pos.map(lo).values, te.pos.map(lo).values


def inner_folds(tr):
    cs = sorted(tr.cls.unique()); k = max(3, len(cs) // 3)
    return [(tr.cls < c, tr.cls == c) for c in cs[-k:] if (tr.cls < c).sum() >= 150]


def choose(tr, y, sets, base, fit, grid):
    """Tune on the last third of the training classes, always predicting forward."""
    s = np.zeros(len(grid))
    for a_, b_ in inner_folds(tr):
        t1, t2 = tr[a_], tr[b_]; y1, y2 = y[a_.values], y[b_.values]; o1, o2 = base(t1, t2, y1); X1, X2, _ = design(t1, t2, sets)
        for i, g in enumerate(grid):
            s[i] += L.log_loss(y2, fit(X1, y1, o1, X2, o2, g)) * len(y2)
    return grid[int(np.argmin(s))] if s.any() else grid[-1]


def lin(X1, y1, o1, X2, o2, lam):
    b = ridge_offset(X1, y1, o1, lam); return 1 / (1 + np.exp(-(o2 + b[0] + X2 @ b[1:])))


def gbm(X1, y1, o1, X2, o2, rounds):
    d = lgb.Dataset(X1, y1, init_score=o1, free_raw_data=False)
    m = lgb.train(dict(objective='binary', learning_rate=.03, num_leaves=6, min_data_in_leaf=40, feature_fraction=.6, bagging_fraction=.8, bagging_freq=1, lambda_l2=5,
                       num_threads=1, verbose=-1, seed=3), d, int(rounds)) if rounds else None
    z = o2 if m is None else o2 + m.predict(X2, raw_score=True)
    return 1 / (1 + np.exp(-z))


def run(a, k, sets, first_train, first_test, base=baseline, use_gbm=True):
    """Per-class predictions for the baseline, ridge and boosting."""
    out = []
    for c in range(first_test, 2024):
        tr, te = a[a.cls.between(first_train, c - 3)], a[a.cls == c]; y = (tr.best3_sf >= k).astype(float).values
        o1, o2 = base(tr, te, y); p0 = 1 / (1 + np.exp(-o2)); X1, X2, _ = design(tr, te, sets)
        lam = choose(tr, y, sets, base, lin, LAMS); r = dict(cls=c, pos=te.pos.values, y=(te.best3_sf >= k).astype(int).values, base=p0, ridge=lin(X1, y, o1, X2, o2, lam), lam=lam)
        if use_gbm:
            n = choose(tr, y, sets, base, gbm, [0, 15, 40, 100]); r['gbm'] = gbm(X1, y, o1, X2, o2, n); r['rounds'] = n
        out.append(pd.DataFrame(r))
    return pd.concat(out, ignore_index=True)


def score(o, m='ridge'):
    g = o.groupby('cls'); d = np.array([L.log_loss(x.y, x.base) - L.log_loss(x.y, x[m]) for _, x in g])
    s = L.boot_mean_ci(d)
    return dict(n=len(o), classes=int(o.cls.nunique()), events=int(o.y.sum()), log_loss_base=L.log_loss(o.y, o.base), log_loss=L.log_loss(o.y, o[m]), auc_base=L.auc(o.y, o.base), auc=L.auc(o.y, o[m]),
                gain=s['mean'], gain_t95=s['t'], gain_boot95=s['boot'], classes_improved=int((d > 0).sum()))


def singles(a, k, first):
    """Each feature on its own: log-odds change per standard deviation at the same position and pick (all classes), interval
    from resampling classes, and the honest out-of-sample gain."""
    res = {}
    for nm, sets, col in [('age (older)', 'age', 'age_draft')] + [(c, 'x', c) for c in COMBINE + COMPOSITE] + [(c, 'x', c) for c in ALLCOL]:
        for scope in ['all'] + list(L.POS):
            d = a[a.cls >= first[0 if col not in ALLCOL else 1]]
            if scope != 'all':
                d = d[d.pos == scope]
            d = d[d[col].notna()]
            if len(d) < 120 or d[col].nunique() < 2:
                continue
            y = (d.best3_sf >= k).astype(float).values; o1, _ = baseline(d, d, y)
            z = d.groupby('pos')[col].transform(lambda v: ((v - v.mean()) / (v.std() + 1e-9)).clip(-3, 3)).values
            G = {c: np.flatnonzero(d.cls.values == c) for c in d.cls.unique()}; ks = list(G)
            est = ridge_offset(z[:, None], y, o1, 1.0)[1]; rng = np.random.default_rng(5); bs = []
            for _ in range(300):
                i = np.concatenate([G[ks[j]] for j in rng.integers(0, len(ks), len(ks))]); bs.append(ridge_offset(z[i][:, None], y[i], o1[i], 1.0)[1])
            res.setdefault(nm, {})[scope] = dict(n=len(d), log_odds_per_sd=float(est), ci95=[float(v) for v in np.percentile(bs, [2.5, 97.5])])
    return res


def main():
    a = data(); res = {'_meta': dict(evidence='REAL', target='best season in years 1-3 (Superflex tiers), half-PPR, +0.5 per TE catch', folds='class y predicted from classes <= y-3',
                                     combine_classes='2000-2023', college_classes='2005-2023', college_source='cfbfastR-data (CC BY 4.0), CollegeFootballData.com',
                                     composites=dict(speed_score='weight*200/forty^4', burst='mean of standardised vertical and broad jump', agility='three-cone + shuttle (lower is better)'))}
    q = a[a.cls >= 2000]
    res['missingness'] = {c: dict(share_missing=float(q[c].isna().mean()), starter_rate_measured=float((q[q[c].notna()].best3_sf >= 2).mean()), starter_rate_missing=float((q[q[c].isna()].best3_sf >= 2).mean()))
                          for c in ('forty', 'vertical', 'cone', 'bench')}
    P = [('age', ('age',)), ('combine tests', ('combine',)), ('composites', ('composite',)), ('age + combine + composites', ('age', 'combine', 'composite'))]
    for tgt, k in (('starter', 2), ('elite', 3), ('useful', 1)):
        r = {}
        for nm, sets in P:
            o = run(a, k, sets, 2000, 2009, use_gbm=(tgt != 'useful')); r[nm] = {m: score(o, m) for m in ('ridge', 'gbm') if m in o}
            r[nm]['typical_penalty'] = float(np.median(o.lam)); r[nm]['by_position'] = {p: score(o[o.pos == p])['gain'] for p in L.POS}
        for nm, sets in [('college production', ('college',)), ('age + combine + composites + college', ('age', 'combine', 'composite', 'college'))]:
            o = run(a, k, sets, 2005, 2013, use_gbm=(tgt != 'useful')); r[nm] = {m: score(o, m) for m in ('ridge', 'gbm') if m in o}
            r[nm]['typical_penalty'] = float(np.median(o.lam)); r[nm]['by_position'] = {p: score(o[o.pos == p])['gain'] for p in L.POS}
        res[f'added_to_capital_{tgt}'] = r
        print(tgt, json.dumps(L.clean({n: {m: (v[m]['gain'], v[m]['gain_t95'], f"{v[m]['classes_improved']}/{v[m]['classes']}") for m in ('ridge', 'gbm') if m in v} | {'pen': v['typical_penalty'], 'pos': v['by_position']} for n, v in r.items()})), flush=True)
    # the same features WITHOUT draft capital: proof that they carry signal the NFL has already priced in
    r = {}
    for nm, sets, ft, fs in [('age + combine + composites', ('age', 'combine', 'composite'), 2000, 2009), ('college production', ('college',), 2005, 2013), ('everything', ('age', 'combine', 'composite', 'college'), 2005, 2013)]:
        o = run(a, 2, sets, ft, fs, base=pos_only, use_gbm=False); r[nm] = score(o)
        oc = run(a, 2, ('age',), ft, fs, use_gbm=False); r[nm]['auc_draft_capital_same_players'] = L.auc(oc.y, oc.base)
    res['without_draft_capital_starter'] = r; print('no capital', json.dumps(L.clean({k: (v['auc_base'], v['auc'], v['auc_draft_capital_same_players'], v['gain'], v['gain_t95']) for k, v in r.items()})))
    res['single_features_starter'] = singles(a, 2, (2000, 2005))
    n = sum(len(v) for v in res['single_features_starter'].values()); sig = sum(1 for v in res['single_features_starter'].values() for d in v.values() if d['ci95'][0] * d['ci95'][1] > 0)
    res['single_features_note'] = dict(tests=n, intervals_excluding_zero=sig, expected_by_chance=round(0.05 * n, 1)); print(res['single_features_note'])
    for f_, v in res['single_features_starter'].items():
        print(f'{f_:14s}', {s: (round(d['log_odds_per_sd'], 2), [round(x, 2) for x in d['ci95']], d['n']) for s, d in v.items()})
    L.save('part2_ablation.json', res)


if __name__ == '__main__':
    main()
