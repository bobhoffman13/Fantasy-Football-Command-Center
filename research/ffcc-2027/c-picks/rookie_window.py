"""Rookie value window: how a draft class is priced before the NFL Draft, after it, and later.

REUSABLE FRAMEWORK. Runs for any class once the consensus archive covers it; no code change needed.

  python3 -W ignore research/ffcc-2027/c-picks/rookie_window.py --class 2027 --draft-date 2027-04-29

Inputs    dated FantasyPros consensus in $FFCC_DATA/dp/db_fpecr.parquet (page 'dynasty-rk' = 1QB rookie rank,
          'dynasty-overall' = 1QB overall rank, 'dynasty-op' = Superflex overall rank), the 2018-2020 archive written
          by 02_fetch_archive.py, and (once known) NFL draft capital.
Snapshots the draft's first night is day 0.
          early = first snapshot on/after 20 Feb       pre  = last snapshot at least 1 day before day 0
          post  = first snapshot on/after day +12      june = first on/after day +45
          camp  = last snapshot on/before 31 Aug       y1/y2/y3 = first on/after day +379/+744/+1109 (two weeks after the
                                                                  next, second, third NFL Draft)
          A snapshot is used only if it lies within TOL days of its target; otherwise the column is empty.
Formulas  value = 10376 * exp(-0.02343 * overall rank); unranked = 0 (nobody would pay for him).
          Each value comes twice. v_* uses the average rank as published. w_* is corrected for experts who have not ranked the class
          yet (see settled_rank): before the NFL Draft, and a little in May, a few of them push every rookie's average down.
          ret = value_post / value_pre - 1;  slot value = value of the k-th ranked class member on that date.
Outputs   $FFCC_PICKS_CACHE/windows.parquet (player level, never committed) and class-level aggregates printed as JSON.
"""
import argparse, json
import numpy as np
import pandas as pd
import lib as L
from lib import f

TOL = 45
SNAPS = ('early', 'pre', 'post', 'june', 'camp', 'y1', 'y2', 'y3')


def targets(cls, d0):
    d0 = pd.Timestamp(d0)
    day = lambda n: d0 + pd.Timedelta(days=n)
    return {'early': ('after', pd.Timestamp(f'{cls}-02-20')), 'pre': ('before', day(-1)), 'post': ('after', day(12)),
            'june': ('after', day(45)), 'camp': ('before', pd.Timestamp(f'{cls}-08-31')),
            'y1': ('after', day(379)), 'y2': ('after', day(744)), 'y3': ('after', day(1109))}


_store = {}


def store():
    """All rookie, 1QB overall and Superflex overall snapshots in one frame: page in {rk, one, sf}."""
    if _store:
        return _store['x']
    e = L.ecr(['dynasty-rk', 'dynasty-op', 'dynasty-overall', 'dynasty-offense'])
    page = np.select([e.page_type.eq('dynasty-rk') | (e.page_type.eq('dynasty-offense') & e.ecr_type.eq('rookies')),
                      e.page_type.eq('dynasty-op'),
                      e.page_type.eq('dynasty-overall') | (e.page_type.eq('dynasty-offense') & e.ecr_type.eq('do'))], ['rk', 'sf', 'one'], '')
    e = e.assign(page=page)[page != ''].rename(columns={'scrape_date': 'date'})
    e = e[e.pos.isin(L.POS)][['page', 'date', 'fp_id', 'player', 'pos', 'team', 'ecr', 'sd', 'worst']]
    # Superflex comes ONLY from the raw Superflex page (from 2020-10-16). dp_values() must not be used to fill earlier dates:
    # until May 2021 its 2QB rank was modelled from the 1QB page and put quarterbacks 10 to 19 ranks too high.
    parts = [e]
    p = L.CACHE / 'fp_archive_2018_2020.parquet'
    if p.exists():
        a = pd.read_parquet(p); a = a[a.date < e[e.page == 'one'].date.min()]
        a['page'] = a.page.map({'rookies': 'rk', 'dynasty-overall': 'one'}); a['fp_id'] = None
        parts.append(a[a.pos.isin(L.POS)][['page', 'date', 'fp_id', 'player', 'pos', 'team', 'ecr', 'sd', 'worst']])
    x = pd.concat(parts, ignore_index=True)
    x['key'] = key(x.player)
    x['pid'] = link(x)
    _store['x'] = x
    return x


def link(x):
    """One identity per player. FantasyPros changes names (Gabriel -> Gabe Davis) and sometimes ids around the draft
    (Terrace Marshall), so ids and name+position are joined with union-find. Without this, a renamed player looks
    'unranked' later and is scored as worthless."""
    a = x.fp_id.where(x.fp_id.notna()).astype(object); nm = x.key + '|' + x.pos
    # Two players can share a name (Frank Gore senior and junior). Ids drafted three or more years apart stay separate;
    # a row without an id belongs to the latest namesake already drafted on that date.
    ids = f.ids().dropna(subset=['fp_id']).drop_duplicates('fp_id').set_index('fp_id')
    yr = a.map(pd.to_numeric(ids.draft_year, errors='coerce'))
    known = pd.DataFrame({'nm': nm, 'yr': yr}).dropna().drop_duplicates()
    span = known.groupby('nm').yr.agg(['min', 'max'])
    for n in span.index[span['max'] - span['min'] >= 3]:
        m = nm.eq(n); years = sorted(known.yr[known.nm.eq(n)])
        guess = x.date[m].dt.year.map(lambda d: max([v for v in years if v <= d], default=years[0]))
        nm = nm.mask(m, n + '|' + yr[m].fillna(guess).astype(int).astype(str))
    b = 'n:' + nm
    parent = {}

    def find(u):
        while parent.setdefault(u, u) != u:
            parent[u] = parent[parent[u]]; u = parent[u]
        return u
    for u, v in set(zip(a[a.notna()], b[a.notna()])):
        ru, rv = find(u), find(v)
        if ru != rv:
            parent[max(ru, rv)] = min(ru, rv)              # numeric ids sort before 'n:', so an id becomes the root
    m = {v: find(v) for v in set(b)}
    return b.map(m)


def key(s):
    return (s.fillna('').str.normalize('NFKD').str.encode('ascii', 'ignore').str.decode('ascii').str.lower()
            .str.replace(r"[.'\-]", '', regex=True).str.replace(r'\s+(jr|sr|ii|iii|iv|v)$', '', regex=True)
            .str.replace(r'\s+', ' ', regex=True).str.strip())


def snap(x, page, kind, when):
    d = x.loc[x.page == page, 'date']
    d = d[d <= when] if kind == 'before' else d[d >= when]
    if d.empty:
        return None
    t = d.max() if kind == 'before' else d.min()
    if abs((t - when).days) > TOL:
        return None
    s = x[(x.page == page) & (x.date == t)].sort_values('ecr').drop_duplicates('pid')
    return t, s


def settled_rank(s, rookies):
    """Average rank with the late experts taken out, for rookies only.
    If a share of the experts still has a player at the bottom of the list (rank `worst`) and the rest agree on mu, then
    mu = ecr - sd^2 / (worst - ecr). Real disagreement widens sd as well, so mu is translated back to the published scale with a
    monotone fit on the veterans of the same page and day; a rookie never gets worse than his published rank. Tested on the weeks
    before the draft in which page coverage changed but nothing happened to the class (results/window.json, 'coverage_test')."""
    from sklearn.isotonic import IsotonicRegression
    mu = (s.ecr - s.sd.fillna(0) ** 2 / (s.worst - s.ecr).clip(lower=1)).clip(lower=1); r = s.pid.isin(set(rookies)); v = ~r & (s.ecr < 330) & mu.notna()
    if v.sum() < 50:
        return s.ecr
    g = IsotonicRegression(out_of_bounds='clip').fit(mu[v], s.ecr[v])
    return s.ecr.where(~r | mu.isna(), np.minimum(s.ecr, g.predict(mu.fillna(999))))


def members(x, cls, T):
    """Class = everyone on the rookie page at the pre or post snapshot (the page flips to the new class in February)."""
    got = {}
    ids = f.ids(); yr = pd.to_numeric(ids.set_index('fp_id').draft_year, errors='coerce'); yr = yr[~yr.index.duplicated()]
    for s in ('pre', 'post', 'june'):
        r = snap(x, 'rk', *T[s])
        if r is None:
            continue
        q = r[1]
        y = q.fp_id.map(yr)
        q = q[y.isna() | (y == cls)]                          # veterans who linger on the page are removed
        for pid, k, fp, pl, po in zip(q.pid, q.key, q.fp_id, q.player, q.pos):
            r_ = got.setdefault(pid, dict(pid=pid, key=k, fp_id=fp, player=pl, pos=po))
            r_['key'], r_['fp_id'] = k, fp or r_['fp_id']      # the latest spelling and id are the ones the NFL files use
    return pd.DataFrame(got.values())


def window(cls, d0, x=None):
    x = store() if x is None else x
    T = targets(cls, d0)
    m = members(x, cls, T)
    if m.empty:
        raise SystemExit(f'No rookie page found for class {cls} near {d0}; is the consensus archive up to date?')
    m.insert(0, 'cls', cls)
    dates = {}
    for s in SNAPS:
        for page in ('rk', 'one', 'sf'):
            r = snap(x, page, *T[s])
            if r is None or (page == 'rk' and s in ('y1', 'y2', 'y3')):
                m[f'{page}_{s}'] = np.nan
                continue
            t, q = r
            dates[f'{page}_{s}'] = str(t.date())
            m[f'{page}_{s}'] = m.pid.map(q.set_index('pid').ecr)
            if page != 'rk':
                m[f'v_{page}_{s}'] = L.value(m[f'{page}_{s}']); m[f'v_{page}_{s}'] = m[f'v_{page}_{s}'].fillna(0.0)
                fixed = q.assign(a=settled_rank(q, m.pid) if s in ('early', 'pre', 'post', 'june', 'camp') else q.ecr)
                m[f'w_{page}_{s}'] = pd.Series(L.value(m.pid.map(fixed.set_index('pid').a)), index=m.index).fillna(0.0)
    m.attrs['dates'] = dates
    return m, dates


def attach(m):
    """NFL draft capital and outcomes, joined by player id and then by name. Players never drafted get pick = NaN."""
    p = pd.read_parquet(L.CACHE / 'panel.parquet'); p['key'] = key(p['name'])
    p = p.drop_duplicates(['cls', 'key'])
    gs = f.fp_to_gsis()
    m['gsis_id'] = m.fp_id.map(gs).fillna(m.pid.map(gs))
    cols = ['round', 'pick', 'age_draft', 'was_fb'] + [c for c in p.columns if c[:2] in ('t1', 't2', 't3', 'p1', 'p2', 'p3') or c.startswith(('best3', 'par3', 'starts3'))]
    a = m.merge(p[['cls', 'gsis_id'] + cols].dropna(subset=['gsis_id']), on=['cls', 'gsis_id'], how='left')
    b = m[['cls', 'key']].merge(p[['cls', 'key', 'gsis_id'] + cols], on=['cls', 'key'], how='left')
    byid = a['pick'].notna()                                  # matched on player id; everyone else falls back to the name
    for c in cols:
        a[c] = a[c].where(byid, b[c])
    a['gsis_id'] = a.gsis_id.fillna(b.gsis_id)
    # undrafted players: outcomes straight from the season table
    s = L.season_table()
    un = a['pick'].isna()
    for fmt in L.FORMATS:
        for k in (1, 2, 3):
            q = s[s.season == a.cls.iloc[0] + k - 1].set_index('gsis_id') if a.cls.nunique() == 1 else None
            if q is None:
                continue
            if a.cls.iloc[0] + k - 1 <= L.LAST_COMPLETE_SEASON:
                a.loc[un, f't{k}_{fmt}'] = a[un].gsis_id.map(q[f'tier_{fmt}']).fillna(0)
                a.loc[un, f'p{k}_{fmt}'] = a[un].gsis_id.map(q[f'par_{fmt}']).fillna(0)
        t = a[[f't{k}_{fmt}' for k in (1, 2, 3)]]; ok = t.notna().all(axis=1)
        a.loc[un, f'best3_{fmt}'] = t.max(axis=1).where(ok)[un]
        a.loc[un, f'starts3_{fmt}'] = (t >= 2).sum(axis=1).where(ok)[un]
        a.loc[un, f'par3_{fmt}'] = a[[f'p{k}_{fmt}' for k in (1, 2, 3)]].sum(axis=1).where(ok)[un]
    return a


def summary(m, dates, min_value=200):
    """Class-level aggregates only (safe to commit)."""
    out = {'class': int(m.cls.iloc[0]), 'dates': dates, 'players': len(m)}
    for page in ('one', 'sf'):
        a, b = m[f'v_{page}_pre'] if f'v_{page}_pre' in m else None, m[f'v_{page}_post'] if f'v_{page}_post' in m else None
        if a is None or b is None:
            continue
        k = np.maximum(a, b) >= min_value
        out[page] = {'n': int(k.sum()), 'class_value_pre': float(a.sum()), 'class_value_post': float(b.sum()),
                     'change': float(b.sum() / a.sum() - 1), 'median_change': float((b[k] / a[k].clip(lower=1) - 1).median()),
                     'share_up': float((b[k] > a[k]).mean()),
                     'slot_value_pre': [float(v) for v in np.sort(a)[::-1][[0, 1, 2, 5, 11, 23]]],
                     'slot_value_post': [float(v) for v in np.sort(b)[::-1][[0, 1, 2, 5, 11, 23]]]}
    return out


def build_all(classes=range(2019, 2027)):
    x = store(); out, dates = [], {}
    for c in classes:
        m, d = window(c, L.DRAFT_START[c], x)
        out.append(attach(m)); dates[c] = d
    a = pd.concat(out, ignore_index=True)
    a = a.drop_duplicates('pid', keep='last').reset_index(drop=True)   # listed early, went back to school, listed again: only the last class counts
    a.to_parquet(L.CACHE / 'windows.parquet')
    (L.CACHE / 'window_dates.json').write_text(json.dumps(dates, indent=1))
    return a, dates


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--class', dest='cls', type=int, help='draft class, for example 2027; omit to rebuild 2019-2026')
    ap.add_argument('--draft-date', help='first night of the NFL Draft, YYYY-MM-DD (needed for classes not in lib.DRAFT_START)')
    a = ap.parse_args()
    if a.cls:
        d0 = a.draft_date or L.DRAFT_START.get(a.cls)
        if not d0:
            ap.error('--draft-date is required for this class')
        m, dates = window(a.cls, d0)
        print(json.dumps(L.clean(summary(m, dates)), indent=1))
    else:
        w, dates = build_all()
        print(w.groupby('cls').agg(n=('key', 'size'), drafted=('pick', 'count'), gsis=('gsis_id', 'count')).to_string())
        print(json.dumps(dates, indent=0)[:3000])
