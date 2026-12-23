"""Compact arrays of REAL drafts for the availability study (REAL; output outside the repository, no names of people).

  python -W ignore research/ffcc-2027/g-draft/py/real_prep.py

Best ball (Underdog Best Ball Mania, 12 teams, 18 rounds, half-PPR, ADP visible to the drafter):
  one row per draft and player: ADP on that day, position, overall pick (999 = nobody took him), NFL club unknown.
  A player who was available but never drafted matters: leaving him out would make "gone by your next pick" look too common.
  His ADP is the median over all drafts of the same day (three days either side), so only information of that day is used.
Managed Superflex (Scott Fish Bowl 2016 to 2021, 12 teams, 22 rounds, tight-end premium): no ADP was shown. The market rank of a
  player is his average pick in the OTHER divisions of that year (leave-one-out).
Rookie drafts (SafeLeagues 2019 to 2021): market rank likewise from the other leagues of the same year, same format, same month.
"""
import os, sys
from pathlib import Path
import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'shared' / 'py'))
import realleagues as R  # noqa: E402

OUT = Path(os.environ.get('FFCC_DRAFT_TMP', '/tmp/g-draft')) / 'real'
POS = {'QB': 0, 'RB': 1, 'WR': 2, 'TE': 3, 'FB': 1, 'PK': 4, 'K': 4, 'Def': 5, 'DEF': 5}


def best_ball(year, files, pool_max=235, seed=1):
    import glob
    fs = sorted(glob.glob(f'{R.BBM}/{year}/regular_season/**/part_*.csv', recursive=True))
    fs = [x for x in fs if any(x.endswith(k) for k in files)]
    d = pd.concat([pd.read_csv(x, usecols=['draft_id', 'draft_time', 'clock', 'player_name', 'position_name', 'projection_adp', 'pick_order', 'overall_pick_number',
                                           'team_pick_number', 'roster_points']) for x in fs], ignore_index=True)
    n = d.groupby('draft_id').overall_pick_number.agg(['size', 'nunique'])
    d = d[d.draft_id.isin(n[(n['size'] == 216) & (n['nunique'] == 216)].index)].copy()
    d['day'] = (pd.to_datetime(d.draft_time, utc=True, format='mixed') - pd.Timestamp(f'{year}-04-01', tz='UTC')).dt.days
    d['pos'] = d.position_name.map(POS)
    d['pid'] = d.player_name.astype('category').cat.codes
    names = d.player_name.astype('category').cat.categories.to_numpy(str)
    a = d[d.projection_adp > 0].groupby(['pid', 'day']).projection_adp.median().unstack('day')
    a = a.reindex(index=range(int(d.pid.max()) + 1), columns=range(int(d.day.min()), int(d.day.max()) + 1))      # some were drafted without ever having an ADP
    adp = a.T.interpolate(limit=3, limit_area='inside').ffill(limit=3).bfill(limit=3).T            # nobody drafted him that day: nearest days
    adp = adp.fillna(300.0)
    ppos = d.groupby('pid').pos.first().reindex(adp.index).to_numpy()
    A = adp.to_numpy(np.float32); col = {c: i for i, c in enumerate(adp.columns)}; pid0 = {p: i for i, p in enumerate(adp.index)}
    ids = np.array(sorted(d.draft_id.unique()))
    np.random.default_rng(seed).shuffle(ids)
    g = {k: v for k, v in d.groupby('draft_id')}
    rows, meta, pts = [], [], []
    for k, i in enumerate(ids):
        x = g[i]
        day = col[int(x.day.iloc[0])]
        pick = np.full(len(A), 999, np.int16)
        pick[[pid0[p] for p in x.pid]] = x.overall_pick_number.to_numpy()
        keep = np.where((A[:, day] <= pool_max) | (pick < 999))[0]
        o = keep[np.argsort(A[keep, day], kind='stable')]
        rows.append(np.c_[np.full(len(o), k), o, ppos[o], pick[o], A[o, day]])
        meta.append([k, int(x.day.iloc[0]), int(x.clock.iloc[0])])
        t = x.drop_duplicates('pick_order').set_index('pick_order').roster_points.reindex(range(1, 13)).to_numpy()
        pts.append(t)
    z = np.concatenate(rows)
    np.savez_compressed(OUT / f'bbm_{year}.npz', draft=z[:, 0].astype(np.int32), pid=z[:, 1].astype(np.int32), pos=z[:, 2].astype(np.int8), pick=z[:, 3].astype(np.int16),
                        adp=z[:, 4].astype(np.float32), meta=np.array(meta), points=np.array(pts, np.float32), names=names, day0=f'{year}-04-01', teams=12, rounds=18)
    print(year, 'drafts', len(ids), 'rows', len(z), 'pool per draft', round(len(z) / len(ids)))


def sfb():
    import glob
    b = f'{R.MFL}/scottfishbowl'
    d = pd.concat([pd.read_parquet(p).assign(year=int(p.split('year=')[1][:4]), kind='official' if 'official' in p else 'satellite') for p in sorted(glob.glob(f'{b}/draft/**/*.parquet', recursive=True))], ignore_index=True)
    m = pd.read_csv(f'{R.MFL}/sfb_main_draft.csv').assign(year=2021, kind='official')
    cols = ['year', 'kind', 'league_id', 'division', 'overall', 'round', 'franchise_id', 'player_id', 'pos']
    d = pd.concat([d[cols], m[cols]], ignore_index=True)
    for c in ('overall', 'round', 'franchise_id', 'player_id', 'division', 'league_id'):
        d[c] = pd.to_numeric(d[c], errors='coerce')
    d = d.dropna(subset=['overall', 'player_id'])
    d = d[d.kind == 'official']
    d['dv'] = d.year.astype(str) + '-' + d.league_id.astype(int).astype(str) + '-' + d.division.astype(int).astype(str)
    n = d.groupby('dv').overall.agg(['size', 'nunique'])
    d = d[d.dv.isin(n[(n['size'] >= 255) & (n['size'] == n['nunique'])].index)].copy()
    d['pos'] = d.pos.map(POS)
    d = d[d.pos.notna()]
    out = []
    for y, x in d.groupby('year'):
        k = x.dv.nunique()
        s = x.pivot_table(index='player_id', columns='dv', values='overall', aggfunc='first')
        miss = 275.0                                                              # not drafted there: just past the last pick
        S = s.fillna(miss).to_numpy()
        ppos = x.groupby('player_id').pos.first().reindex(s.index).to_numpy()
        tot, sq = S.sum(1), None
        for j, dv in enumerate(s.columns):
            adp = (tot - S[:, j]) / (k - 1)
            pick = np.where(s.iloc[:, j].notna(), S[:, j], 999)
            keep = np.where((adp < 262) | (pick < 999))[0]
            o = keep[np.argsort(adp[keep], kind='stable')]
            out.append(pd.DataFrame({'year': y, 'dv': dv, 'pid': s.index.to_numpy()[o].astype(int), 'pos': ppos[o].astype(int), 'pick': pick[o].astype(int), 'adp': adp[o].astype(np.float32)}))
        print('sfb', y, 'divisions', k)
    z = pd.concat(out, ignore_index=True)
    own = d[['dv', 'overall', 'franchise_id']].rename(columns={'overall': 'pick'})
    z = z.merge(own, on=['dv', 'pick'], how='left')
    z.to_parquet(OUT / 'sfb.parquet')


def rookies():
    d = R.drafts()
    d = d[~d.startup & (d['size'] == 12) & d.fp_id.notna() & d.pos.isin(['QB', 'RB', 'WR', 'TE'])].copy()
    d['rookie'] = pd.to_numeric(d.draft_year, errors='coerce') == d.year
    d = d[d.rookie]
    d['key'] = d.league_id.astype(str) + '-' + d.year.astype(str)
    n = d.groupby('key').overall.agg(['size', 'max'])
    d = d[d.key.isin(n[(n['size'] >= 30)].index)]
    d['pos'] = d.pos.map(POS)
    d.to_parquet(OUT / 'rookie_drafts.parquet')
    print('rookie drafts', d.key.nunique(), d.groupby(['year', 'sf']).key.nunique().to_dict())


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    best_ball(2021, ['regular_season/part_00.csv', 'regular_season/part_01.csv'])
    best_ball(2022, ['fast/part_00.csv', 'mixed/part_00.csv'])
    sfb()
    rookies()
