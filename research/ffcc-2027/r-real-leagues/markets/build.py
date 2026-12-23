"""Step 1. Cleans the raw trades and attaches what experts thought the day before. Writes $FFCC_R1_TMP/{assets,trades}.parquet (never committed)
and results/cleaning.json (how many trades each step keeps).

Rules
  kept      12-team dynasty leagues (incl. "Empire" dynasty). Redraft, keeper and giant leagues are dropped.
  reversed  a trade whose exact assets go back between the same two teams within 14 days is removed together with its reversal.
  linked    two trades of the same two teams within one hour are one deal and are merged (the platform splits deals).
  picks     'rookie' = current-year slot of a rookie draft, 'startup' = slot of a league's first (veteran) draft, 'future' = next year's pick, no slot.
  unranked  a player missing from the consensus page is deep bench, not unknown (rank UNRANKED).
  sf rank   'one' page + quarterbacks inserted where Superflex experts put them (standin_sf). Needed because Superflex pages only start in Oct 2020.
"""
import numpy as np, pandas as pd
import common as c

UNRANKED = 420


# ------------------------------------------------ Superflex stand-in from the 1QB page
def qb_insertion(first='2021-01-01', last='2021-08-31'):
    """m[k] = how many non-quarterbacks the Superflex page ranks above the k-th quarterback of the 1QB page (mean of 2021 snapshots, made monotone)."""
    x = c.consensus(); x = x[x.date.between(first, last)]; one = x[x.page.eq('one') & x.pos.eq('QB')].set_index(['date', 'pid']).prk; rows = []
    for d, g in x[x.page.eq('sf')].groupby('date'):
        g = g.sort_values('rk'); q = g[g.pos.eq('QB')]; above = g.pos.ne('QB').cumsum().loc[q.index].to_numpy()
        rows.append(pd.DataFrame({'k': [one.get((d, p), np.nan) for p in q.pid], 'm': above}))
    m = pd.concat(rows).dropna().groupby('k').m.median(); m = m.reindex(range(1, 61)).interpolate().ffill()
    return np.maximum.accumulate(m.rolling(5, center=True, min_periods=1).mean().to_numpy())


def standin_sf(page_one: pd.DataFrame, m: np.ndarray) -> pd.Series:
    """Superflex rank implied by the 1QB page of the same day."""
    qb = page_one.pos.eq('QB'); n = page_one[~qb].groupby('date').cumcount() + 1; k = page_one[qb].prk.astype(int); r = pd.Series(np.nan, page_one.index)
    r[qb] = k + m[np.minimum(k, len(m)) - 1]; r[~qb] = n + np.searchsorted(m, n.to_numpy(), side='left'); return r


# ------------------------------------------------ cleaning
def reversed_ids(t: pd.DataFrame, days=14) -> set:
    """Trades undone by an exact mirror trade of the same two teams within `days`, plus the mirror."""
    g = t.groupby('trade_id'); mv = (t.giver + '>' + t.receiver + ':' + t.player_id.fillna('?')).groupby(t.trade_id).agg(lambda s: '|'.join(sorted(s)))
    back = (t.receiver + '>' + t.giver + ':' + t.player_id.fillna('?')).groupby(t.trade_id).agg(lambda s: '|'.join(sorted(s)))
    d = pd.DataFrame({'lg': g.league_id.first(), 'ts': g.ts.first(), 'mv': mv, 'back': back}).reset_index().sort_values('ts')
    j = d.merge(d, left_on=['lg', 'mv'], right_on=['lg', 'back'], suffixes=('', '_2')); j = j[(j.ts_2 > j.ts) & (j.ts_2 - j.ts <= pd.Timedelta(days=days))]
    return set(j.trade_id) | set(j.trade_id_2)


def link_deals(t: pd.DataFrame, hours=1.0) -> pd.Series:
    """deal id: consecutive trades of the same two teams less than `hours` apart become one deal."""
    g = t.groupby('trade_id').agg(lg=('league_id', 'first'), ts=('ts', 'first'), a=('giver', 'min'), b=('receiver', 'min'), c=('giver', 'max'), d=('receiver', 'max')).reset_index()
    g['pair'] = np.minimum(g.a, g.b) + '-' + np.maximum(g.c, g.d); g = g.sort_values(['lg', 'pair', 'ts']); new = (g.ts - g.groupby(['lg', 'pair']).ts.shift()).dt.total_seconds().fillna(1e9) > hours * 3600
    first = g.trade_id.where(new).ffill(); return t.trade_id.map(dict(zip(g.trade_id, first)))


def fix_comments() -> set:
    raw = c.rl._load('transactions'); raw = raw[raw.type.eq('TRADE') & raw.comments.fillna('').str.contains('commish|commisb|accident', case=False) & raw.comments.fillna('').str.contains('fix|accident|revers|error|mistake|correct|calculator', case=False)]
    return set(raw.league_id.astype(str) + '-' + (raw.timestamp.astype('int64') // 10 ** 6).astype(str))


def main():
    fun = []; note = lambda k, d: fun.append((k, int(d.trade_id.nunique()), int(len(d))))
    t = c.rl.trades().copy(); note('all accepted trades in the archive', t)
    t = t[t.dynasty & t['size'].eq(12)]; note('12-team dynasty leagues only', t)
    rev = reversed_ids(t); t = t[~t.trade_id.isin(rev)]; note('without trades that were undone within 14 days', t)
    t = t[~t.trade_id.isin(fix_comments())]; note('without commissioner corrections', t)
    t['trade_id'] = link_deals(t); note('deals of the same two teams within one hour merged', t)
    back = t.groupby(['trade_id', 'player_id']).giver.transform('nunique').gt(1); t = t[~back]                       # an asset that went there and back inside one deal did not move
    t['ts'] = t.groupby('trade_id').ts.transform('max'); two = t.groupby('trade_id').giver.transform('nunique').eq(2); one_sided = t[~two].trade_id.nunique(); t = t[two]; note('both sides give something', t)
    bad = t[t.kind.eq('unknown') | (t.kind.eq('player') & ~t.pos.isin(c.POS))].trade_id.unique(); t = t[~t.trade_id.isin(bad)]; note('without kickers and unknown assets', t)
    d = c.rl.drafts().groupby(['league_id', 'year']).startup.first().rename('startup').reset_index(); t = t.merge(d, on=['league_id', 'year'], how='left')
    deep = t[t.kind.eq('pick') & t.pick_round.gt(7)].drop_duplicates(['league_id', 'year'])[['league_id', 'year']].assign(deep=True); t = t.merge(deep, on=['league_id', 'year'], how='left')
    t['startup'] = t.startup.where(t.startup.notna(), t.deep).fillna(False).astype(bool)
    t['cls'] = np.where(t.kind.eq('pick'), np.where(t.startup, 'startup', 'rookie'), t.kind); t = t.rename(columns={'startup': 'startup_year'})
    # fixed orientation that knows nothing about values: a hash of the trade id
    lo = t.groupby('trade_id').giver.transform('min'); flip = pd.util.hash_pandas_object(t.trade_id, index=False).to_numpy() % 2 == 1; t['side'] = (t.giver.eq(lo) ^ flip).astype(int)   # side = who GAVE the asset
    p = t.cls.eq('player'); t['pid'] = c.pid_of(t.fp_id, t.name, t.pos).where(p); t['day'] = t.ts.dt.tz_localize(None)
    m = qb_insertion(); x = c.consensus(); one = x[x.page.eq('one')].sort_values(['date', 'rk']).reset_index(drop=True); one['srk'] = standin_sf(one, m); one['nrk'] = np.where(one.pos.eq('QB'), np.nan, one.srk)
    one['srk'] = one.groupby('date').srk.rank(method='first'); one[['date', 'pid', 'pos', 'ecr', 'rk', 'prk', 'srk']].to_parquet(c.TMP / 'one.parquet')
    t['snap'] = c.snap_known(t.day, 'one').to_numpy(); t['snap_sf'] = c.snap_known(t.day, 'sf').to_numpy(); t = t.reset_index(drop=True)
    j = t[['snap', 'pid']].merge(one[['date', 'pid', 'ecr', 'rk', 'prk', 'srk']], left_on=['snap', 'pid'], right_on=['date', 'pid'], how='left'); t['ecr1'], t['rk1'], t['prk'], t['srk'] = (j[k].to_numpy() for k in ('ecr', 'rk', 'prk', 'srk'))
    s = x[x.page.eq('sf')][['date', 'pid', 'ecr', 'rk']]; j = t[['snap_sf', 'pid']].merge(s, left_on=['snap_sf', 'pid'], right_on=['date', 'pid'], how='left'); t['ecrS'], t['rkS'] = j.ecr.to_numpy(), j.rk.to_numpy()
    t['ranked'] = t.rk1.notna(); t['age'] = (t.day - pd.to_datetime(t.birthdate, errors='coerce')).dt.days / 365.25; t['draft_year'] = pd.to_numeric(t.draft_year, errors='coerce')
    # the rank in the league's own format: 1QB page for 1QB leagues, stand-in for Superflex
    t['r'] = np.where(t.sf, t.srk, t.rk1); t.loc[p.to_numpy() & t.r.isna(), 'r'] = UNRANKED
    keep = ['trade_id', 'league_id', 'year', 'day', 'side', 'giver', 'receiver', 'cls', 'pid', 'name', 'gsis_id', 'pos', 'age', 'draft_year', 'pick_season', 'pick_round', 'pick_slot', 'pick_orig', 'money', 'sf', 'tep', 'best_ball', 'roster_size', 'startup_year', 'snap', 'snap_sf', 'ecr1', 'rk1', 'prk', 'srk', 'ecrS', 'rkS', 'r', 'ranked']
    t = t[keep]; t.to_parquet(c.TMP / 'assets.parquet')
    g = t.groupby('trade_id'); k = pd.DataFrame({k_: t.cls.eq(k_).groupby(t.trade_id).sum() for k_ in ('player', 'rookie', 'future', 'startup', 'money')})
    w = g[['league_id', 'year', 'day', 'sf', 'tep', 'best_ball', 'roster_size', 'startup_year', 'snap', 'snap_sf']].first().join(k); w['n0'] = t.side.eq(0).groupby(t.trade_id).sum(); w['n1'] = t.side.eq(1).groupby(t.trade_id).sum()
    w['unranked'] = (t.cls.eq('player') & ~t.ranked).groupby(t.trade_id).sum(); w['kind'] = np.select([w.startup > 0, w.money > 0, (w.rookie + w.future) == 0], ['startup slots', 'money', 'players only'], np.where(w.player > 0, 'players and picks', 'picks only')); w.reset_index().to_parquet(c.TMP / 'trades.parquet')
    print(pd.DataFrame(fun, columns=['step', 'trades', 'assets']).to_string()); print(w.kind.value_counts().to_string()); print(w.groupby(['kind', 'sf', 'best_ball']).size().unstack(fill_value=0).to_string())
    # stand-in quality on 2021 snapshots, where the real Superflex page exists
    a = one[one.date.between('2021-01-01', '2021-08-31')].merge(s.rename(columns={'rk': 'rkS', 'ecr': 'ecrS'}), on=['date', 'pid']); v = lambda r: 0.02343 * r; q = {}
    for nm, z in (('all top 200', a[a.rkS <= 200]), ('QB', a[(a.rkS <= 200) & a.pos.eq('QB')]), ('RB', a[(a.rkS <= 200) & a.pos.eq('RB')]), ('WR', a[(a.rkS <= 200) & a.pos.eq('WR')]), ('TE', a[(a.rkS <= 200) & a.pos.eq('TE')])):
        q[nm] = {'n': len(z), 'spearman': z[['srk', 'rkS']].corr('spearman').iloc[0, 1], 'medianLogValueGap': (v(z.srk) - v(z.rkS)).abs().median(), 'bias': (v(z.srk) - v(z.rkS)).median()}
        if nm == 'all top 200': q[nm]['spearman1qbRankInstead'] = z[['rk', 'rkS']].corr('spearman').iloc[0, 1]
    c.save('cleaning.json', {'_meta': {'label': 'REAL', 'source': 'data-mfl_public (CC0), trades Feb 2019 to May 2021; FantasyPros dynasty consensus via DynastyProcess', 'steps': 'each row: trades and assets left after the step'},
                             'steps': [{'step': a_, 'trades': b_, 'assets': c_} for a_, b_, c_ in fun], 'oneSidedDropped': one_sided, 'undone': len(rev), 'byKind': w.kind.value_counts().to_dict(), 'byKindAndFormat': {f'{a_} | {"SF" if b_ else "1QB"}': int(n) for (a_, b_), n in w.groupby(['kind', 'sf']).size().items()},
                             'bestBall': int(w.best_ball.sum()), 'withUnrankedPlayer': int((w.unranked > 0).sum()), 'withoutConsensusSnapshot': int(w.snap.isna().sum()), 'leagues': int(w.league_id.nunique()), 'leagueSeasons': int(w.groupby(['league_id', 'year']).ngroups), 'superflexStandIn': q, 'qbInsertion': {f'QB{k_}': m[k_ - 1] for k_ in (1, 2, 3, 5, 8, 12, 16, 20, 24, 28, 32)}})


if __name__ == '__main__':
    main()
