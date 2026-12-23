"""S1 panel: one row per (month, player) with point-in-time features and later value changes.

Usage: python3 -W ignore s1_panel.py            -> $FFCC_SEASON_TMP/s1_panel_{dp,dsf,oneqb}.parquet
Universe at date t: the top N (default 150) players by the series' own rank at t, rookies only from 1 May of their
rookie year (nobody holds them before the rookie draft). A player who has left the list later is worth 0, so
collapses are counted and survivorship does not flatter anything.
"""
import sys
import numpy as np, pandas as pd
from common import *

HORIZONS = (1, 3, 6, 12)
C = 100.0          # shift in log(value + C): stops near-worthless players from dominating relative changes
TOP = 200          # rows kept; the models use the top 150, the rest serves sensitivity checks


def lg(v):
    return np.log(np.asarray(v, float) + C)


def lookup(s, date, keys, col):
    x = s[s.date == date].set_index('key')[col]
    return x.reindex(keys).to_numpy()


def implied_gap(d, y, cols):
    """Residual of `y` on production within one date and position (ridge). Uses only rows of that same date."""
    out = np.full(len(d), np.nan)
    for p in SKILL:
        m = (d.pos == p).to_numpy()
        if m.sum() < 12:
            continue
        X = d.loc[m, cols].to_numpy(float)
        X = np.where(np.isfinite(X), X, np.nanmean(np.where(np.isfinite(X), X, np.nan), axis=0))
        X = np.nan_to_num(X)
        sd = X.std(0)
        Z = (X - X.mean(0)) / np.where(sd > 1e-9, sd, 1)
        t = y[m] - y[m].mean()
        b = np.linalg.solve(Z.T @ Z + 3.0 * np.eye(Z.shape[1]), Z.T @ t)
        out[m] = t - Z @ b
    return out


def build(kind, top=TOP, cutoff=None, months=None):
    """cutoff: pretend nothing dated after it exists (used by the leakage test)."""
    s = series(kind)
    if cutoff is not None:
        s = s[s.date <= cutoff]
    grid = month_grid(s.date)
    b = bio()
    rows = []
    idx = list(grid.index)
    for m in (idx if months is None else [x for x in idx if x in set(months)]):
        t = grid[m]
        d = s[s.date == t].copy()
        d['pick'] = b.pick.reindex(d.key).to_numpy()
        d['birth'] = b.birth.reindex(d.key).to_numpy()
        d['rookie'] = b.rookie.reindex(d.key).to_numpy()
        # rookies cannot be held before their rookie draft
        held = ~((d.rookie == t.year) & (t < pd.Timestamp(t.year, 5, 1))) & ~(d.rookie > t.year) & d.rookie.notna()
        d = d[held].sort_values('ecr').head(top).reset_index(drop=True)
        d['month'], d['date'] = m, t
        d['age'] = (t - d.birth).dt.days / 365.25
        season = t.year if t.month >= 9 else t.year - 1             # last season with games before t
        d['exp'] = (season - d.rookie + 1).clip(lower=0)            # seasons started, 0 = no NFL season yet
        d['lv'] = lg(d.v)
        keys = d.key.to_numpy()
        for k in (1, 3, 6, 12):
            m0 = m - pd.DateOffset(months=k)
            ok = m0 in grid.index and not (kind == 'dp' and (grid[m0] < METHOD_BREAK) != (t < METHOD_BREAK))
            d[f'mom{k}'] = d.lv - lg(np.nan_to_num(lookup(s, grid[m0], keys, 'v'))) if ok else np.nan
        # momentum measured to a snapshot 2 to 5 weeks old: shares no measurement error with the starting value
        lagd = s.date[(s.date <= t - pd.Timedelta(days=14)) & (s.date >= t - pd.Timedelta(days=35))].max()
        m3 = m - pd.DateOffset(months=3)
        ok = pd.notna(lagd) and m3 in grid.index and not (kind == 'dp' and (grid[m3] < METHOD_BREAK) != (t < METHOD_BREAK))
        d['mom3_skip'] = (lg(np.nan_to_num(lookup(s, lagd, keys, 'v'))) - lg(np.nan_to_num(lookup(s, grid[m3], keys, 'v')))) if ok else np.nan
        pr = production_at(t)
        d = d.join(pr.drop(columns='last'), on='key')
        d['noprod'] = d.gp.isna().astype(float)
        d['gp'] = d.gp.fillna(0)
        d['fpoe'] = d.ppg - d.xppg
        d['fpoe8'] = d.ppg8 - d.xppg8
        # 1QB versus 2QB disagreement: residual within date and position (a pure level effect would be mechanical)
        d['sfgap'] = 0.0
        if kind != 'oneqb':
            q = lg(d.v) - lg(d.v1)
            d['sfgap'] = q - pd.Series(q).groupby(d.pos).transform('mean')
        d['lpick'] = np.log(d.pick)
        cols = ['ppg', 'xppg', 'xppg8', 'gp', 'age', 'exp', 'lpick', 'noprod']
        d['gap'] = implied_gap(d.fillna({'ppg': 0, 'xppg': 0, 'xppg8': 0}), d.lv.to_numpy(), cols)   # + = market above production
        if 'sd' not in d:
            d['sd'] = np.nan
        d['dis'] = d.sd / d.ecr.clip(lower=5)
        # price a manager could really get if the trade closes about two weeks after the signal
        nxt = s.date[(s.date >= t + pd.Timedelta(days=7)) & (s.date <= t + pd.Timedelta(days=21))]
        nxt = nxt.iloc[np.argmin(np.abs((nxt - t).dt.days - 14))] if len(nxt) else None
        same = nxt is not None and not (kind == 'dp' and (t < METHOD_BREAK) != (nxt < METHOD_BREAK))
        d['v_entry'] = np.nan_to_num(lookup(s, nxt, keys, 'v')) if same else np.nan
        for h in HORIZONS:
            m1 = m + pd.DateOffset(months=h)
            ok = m1 in grid.index and not (kind == 'dp' and (t < METHOD_BREAK) != (grid[m1] < METHOD_BREAK))
            if ok:
                v1 = np.nan_to_num(lookup(s, grid[m1], keys, 'v'))
                d[f'v_{h}'], d[f'y_{h}'], d[f'end_{h}'] = v1, lg(v1) - d.lv, grid[m1]
            else:
                d[f'v_{h}'], d[f'y_{h}'], d[f'end_{h}'] = np.nan, np.nan, pd.NaT
        rows.append(d)
    d = pd.concat(rows, ignore_index=True)
    d['ly'] = league_year(d.date)
    d['cal'] = d.month.dt.month
    med = d.groupby('pos').age.transform('median')
    d['age'] = d.age.fillna(med)
    d['grp'] = [p + '_' + age_group(p, a) for p, a in zip(d.pos, d.age)]
    d['rk'] = d.groupby('month').ecr.rank(method='first')
    return d


if __name__ == '__main__':
    for kind in (sys.argv[1:] or ['dp', 'dsf', 'oneqb']):
        d = build(kind)
        d.to_parquet(f'{TMP}/s1_panel_{kind}.parquet')
        x = d[d.rk <= 150]
        print(kind, d.shape, 'months', d.month.nunique(), 'players', x.key.nunique())
        for h in HORIZONS:
            y = x[x[f'y_{h}'].notna()]
            print(f'  h={h:2d}m rows {len(y):6d} months {y.month.nunique():3d}  mean y {y[f"y_{h}"].mean():+.3f} sd {y[f"y_{h}"].std():.3f}'
                  f'  basket return {y[f"v_{h}"].sum() / y.v.sum() - 1:+.3f}  left list {np.mean(y[f"v_{h}"] == 0):.3f}')
