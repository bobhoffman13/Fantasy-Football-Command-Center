"""Step 8. Winning waiver bids 2019 and 2020. -> results/bids.json

Only winning bids exist, so nothing here says how many bids lost. The budget is not recorded: the biggest spender of a league and season shows it (100 in most leagues).
Production = points above a free replacement (QB24, RB32, WR44, TE16) in the games from the bid to week 16, negative games counted as 0 (a manager benches him).
Superflex, TE premium, full PPR as in those leagues; half-PPR with TE premium for the owner. The same player is bought in dozens of leagues in the same week:
intervals resample players and weeks.
"""
import json
import numpy as np, pandas as pd
import common as c
from outcomes import points_table

SIZE = [(-1, 0, '0'), (0, 2, '1-2'), (2, 5, '3-5'), (5, 10, '6-10'), (10, 20, '11-20'), (20, 40, '21-40'), (40, 1e9, 'over 40')]
PER = ['before the NFL Draft', 'NFL Draft to June', 'July to week 1', 'weeks 1-3', 'weeks 4-6', 'weeks 7-9', 'weeks 10-12', 'weeks 13-16']


def main():
    raw = c.rl.bids(); b = raw[raw.dynasty & raw['size'].eq(12) & ~raw.best_ball].copy(); b['day'] = b.ts.dt.tz_convert('America/New_York').dt.tz_localize(None).astype('datetime64[ns]'); g = b.groupby(['league_id', 'year', 'franchise_id']).amount.sum().reset_index(); top = g.groupby(['league_id', 'year']).amount.max(); big = b.groupby(['league_id', 'year']).amount.max()
    B = pd.Series(np.where((top > 500) | (big > 300), 1000., 100.), top.index); b['budget'] = B.reindex(pd.MultiIndex.from_frame(b[['league_id', 'year']])).to_numpy(); b['pct'] = 100 * b.amount / b.budget; out = {'_meta': {'label': 'REAL', 'unit': 'percent of the season budget', 'intervals': 'multiway bootstrap over player and week'}}
    out['budget'] = {'leagueSeasons': int(len(top)), 'shareWhereTopSpenderIs95to105': float(top.between(95, 105).mean()), 'shareAbove105below300': float((top.gt(105) & top.lt(300)).mean()), 'treatedAs1000': int((B == 1000).sum()), 'note': 'above 100 is possible because blind-bid dollars are traded'}
    g['pct'] = 100 * g.amount / B.reindex(pd.MultiIndex.from_frame(g[['league_id', 'year']])).to_numpy(); act = g.groupby(['league_id', 'year']).pct.transform('sum') > 200; q = g[act].pct.clip(upper=100); zero = int(12 * g[act].groupby(['league_id', 'year']).ngroups - act.sum()); full = pd.concat([q, pd.Series(np.zeros(max(zero, 0)))]); out['teamSpendWithIdleTeams'] = {'teams': len(full), 'q25': full.quantile(.25), 'median': full.median(), 'q75': full.quantile(.75), 'shareUnder50': float((full < 50).mean()), 'note': 'same leagues, teams without any winning bid counted as 0'}
    out['teamSpend'] = {'teams': int(act.sum()), 'q10': q.quantile(.1), 'q25': q.quantile(.25), 'median': q.median(), 'q75': q.quantile(.75), 'shareUnder50': float((q < 50).mean()), 'note': 'teams with at least one winning bid in leagues that spent at least 200 percent in total'}
    gm = c.f.games()[['season', 'week', 'gameday']].assign(gameday=lambda x: pd.to_datetime(x.gameday)); st = gm[gm.week.le(16)].groupby(['season', 'week']).gameday.min().reset_index().sort_values('gameday'); per = np.full(len(b), '', dtype=object); wk = np.zeros(len(b), int)
    for y in (2019, 2020):
        s = st[st.season.eq(y)].gameday.to_numpy(); k = (b.year == y).to_numpy(); d = b.day.to_numpy()[k]; w = np.searchsorted(s, d, side='right'); dd = np.datetime64(c.DRAFT_DAY[y]); pre = np.where(d < dd, PER[0], np.where(d < np.datetime64(f'{y}-07-01'), PER[1], PER[2])); wk[k] = w; last = gm[(gm.season == y) & (gm.week == 16)].gameday.max(); per[k] = np.where(w == 0, pre, np.where(d > last.to_datetime64(), '', np.array(PER)[np.clip(3 + (np.maximum(w, 1) - 1) // 3, 3, 7)]))
    b['week'], b['per'] = wk, per; b = b[b.per.ne('')]; pt = points_table(); pt = pt[pt.season.isin([2019, 2020])].sort_values('gameday'); pt['gameday'] = pd.to_datetime(pt.gameday); L = {k: (x.gameday.to_numpy(), np.vstack([np.zeros(3), x[['ppr', 'pprTep', 'halfTep']].clip(lower=0).cumsum().to_numpy()])) for k, x in pt.groupby(['gsis_id', 'season'])}; own, half = np.zeros(len(b)), np.zeros(len(b))
    for i, (k, y, d, te) in enumerate(zip(b.gsis_id, b.year, b.day.to_numpy(), b.tep)):
        z = L.get((k, y))
        if z: j = np.searchsorted(z[0], d, side='right'); v = z[1][-1] - z[1][j]; own[i], half[i] = v[1 if te else 0], v[2]
    b['own'], b['half'] = own, half; b = b[b.gsis_id.notna()]; b['wkid'] = b.year.astype(str) + '.' + b.week.astype(str) + '.' + b.per; b['pw'] = b.gsis_id + b.wkid
    one = pd.read_parquet(c.TMP / 'one.parquet'); one['v'] = 10376 * np.exp(-.02343 * one.rk); b['pid'] = c.pid_of(b.fp_id, b.name, b.pos).to_numpy(); V = one.drop_duplicates(['date', 'pid']).set_index(['date', 'pid']).v
    for h in (0, 365): b[f'v{h}'] = V.reindex(pd.MultiIndex.from_arrays([c.snap_near(b.day.dt.normalize() + pd.Timedelta(days=h), 'one'), b.pid])).fillna(0).to_numpy()
    def row(z, B_=200):
        o = {'n': len(z), 'playerWeeks': int(z.pw.nunique()), 'effectivePlayers': c.n_eff(z.gsis_id), 'medianPct': z.pct.median(), 'meanPct': z.pct.mean(), 'q90Pct': z.pct.quantile(.9), 'pointsOwn': z.own.mean(), 'pointsHalfPpr': z.half.mean(), 'shareNothing': float((z.half < 5).mean()), 'shareUseful': float((z.half >= 30).mean()), 'valueNow': z.v0.mean(), 'valueAfterAYear': z.v365.mean()}
        if len(z) > 200: o['pointsHalfPprCi'] = c.multiway_ci(lambda W: float((W * z.half.to_numpy()).sum() / W.sum()), [z.gsis_id, z.wkid], B_).tolist()
        return o
    inn = b[b.per.str.startswith('weeks')]; out['bySizeInSeason'] = {n: row(inn[(inn.pct > lo) & (inn.pct <= hi)]) for lo, hi, n in SIZE}; out['bySizeOffSeason'] = {n: row(z) for lo, hi, n in SIZE for z in [b[~b.per.str.startswith('weeks') & (b.pct > lo) & (b.pct <= hi)]] if len(z) >= 100}
    for p in PER:
        z = b[b.per.eq(p)]; paid = z[z.pct > 0]; o = out.setdefault('byPeriod', {})[p] = row(z); o['shareOfAllMoney'] = float(z.pct.sum() / b.pct.sum()); eff = lambda W, col: float((W * paid[col].to_numpy()).sum() / (W * paid.pct.to_numpy()).sum()); o['paidPointsPer10Pct'] = 10 * eff(np.ones(len(paid)), 'half'); o['paidPointsPer10PctCi'] = (10 * c.multiway_ci(lambda W: eff(W, 'half'), [paid.gsis_id, paid.wkid], 200)).tolist(); bg = z[z.pct.between(10, 100)]; o['bigBids'] = {'n': len(bg), 'pointsHalfPpr': bg.half.mean(), 'meanPct': bg.pct.mean(), 'shareUseful': float((bg.half >= 30).mean()), 'shareNothing': float((bg.half < 5).mean()), **({'pointsPerWeekLeft': float(bg.half.sum() / (16 - bg.week).clip(lower=1).sum())} if p.startswith('weeks') else {})}
    for sf in (True, False): out['byPosition' + ('Superflex' if sf else 'OneQb')] = {p: row(z) for p in ('QB', 'RB', 'WR', 'TE') for z in [inn[inn.sf.eq(sf) & inn.pos.eq(p)]] if len(z)}
    # same player, same week, many leagues: how much do winners differ? a further bidder must beat the winning bid
    c5 = inn.groupby('pw').pct.agg(['size', 'median', 'mean', lambda x: x.quantile(.75), lambda x: x.quantile(.9)]); c5.columns = ['n', 'median', 'mean', 'q75', 'q90']; c5 = c5[c5.n >= 20]; bins = [(0, 2, 'typical price 0-2'), (2, 5, '2-5'), (5, 10, '5-10'), (10, 20, '10-20'), (20, 40, '20-40'), (40, 101, 'over 40')]; out['samePlayerSameWeek'] = {n: {'playerWeeks': int(k.sum()), 'medianPrice': float(c5[k]['median'].median()), 'toWinIn75PctOfLeagues': float(c5[k].q75.median()), 'toWinIn90PctOfLeagues': float(c5[k].q90.median())} for lo, hi, n in bins for k in [c5['median'].between(lo, hi - 1e-9)] if k.sum() >= 5}
    pw = inn.groupby('pw').agg(n=('pct', 'size'), pct=('pct', 'median'), half=('half', 'first'), per=('per', 'first')); pw = pw[pw.n >= 5]; out['playerWeekLevel'] = {'playerWeeks': len(pw), 'spearmanPriceProduction': float(pw[['pct', 'half']].corr('spearman').iloc[0, 1])}
    lk = inn[inn.groupby('pw').pct.transform('size') >= 5]; d1, d2 = np.log1p(lk.pct) - np.log1p(lk.pct).groupby(lk.pw).transform('mean'), 0; out['shareOfPriceVarianceFromPlayerWeek'] = float(1 - (d1 ** 2).sum() / ((np.log1p(lk.pct) - np.log1p(lk.pct).mean()) ** 2).sum())
    for y in (2019, 2020): z = inn[inn.year.eq(y)]; out.setdefault('halves', {})[str(y)] = {n: {'n': int(k.sum()), 'pointsHalfPpr': z[k].half.mean()} for lo, hi, n in SIZE for k in [(z.pct > lo) & (z.pct <= hi)]}
    c.save('bids.json', out); r1 = lambda o: {k: (round(v, 2) if isinstance(v, float) else [round(x, 1) for x in v] if isinstance(v, list) else {a: round(x, 2) for a, x in v.items()} if isinstance(v, dict) else v) for k, v in o.items()}
    print(r1(out['budget'])); print(r1(out['teamSpend']))
    for k in ('bySizeInSeason', 'bySizeOffSeason', 'byPeriod', 'byPositionSuperflex', 'byPositionOneQb', 'samePlayerSameWeek', 'halves'): print(k); [print('   ', n, r1(z)) for n, z in out[k].items()]
    print(out['playerWeekLevel'], out['shareOfPriceVarianceFromPlayerWeek'])


if __name__ == '__main__':
    main()
