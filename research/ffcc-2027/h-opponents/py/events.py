"""One row per visible event of a manager: pick-ups, winning bids, trades, rookie picks, line-ups with a player who did not play. Output: $FFCC_H_TMP."""
from common import *


def base():
    L = r.leagues(); L = L[L.dynasty.fillna(False).astype(bool) & ~L.best_ball.fillna(False).astype(bool) & L['size'].eq(12)]
    return L[['league_id', 'year', 'sf', 'tep', 'roster_size']]


def people(L):
    """Did the name on a franchise change between two league years? Names are used in memory only; what is kept is a flag.
    change = old name still plays elsewhere and the new name already played elsewhere (two different people).
    rename = the old name is gone everywhere and the new one sits in another of its old seats. The rest is unclear."""
    t = r._load('transactions').dropna(subset=['franchise_name'])
    n = t.drop_duplicates(['league_id', 'year', 'franchise_id'])[['league_id', 'year', 'franchise_id', 'franchise_name']]
    n['nm'] = n.franchise_name.str.strip().str.lower(); n['fr'] = n.franchise_id.astype(int); out = []
    for a, b in ((2019, 2020), (2020, 2021)):
        A, B = n[n.year.eq(a)], n[n.year.eq(b)]
        x = A.merge(B, on=['league_id', 'fr'], suffixes=('_a', '_b'))[['league_id', 'fr', 'nm_a', 'nm_b']]
        inA, inB = A.nm.value_counts(), B.nm.value_counts(); moved = x[x.nm_a.ne(x.nm_b)].groupby(['nm_a', 'nm_b']).size()
        x['same'] = x.nm_a.eq(x.nm_b)
        k = pd.MultiIndex.from_frame(x[['nm_a', 'nm_b']]); pair = moved.reindex(k).fillna(0).to_numpy()
        old_lives, new_lived = x.nm_a.map(inB).fillna(0).gt(0), x.nm_b.map(inA).fillna(0).gt(0)
        x['change'] = ~x.same & old_lives & new_lived & (pair < 2)
        x['rename'] = ~x.same & ((~old_lives & (pair >= 2)))
        x['to'] = b; out.append(x[['league_id', 'fr', 'to', 'same', 'change', 'rename']])
    # one person, several leagues: an in-memory code per name for managers seen in three or more leagues (never written outside TMP)
    c = n.groupby(['nm', 'year']).league_id.transform('nunique'); n['person'] = np.where(c >= 3, n.nm.astype('category').cat.codes, -1)
    return pd.concat(out).merge(L[['league_id', 'year']].rename(columns={'year': 'to'}), on=['league_id', 'to']), n[['league_id', 'year', 'fr', 'person']]


def main():
    L = base(); key = ['league_id', 'year']
    P, who = people(L); P.to_parquet(TMP / 'people.parquet'); who.to_parquet(TMP / 'who.parquet')
    t = r._load('transactions'); t = r._with_ids(t.rename(columns={'timestamp': 'ts', 'bbid_spent': 'amount'})).merge(L, on=key)
    t['ts'] = t.ts.dt.tz_localize(None); t['fr'] = t.franchise_id.astype(int); t['per'] = (t.ts - T0).dt.days // 28
    # pick-ups in season (weeks 1 to 13), waiver wins and free agents alike
    a = t[t.type_desc.eq('added') & t.type.isin(['BBID_WAIVER', 'FREE_AGENT']) & t.year.isin([2019, 2020])].copy()
    a['week'] = ((a.ts - a.year.map(WEEK1) + pd.Timedelta(days=2)).dt.days // 7 + 1)
    a = a[a.week.between(1, 13)][['league_id', 'year', 'fr', 'ts', 'week', 'type', 'amount', 'pos', 'fp_id', 'gsis_id', 'player_id', 'sf']]
    big = a.groupby(key).amount.max(); a['budget'] = np.where(pd.MultiIndex.from_frame(a[key]).map(big.gt(300)).to_numpy(dtype=bool), 1000., 100.)
    a.to_parquet(TMP / 'pickups.parquet')
    # trades: one row per side
    x = r.trades().merge(L[key], on=key); x['ts'] = x.ts.dt.tz_localize(None); x['age'] = (x.ts - pd.to_datetime(x.birthdate, errors='coerce')).dt.days / 365.25
    x['rookie'] = pd.to_numeric(x.draft_year, errors='coerce') >= x.year; x = x[x.kind.isin(['player', 'pick', 'future'])]
    x['isp'] = x.kind.eq('player').astype(int); x['pk'] = 1 - x.isp
    for p in POS: x[p] = x.pos.eq(p).astype(int)
    agg = dict(pl=('isp', 'sum'), pk=('pk', 'sum'), age=('age', 'mean'), **{p: (p, 'sum') for p in POS})
    G, R = (x.groupby(['trade_id', k]).agg(**agg).reset_index().rename(columns={k: 'fr'}) for k in ('giver', 'receiver'))
    s = R.merge(G, on=['trade_id', 'fr'], how='outer', suffixes=('_in', '_out'))
    m = x.drop_duplicates('trade_id')[['trade_id', 'league_id', 'year', 'ts', 'sf', 'giver', 'receiver']]; s = s.merge(m, on='trade_id')
    s['partner'] = np.where(s.fr.eq(s.giver), s.receiver, s.giver); s['fr'], s['partner'] = s.fr.astype(int), s.partner.astype(int)
    s['per'] = (s.ts - T0).dt.days // 28; s = s.drop(columns=['giver', 'receiver']).sort_values('ts'); num = [c for c in s if c.endswith(('_in', '_out')) and not c.startswith('age')]
    s[num] = s[num].fillna(0); s.to_parquet(TMP / 'trades.parquet')
    # rookie drafts: how much earlier than in the other leagues of the same format was the player taken
    d = r.drafts(); d = d[~d.startup.astype(bool)].merge(L[key], on=key); d['rk'] = pd.to_numeric(d.draft_year, errors='coerce').eq(d.year); d['fr'] = d.franchise_id.astype(int)
    d = d[d.rk & d.overall.le(60)]; d['lo'] = np.log(d.overall); g = d.groupby(['year', 'sf', 'player_id']).lo; d['n'] = g.transform('size')
    d = d[d.n >= 20]; d['adp'] = (g.transform('sum').loc[d.index] - d.lo) / (d.n - 1); d['reach'] = d.adp - d.lo
    d[['league_id', 'year', 'fr', 'overall', 'reach', 'pos', 'ts', 'sf']].sort_values('overall').to_parquet(TMP / 'rookies.parquet')
    # line-ups: a skill player in the line-up without any NFL snap or stat that week
    for y in (2019, 2020):
        q = r.starters(y); q = q[q.started & q.week.le(13) & q.pos.isin(POS)].merge(L[L.year.eq(y)][['league_id']], on='league_id')
        w = f.player_weeks(y, y); played = set(zip(w.gsis_id, w.week)); I = f.ids().dropna(subset=['pfr_id', 'gsis_id']).drop_duplicates('pfr_id').set_index('pfr_id').gsis_id
        sn = pd.read_parquet(f'{f.DATA}/nflverse/snap_counts_{y}.parquet'); sn = sn[(sn.offense_snaps.fillna(0) + sn.st_snaps.fillna(0)).gt(0)]; played |= set(zip(sn.pfr_player_id.map(I), sn.week))  # on the field without a stat
        u = q[['gsis_id', 'week']].drop_duplicates(); u['played'] = [z in played for z in zip(u.gsis_id, u.week)]
        q = q.merge(u, on=['gsis_id', 'week']); q['out'] = ~q.played & q.score.fillna(0).eq(0)
        z = q.groupby(['league_id', 'franchise_id', 'week']).agg(out=('out', 'sum'), pts=('score', 'sum'), n=('out', 'size')).reset_index().rename(columns={'franchise_id': 'fr'}); z['year'] = y
        z.to_parquet(TMP / f'lineups_{y}.parquet')
    print('leagues', L.groupby('year').size().to_dict(), 'pick-ups', len(a), 'trade sides', len(s), 'rookie picks', len(d), d.groupby('year').size().to_dict())
    print(P.groupby('to')[['same', 'change', 'rename']].agg(['sum', 'mean']).round(3).to_string()); print('people in 3+ leagues 2020', who[who.year.eq(2020) & who.person.ge(0)].groupby('person').size().describe().round(1).to_dict())


if __name__ == '__main__': main()
