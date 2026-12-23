"""S1 panel: one row per (month, player) with point-in-time features and the prices at which he could be traded later.

Usage: python3 -W ignore s1_panel.py            -> $FFCC_SEASON_TMP/s1_panel_{dsf,oneqb}.parquet   (about 15 seconds)

Series   dsf = raw FantasyPros Superflex page (Oct 2020 on; used from Mar 2021, before that one single expert stood behind it),
         oneqb = raw 1QB page (Jan 2019 on). The older DynastyProcess 2QB series ('dp') changes method in May 2021 and is no longer used.
Universe the top 150 (rows to 200 are kept) by the price seen at t. Rookies only from 1 May of their rookie year: nobody holds them
         before the rookie draft. A player who has left the page later is worth 0, so collapses count and survivorship flatters nothing.
Prices   seen  = mean of the last 3 snapshots up to t   -> signals, universe, price level
         p_0   = mean of the snapshots in the 24 days after t  -> what a trade costs
         p_h   = the same average h months later. end_h = last snapshot used for it (a model may train on the row from then on).
"""
import sys
import numpy as np, pandas as pd
from common import *

HORIZONS = (1, 3, 6, 12)
C = 100.0          # shift in log(value + C): stops near-worthless players from dominating relative changes
TOP = 200
FIRST = {'dsf': '2021-03-01', 'oneqb': '2019-03-01'}


def lg(v):
    return np.log(np.asarray(v, float) + C)


@functools.lru_cache(maxsize=1)
def contract_ends():
    """gsis_id -> sorted list of (calendar year signed, last season covered). Year precision only (Over The Cap via nflverse);
    extensions are listed with their new years only, so the end can be one season too early."""
    c = pd.read_parquet(f'{f.DATA}/nflverse/historical_contracts.parquet', columns=['gsis_id', 'year_signed', 'years', 'position'])
    c = c[c.gsis_id.notna() & c.year_signed.between(2000, 2026) & (c.years > 0)]
    c['end'] = c.year_signed + c.years - 1
    return {k: sorted(zip(x.year_signed, x.end)) for k, x in c.groupby('gsis_id')}


def last_contract_year(keys, year):
    """1 if the latest contract signed in an EARLIER calendar year ends with the season of `year` (or before): he plays for a new deal."""
    e, out = contract_ends(), np.full(len(keys), np.nan)
    for i, k in enumerate(keys):
        x = [b for a, b in e.get(k, []) if a < year]
        if x:
            out[i] = float(x[-1] <= year)
    return out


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
    P = price_panel(kind) if cutoff is None else make_panel(s[s.date <= pd.Timestamp(cutoff)])
    dates, keys = P['dates'], P['keys']
    grid = month_grid(dates)
    ix = {m: dates.get_loc(t) for m, t in grid.items()}
    b = bio()
    pick, birth, rookie = b.pick.reindex(keys).to_numpy(), b.birth.reindex(keys).to_numpy(), b.rookie.reindex(keys).to_numpy()
    rows = []
    for m, i in ix.items():
        if m < pd.Timestamp(FIRST[kind]) or (months is not None and m not in months):
            continue
        t = dates[i]
        held = np.isfinite(rookie) & ~(rookie > t.year) & ~((rookie == t.year) & (t < pd.Timestamp(t.year, 5, 1))) & (P['seen'][i] > 0)
        o = np.where(held)[0]
        o = o[np.argsort(-P['seen'][i][o], kind='stable')][:top]
        d = pd.DataFrame({'month': m, 'date': t, 'key': keys[o], 'pos': P['pos'][i][o], 'rk': np.arange(1, len(o) + 1), 'v': P['seen'][i][o],
                          'v1': P['seen1'][i][o], 'p_0': P['trade'][i][o], 'pick': pick[o], 'rookie': rookie[o], 'team': P['team'][i][o]})
        d['age'] = (t - pd.to_datetime(birth[o])).days / 365.25
        season = t.year if t.month >= 9 else t.year - 1             # last season with games before t
        d['exp'] = (season - d.rookie + 1).clip(lower=0)            # seasons started, 0 = no NFL season yet
        d['lv'] = lg(d.v)
        for k in (1, 3, 6, 12):
            j = ix.get(m - pd.DateOffset(months=k))
            if j is None:
                d[f'mom{k}'] = np.nan
                continue
            was_pro = rookie[o] + (4 / 12) <= dates[j].year + (dates[j].month - 1) / 12      # he was in the NFL (after his draft) back then
            d[f'mom{k}'] = np.where(was_pro, d.lv - lg(P['seen'][j][o]), np.nan)
        j = ix.get(m - pd.DateOffset(months=6))
        t6 = P['team'][j][o] if j is not None else np.full(len(o), None, object)
        now = d.team.to_numpy(object)
        known = pd.notna(now) & pd.notna(t6)
        d['moved'] = np.where(known, ((now != t6) & (now != 'FA')).astype(float), np.nan)
        d['free'] = (now == 'FA').astype(float)
        d['walk'] = last_contract_year(d.key, t.year if t.month >= 3 else t.year - 1)
        a = [q for q in range(max(0, i - 2), i + 1)]
        with np.errstate(invalid='ignore', divide='ignore'):
            d['dis'] = np.nanmean(P['sd'][a][:, o], axis=0) / np.nanmean(P['ecr'][a][:, o], axis=0).clip(5)
        d = d.join(production_at(t).drop(columns='last'), on='key')
        d['noprod'] = d.gp.isna().astype(float)
        d['gp'] = d.gp.fillna(0)
        d['fpoe'], d['fpoe8'] = d.ppg - d.xppg, d.ppg8 - d.xppg8
        d['sfgap'] = 0.0
        if kind != 'oneqb':                                          # 2QB versus 1QB price, net of the position's average difference
            q = lg(d.v) - lg(d.v1)
            d['sfgap'] = q - pd.Series(q).groupby(d.pos).transform('mean')
        d['lpick'] = np.log(d.pick)
        d['gap'] = implied_gap(d.fillna({'ppg': 0, 'xppg': 0, 'xppg8': 0}), d.lv.to_numpy(), ['ppg', 'xppg', 'xppg8', 'gp', 'age', 'exp', 'lpick', 'noprod'])
        for h in HORIZONS:
            j = ix.get(m + pd.DateOffset(months=h))
            ok = j is not None and np.isfinite(P['trade'][j]).any()
            d[f'p_{h}'] = P['trade'][j][o] if ok else np.nan
            d[f'end_{h}'] = pd.Timestamp(P['trade_end'][j]) if ok else pd.NaT
        rows.append(d)
    d = pd.concat(rows, ignore_index=True)
    d['ly'] = league_year(d.month)            # by month, not by snapshot day: the 1 March view may be dated 26 February
    d['cal'] = d.month.dt.month
    d['age'] = d.age.fillna(d.groupby('pos').age.transform('median'))
    d['grp'] = [p + '_' + age_group(p, a) for p, a in zip(d.pos, d.age)]
    return d


if __name__ == '__main__':
    for kind in (sys.argv[1:] or ['dsf', 'oneqb']):
        d = build(kind)
        d.to_parquet(f'{TMP}/s1_panel_{kind}.parquet')
        x = d[d.rk <= 150]
        print(kind, d.shape, 'months', d.month.nunique(), 'players', x.key.nunique(), 'first', d.month.min().date(), 'last', d.month.max().date())
        for h in HORIZONS:
            y = x[x[f'p_{h}'].notna() & x.p_0.notna()]
            r = np.log(y[f'p_{h}'] + C) - np.log(y.p_0 + C)
            print(f'  h={h:2d}m rows {len(y):6d} months {y.month.nunique():3d} league years {y.ly.nunique()}  mean log change {r.mean():+.3f} sd {r.std():.3f}'
                  f'  basket return {y[f"p_{h}"].sum() / y.p_0.sum() - 1:+.3f}  value 0 later {np.mean(y[f"p_{h}"] == 0):.3f}')
        print('  coverage', {c: round(float(x[c].notna().mean()), 2) for c in ('mom1', 'mom3', 'mom6', 'mom12', 'moved', 'walk', 'dis', 'fpoe', 'xppg', 'pick')})
