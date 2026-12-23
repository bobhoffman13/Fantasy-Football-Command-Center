"""College production features for drafted players, classes 2005-2023 (needs 05_fetch_college.py).
All inputs are known before the NFL Draft. Shares are of the player's own team.

  dom    dominator rating: mean of the share of team receiving yards and receiving TDs   (WR, TE)
  yptpa  receiving yards per team pass attempt                                           (WR, TE)
  rshare share of team rushing yards; recsh share of team receiving yards                (RB)
  aya    adjusted yards per attempt (yards + 20*TD - 45*INT) / attempts; rypg rushing yards per game   (QB)
  breakout_age  age on 1 September of the first season with dom >= 0.20                  (WR, TE; needs a birth date)

Matching matters: stars go by nicknames (Cam/Cameron Newton), so "not found" would quietly mark future stars. Names are
matched first, then school + last name + first initial. What remains unmatched is almost all small-school players.
"""
import numpy as np
import pandas as pd
import lib as L
import rookie_window as R

ALIAS = {'cadillac williams': 'carnell williams', 'maurice jonesdrew': 'maurice drew', 'mike simswalker': 'mike walker', 'beanie wells': 'chris wells',
         'cam newton': 'cameron newton', 'will fuller': 'william fuller', 'mitchell trubisky': 'mitch trubisky', 'tank dell': 'nathaniel dell', 'tutu atwell': 'chatarius atwell'}


def build():
    c = pd.read_parquet(L.CACHE / 'college.parquet'); c['key'] = R.key(c.player); c['last'] = c.key.str.split(' ').str[-1]
    a = pd.read_parquet(L.CACHE / 'panel.parquet'); a = a[a.cls.between(2005, 2023) & ~a.was_fb].copy()
    a['key'] = R.key(a['name']); a['last'] = a.key.str.split(' ').str[-1]
    # which team name does each college use? learned from exact name matches
    j = a[['cls', 'key', 'college']].merge(c[['season', 'key', 'team']], on='key'); j = j[(j.cls - j.season).between(1, 2)]
    j['old'] = j.season <= 2013                                # the frozen 2004-2013 files code teams by ESPN number, later files by name
    m = j.groupby(['college', 'old', 'team']).size().reset_index(name='n').sort_values('n').drop_duplicates(['college', 'old'], keep='last').set_index(['college', 'old']).team
    by_key = {k: g for k, g in c.groupby('key')}; by_last = {k: g for k, g in c.groupby(['team', 'last'])}
    main = {'QB': 'cmp_n', 'RB': 'rush_yds', 'WR': 'rec_yds', 'TE': 'rec_yds'}
    rows, how = [], []
    for r in a.itertuples():
        team = m.get((r.college, r.cls <= 2014)); g = None; tag = 'none'
        for k in (r.key, ALIAS.get(r.key)):
            q = by_key.get(k)
            if q is None:
                continue
            q = q[(q.season < r.cls) & (q.season >= r.cls - 5)]
            last = q[q.season >= r.cls - 2]
            if last.empty:
                continue
            tm = team if (last.team == team).any() else last.sort_values(main[r.pos]).team.iloc[-1]
            # keep the player's own path (transfers allowed): the final team, plus earlier seasons under the same name
            g = pd.concat([q[q.team == tm], q[(q.team != tm) & (q.season < q[q.team == tm].season.min())]]); tag = 'name'
            break
        if g is None and isinstance(team, str):
            q = by_last.get((team, r.last))
            if q is not None:
                q = q[q.season.between(r.cls - 2, r.cls - 1) & (q[main[r.pos]] > 0)]
                if len(q):
                    best = q.sort_values(main[r.pos]).key.iloc[-1]
                    if best[0] == r.key[0]:
                        z = by_key[best]; g = z[(z.team == team) & z.season.between(r.cls - 5, r.cls - 1)]; tag = 'school+last'
        how.append(tag)
        f = dict(cls=r.cls, pick=r.pick, col_found=g is not None)
        if g is not None and len(g):
            g = g.sort_values('season').drop_duplicates('season', keep='last'); z = g.iloc[-1]
            dv = lambda x, y: float(x) / float(y) if y and y > 0 else np.nan
            # some 2004-2013 team files lack receiver names for many catches; shares from those seasons are left missing
            # small-school teams appear only in games against big schools: need at least 6 games for a share to mean anything
            g = g[g.team_g >= 6]
            if g.empty:
                rows.append(f); continue
            z = g.iloc[-1]; ok = [q.rec_cover >= 0.8 for q in g.itertuples()]
            dom = [np.nanmean([dv(q.rec_yds, q.t_rec_yds), dv(q.rec_td, q.t_rec_td)]) if k else np.nan for q, k in zip(g.itertuples(), ok)]
            yp = [dv(q.rec_yds, q.t_att) if k else np.nan for q, k in zip(g.itertuples(), ok)]; rs = [dv(q.rush_yds, q.t_rush_yds) for q in g.itertuples()]
            cs = [dv(q.rec_yds, q.t_rec_yds) if k else np.nan for q, k in zip(g.itertuples(), ok)]
            att = z.cmp_n + z.inc_n + z.int_n
            f.update(dom_last=dom[-1], dom_best=np.nanmax(dom), yptpa_last=yp[-1], yptpa_best=np.nanmax(yp), rshare_last=rs[-1], rshare_best=np.nanmax(rs), recsh_best=np.nanmax(cs),
                     aya_last=dv(z.cmp_yds + 20 * z.cmp_td - 45 * z.int_n, att) if att >= 50 else np.nan, rypg_last=dv(z.rush_yds, z.gp), seasons=len(g))
            yrs = [s for s, d in zip(g.season, dom) if d >= 0.20]
            if yrs and r.age_exact == r.age_exact:
                f['breakout_age'] = r.age_exact - (L.draft_day(r.cls) - pd.Timestamp(f'{int(yrs[0])}-09-01')).days / 365.25
            f['no_breakout'] = float(not yrs) if any(ok) else np.nan
        rows.append(f)
    o = pd.DataFrame(rows); o['how'] = how
    o.to_parquet(L.CACHE / 'college_features.parquet')
    return a, o


if __name__ == '__main__':
    a, o = build()
    o['pos'] = a.pos.values; o['round'] = a['round'].values; o['hit'] = (a.best3_sf >= 2).values
    print(o.how.value_counts().to_dict()); print('found by round', o.groupby('round').col_found.mean().round(3).to_dict())
    print('hit rate by found, rounds 1-3', o[o['round'] <= 3].groupby('col_found').hit.agg(['mean', 'size']).to_string())
    print(a[(~o.col_found.values) & (a['round'] <= 3).values][['cls', 'pick', 'name', 'college']].to_string())
    print(o.groupby('pos')[['dom_best', 'yptpa_best', 'rshare_best', 'recsh_best', 'aya_last', 'rypg_last', 'breakout_age']].median().round(3).to_string())
