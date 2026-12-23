"""Draft-class panel: every drafted QB/RB/WR/TE since 1999 with age, combine numbers and fantasy outcomes.
Output (outside the repository): $FFCC_PICKS_CACHE/panel.parquet
Run: python3 -W ignore research/ffcc-2027/c-picks/01_build_panel.py
"""
import numpy as np
import pandas as pd
import lib as L
from lib import f

D = f.DATA


def build():
    d = pd.read_parquet(f'{D}/nflverse/draft_picks.parquet')
    d['pos'] = d.position.replace({'FB': 'RB', 'HB': 'RB'})
    d['was_fb'] = d.position.eq('FB')
    d = d[(d.season >= 1999) & d.pos.isin(L.POS)].copy()
    d = d.rename(columns={'season': 'cls', 'pfr_player_name': 'name', 'pfr_player_id': 'pfr_id'})
    d = d[['cls', 'round', 'pick', 'gsis_id', 'pfr_id', 'cfb_player_id', 'name', 'pos', 'was_fb', 'college', 'age', 'team']]

    # exact age on draft night where a birth date exists, otherwise the whole-year age + 0.5
    pl = pd.read_parquet(f'{D}/nflverse/players.parquet')[['gsis_id', 'birth_date']].dropna().drop_duplicates('gsis_id')
    d = d.merge(pl, on='gsis_id', how='left')
    dd = d.cls.map({y: L.draft_day(y) for y in d.cls.unique()})
    d['age_exact'] = (dd - pd.to_datetime(d.birth_date, errors='coerce')).dt.days / 365.25
    d['age_draft'] = d.age_exact.fillna(d.age + 0.5)

    # combine: join on the pfr id, then on (class, normalised name) for the rest
    c = pd.read_parquet(f'{D}/nflverse/combine.parquet').rename(columns={'season': 'cls'})
    norm = lambda s: (s.fillna('').str.lower().str.replace(r"[.'’\-]", '', regex=True)
                      .str.replace(r'\s+(jr|sr|ii|iii|iv|v)$', '', regex=True).str.replace(r'\s+', ' ', regex=True).str.strip())
    c['key'] = norm(c.player_name)
    feet = c.ht.str.extract(r'^(\d+)-(\d+)$').astype(float)
    c['ht_in'] = feet[0] * 12 + feet[1]
    keep = ['ht_in', 'wt', 'forty', 'bench', 'vertical', 'broad_jump', 'cone', 'shuttle']
    d['key'] = norm(d['name'])
    a = d.merge(c.dropna(subset=['pfr_id']).drop_duplicates('pfr_id')[['pfr_id'] + keep], on='pfr_id', how='left')
    a['invited'] = a.pfr_id.isin(set(c.pfr_id.dropna()))
    b = c.drop_duplicates(['cls', 'key'])[['cls', 'key'] + keep]
    miss = a[~a.invited][['cls', 'key']].merge(b, on=['cls', 'key'], how='left')
    found = miss[keep].notna().any(axis=1).values
    idx = a.index[~a.invited]
    for k in keep:
        a.loc[idx, k] = miss[k].values
    a.loc[idx[found], 'invited'] = True
    a['speed_score'] = a.wt * 200 / a.forty ** 4          # Barnwell's speed score
    a['agility'] = a.cone + a.shuttle                      # agility score: lower is better
    # burst: vertical + broad jump, each standardised over all combine skill players, then averaged
    ref = c[c.pos.isin(['QB', 'RB', 'WR', 'TE', 'FB'])]
    a['burst'] = ((a.vertical - ref.vertical.mean()) / ref.vertical.std() + (a.broad_jump - ref.broad_jump.mean()) / ref.broad_jump.std()) / 2

    # outcomes by season since the draft
    s = L.season_table()
    s = s.assign(is_zero=False)
    for fmt in L.FORMATS:
        for k in range(1, 6):
            x = s.assign(cls=s.season - k + 1)[['cls', 'gsis_id', f'tier_{fmt}', f'par_{fmt}']]
            a = a.merge(x.rename(columns={f'tier_{fmt}': f't{k}_{fmt}', f'par_{fmt}': f'p{k}_{fmt}'}), on=['cls', 'gsis_id'], how='left')
            done = a.cls + k - 1 <= L.LAST_COMPLETE_SEASON
            for c_ in (f't{k}_{fmt}', f'p{k}_{fmt}'):
                a[c_] = a[c_].fillna(0).where(done)        # no stat line in a finished season is a true zero
        T = a[[f't{k}_{fmt}' for k in (1, 2, 3)]]
        a[f'best3_{fmt}'] = T.max(axis=1).where(T.notna().all(axis=1))
        a[f'starts3_{fmt}'] = (T >= 2).sum(axis=1).where(T.notna().all(axis=1))
        a[f'par3_{fmt}'] = a[[f'p{k}_{fmt}' for k in (1, 2, 3)]].sum(axis=1).where(T.notna().all(axis=1))
        T5 = a[[f't{k}_{fmt}' for k in range(1, 6)]]
        a[f'best5_{fmt}'] = T5.max(axis=1).where(T5.notna().all(axis=1))
    a = a.drop(columns=['key', 'birth_date'])
    a.to_parquet(L.CACHE / 'panel.parquet')
    return a


if __name__ == '__main__':
    a = build()
    print(a.shape, 'classes', a.cls.min(), a.cls.max())
    m = a[a.cls <= 2023]
    print('complete 3-year windows:', len(m))
    print(m.groupby('pos')[['age_draft', 'invited', 'forty', 'vertical', 'broad_jump', 'cone', 'shuttle', 'bench', 'speed_score', 'burst', 'agility']]
          .agg(lambda x: round(x.notna().mean() if x.name != 'invited' else x.mean(), 2)).to_string())
    for fmt in L.FORMATS:
        print(fmt); print(pd.crosstab([m.pos, m['round']], m[f'best3_{fmt}'], normalize='index').round(2).assign(n=m.groupby(['pos', 'round']).size()).to_string())
