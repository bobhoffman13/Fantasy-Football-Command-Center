"""Rookie slot table shared by parts 4, 5 and the parameter file: who went k-th in each class and what became of him.

Slot order   consensus overall rank within the class at the 'post' snapshot (about two weeks after the NFL Draft),
             1QB for classes 2019-2026 and Superflex for 2021-2026. Classes 2016-2018 (and 2019 Superflex) use rookie draft
             position from the DynastyProcess archive (see 02_fetch_archive.py). Superflex 2020 has an order (modelled 2QB rank)
             but no price, because the Superflex page did not exist yet.
Later worth  consensus value (1QB or Superflex) about 12, 24 and 36 months later; unranked = 0.
Production   points above a replacement starter in seasons 1, 2, 3.
Total return value after h years + lambda_h * points above replacement in those h years, where lambda_h is the exchange
             rate that makes the average VETERAN of the same dates break even. It answers: which veteran price would
             have returned the same? Veterans = everyone ranked at the same snapshot who is not in the class.
"""
import numpy as np
import pandas as pd
import lib as L
import rookie_window as R

LAST = L.LAST_COMPLETE_SEASON
PAGE = {'sf': 'sf', 'oneqb': 'one'}


def assets():
    """Every ranked player at every post-draft snapshot with later value and production. Cached."""
    p = L.CACHE / 'assets.parquet'
    if p.exists():
        return pd.read_parquet(p)
    x = R.store(); w = pd.read_parquet(L.CACHE / 'windows.parquet')
    s = L.season_table()
    ids = L.f.ids(); nm = dict(zip(R.key(ids.name) + '|' + ids.position.fillna(''), ids.gsis_id))
    yr = pd.to_numeric(ids.drop_duplicates('fp_id').set_index('fp_id').draft_year, errors='coerce')
    gs = L.f.fp_to_gsis()
    out = []
    for fmt, page in PAGE.items():
        par = s.set_index(['season', 'gsis_id'])[f'par_{fmt}']
        for c in range(2019, 2026):
            T = R.targets(c, L.DRAFT_START[c]); r0 = R.snap(x, page, *T['post'])
            if r0 is None or abs((r0[0] - T['post'][1]).days) > 21:
                continue
            q = r0[1][['pid', 'key', 'fp_id', 'player', 'pos', 'ecr']].copy()
            q['fmt'], q['cls'], q['t0'], q['v0'] = fmt, c, r0[0], L.value(q.ecr)
            q['w0'] = L.value(R.settled_rank(r0[1], set(w[w.cls == c].pid)).values)       # price with late experts taken out (rookies only)
            q = q.merge(w[w.cls == c][['pid', 'gsis_id']].rename(columns={'gsis_id': 'g'}), on='pid', how='left', indicator='m')
            q['rookie'] = q.m.eq('both')
            q['gsis_id'] = q.g.fillna(q.fp_id.map(gs)).fillna(q.pid.map(gs)).fillna((q.key + '|' + q.pos).map(nm))
            q['exp'] = c - q.fp_id.map(yr).fillna(q.pid.map(yr))
            for h, nmh in ((1, 'y1'), (2, 'y2'), (3, 'y3')):
                r = R.snap(x, page, *T[nmh]) if c + h - 1 <= LAST else None
                q[f'v{h}'] = np.nan if r is None else pd.Series(L.value(q.pid.map(r[1].set_index('pid').ecr))).fillna(0).values
                q[f'p{h}'] = [par.get((c + h - 1, g), 0.0) if isinstance(g, str) else 0.0 for g in q.gsis_id] if c + h - 1 <= LAST else np.nan
            out.append(q.drop(columns=['m', 'g']))
    a = pd.concat(out, ignore_index=True)
    a.to_parquet(p)
    return a


def lambdas(a, min_v=150):
    """Value per point above replacement that makes veterans as a group break even, by format and horizon."""
    lam = {}
    for fmt in L.FORMATS:
        for h in (1, 2, 3):
            v = a[(a.fmt == fmt) & ~a.rookie & (a.v0 > min_v) & a[f'v{h}'].notna()]
            P = v[[f'p{i}' for i in range(1, h + 1)]].sum(axis=1)
            lam[(fmt, h)] = float((v.v0.sum() - v[f'v{h}'].sum()) / P.sum())
    return lam


def slot_table():
    """Rows (fmt, cls, slot) for classes 2016-2025, slots 1-48, with v0..v3, p1..p3, tiers and the order's source."""
    w = pd.read_parquet(L.CACHE / 'windows.parquet')
    x = R.store(); s = L.season_table()
    panel = pd.read_parquet(L.CACHE / 'panel.parquet'); panel['key'] = R.key(panel['name'])
    kp = x.assign(k=x.key + '|' + x.pos).drop_duplicates('k').set_index('k').pid
    rows = []
    for fmt, page in PAGE.items():
        for c in range(2019, 2027):
            m = w[(w.cls == c) & w[f'{page}_post'].notna()].copy(); src, v0 = 'consensus', f'v_{page}_post'
            if fmt == 'sf' and c == 2020:                  # no Superflex page existed in May 2020: borrow the ORDER only, never a price
                v = L.f.dp_values(); v = v[v.commit_date == pd.Timestamp('2020-05-08')].drop_duplicates('fp_id').set_index('fp_id').ecr_2qb
                m = w[w.cls == c].copy(); m['_o'] = m.fp_id.map(v); m = m[m._o.notna()]; src, v0 = 'modelled order', None
            if m.empty:
                continue
            m = m.sort_values('_o' if v0 is None else f'{page}_post'); m['slot'] = np.arange(1, len(m) + 1); m = m[m.slot <= 60]
            t = pd.DataFrame(dict(fmt=fmt, cls=c, slot=m.slot, key=m.key, pos=m.pos, gsis_id=m.gsis_id, pick=m['pick'], v0=np.nan if v0 is None else m[v0], w0=np.nan if v0 is None else m[f'w_{page}_post'], src=src))
            for h in (1, 2, 3):
                ok = c + h - 1 <= LAST
                t[f'v{h}'] = m[f'v_{page}_y{h}'] if ok else np.nan
                t[f'p{h}'] = m[f'p{h}_{fmt}'] if ok else np.nan
                t[f't{h}'] = m[f't{h}_{fmt}'] if ok else np.nan
            rows.append(t)
        adp = pd.read_parquet(L.CACHE / 'rookie_adp_2016_2019.parquet')
        col = 'adp_sf' if fmt == 'sf' else 'adp_1qb'
        for c in ((2016, 2017, 2018, 2019) if fmt == 'sf' else (2016, 2017, 2018)):
            m = adp[(adp.cls == c) & adp[col].notna() & adp.pos.isin(L.POS)].sort_values(col).copy()
            if c <= 2018:                                  # the file's own rank is the slot. 100 is its placeholder for "not ranked";
                m = m[m[col] < 99].copy(); m['slot'] = m[col].round().astype(int)   # a missing rank is a player the 2019 file no longer held
            else:
                m['slot'] = np.arange(1, len(m) + 1)
            m = m[m.slot <= 60].copy(); m['key'] = R.key(m.player)
            pn = panel[panel.cls == c].drop_duplicates('key').set_index('key')
            m['g'] = m.key.map(pn.gsis_id).fillna(m.gsis_id)
            t = pd.DataFrame(dict(fmt=fmt, cls=c, slot=m.slot, key=m.key, pos=m.pos, gsis_id=m.g, pick=m.key.map(pn['pick']), v0=np.nan, src='adp'))
            for h in (1, 2, 3):
                q = s[s.season == c + h - 1].set_index('gsis_id')
                t[f'p{h}'] = t.gsis_id.map(q[f'par_{fmt}']).fillna(0)
                t[f't{h}'] = t.gsis_id.map(q[f'tier_{fmt}']).fillna(0)
                r = R.snap(x, page, 'after', pd.Timestamp(f'{c + h}-05-09'))
                good = r is not None and abs((r[0] - pd.Timestamp(f'{c + h}-05-09')).days) <= 21
                pid = (t.key + '|' + t.pos).map(kp)
                t[f'v{h}'] = pd.Series(L.value(pid.map(r[1].set_index('pid').ecr)), index=t.index).fillna(0) if good else np.nan
            rows.append(t)
    t = pd.concat(rows, ignore_index=True)
    for c_ in ('v0', 'w0', 'v1', 'v2', 'v3', 'p1', 'p2', 'p3', 't1', 't2', 't3'):
        t[c_] = pd.to_numeric(t[c_], errors='coerce')
    T = t[['t1', 't2', 't3']]
    t['best3'] = T.max(axis=1).where(T.notna().all(axis=1))
    t['par3'] = t[['p1', 'p2', 'p3']].sum(axis=1).where(T.notna().all(axis=1))
    t['starts3'] = (T >= 2).sum(axis=1).where(T.notna().all(axis=1))
    return t[t.slot <= 48].reset_index(drop=True)


def add_returns(t, lam):
    for h in (1, 2, 3):
        P = t[[f'p{i}' for i in range(1, h + 1)]].sum(axis=1, min_count=h)
        t[f'r{h}'] = t[f'v{h}'] + t.fmt.map({fm: lam[(fm, h)] for fm in L.FORMATS}) * P
    return t


# ---------------------------------------------------------------- smooth monotone mean curve
def fit_curve(slot, y, w=None, ridge=1e-3, iters=60):
    """E[y | slot] = exp(b0 + b1*log(slot) + b2*(slot-1)/12), fitted by Poisson quasi-likelihood (it targets the MEAN and
    copes with zeros and heavy tails). b1, b2 <= 0 is enforced, so the curve never rises with the slot number."""
    slot = np.asarray(slot, float); y = np.asarray(y, float)
    w = np.ones_like(y) if w is None else np.asarray(w, float)
    X0 = np.c_[np.ones_like(slot), np.log(slot), (slot - 1) / 12]

    def solve(cols):
        X = X0[:, cols]; b = np.zeros(X.shape[1]); b[0] = np.log(np.average(y, weights=w) + 1e-9)
        for _ in range(iters):
            mu = np.exp(np.clip(X @ b, -20, 20))
            H = X.T @ (X * (w * mu)[:, None]); H[np.diag_indices_from(H)] += ridge * mu.mean()
            step = np.linalg.solve(H, X.T @ (w * (y - mu)))
            b = b + np.clip(step, -1.5, 1.5)
            if np.abs(step).max() < 1e-9:
                break
        full = np.zeros(3); full[cols] = b
        mu = np.exp(np.clip(X @ b, -20, 20))
        return full, float((w * (y * np.log(mu + 1e-12) - mu)).sum())

    best = None
    for cols in ([0, 1, 2], [0, 1], [0, 2], [0]):
        b, ll = solve(cols)
        if b[1] <= 1e-9 and b[2] <= 1e-9 and (best is None or ll > best[1] + 1e-9):
            best = (b, ll)
    return best[0]


def curve(b, slot):
    slot = np.asarray(slot, float)
    return np.exp(b[0] + b[1] * np.log(slot) + b[2] * (slot - 1) / 12)


def dp_price(date, fmt, season=None, after=False):
    """DynastyProcess price of exact slots 1-48 (12-team labels): last file on/before a date, or first on/after it."""
    k = L.f.dp_picks(); k = k[k.slot.notna()]
    k = k[k.commit_date >= pd.Timestamp(date)] if after else k[k.commit_date <= pd.Timestamp(date)]
    if season:
        k = k[k.pick_season == season]
    if k.empty:
        return None, None
    d = k.commit_date.min() if after else k.commit_date.max(); k = k[k.commit_date == d]
    k = k[k.pick_season == k.pick_season.min()]
    ov = (k['round'] - 1) * 12 + k.slot
    v = pd.Series(k['value_2qb' if fmt == 'sf' else 'value_1qb'].values, index=ov.astype(int))
    return v.reindex(range(1, 49)), d
