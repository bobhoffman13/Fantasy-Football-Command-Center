"""Step 9. Base rates of trading, how unequal accepted trades are, and what assets are worth later. -> results/base_rates.json"""
import json
import numpy as np, pandas as pd
import common as c, balance as bl

TIER = [(1, 12), (13, 24), (25, 48), (49, 96), (97, 180), (181, 420)]


def rates(w, a, L):
    out = {}; L = L[L.dynasty & L['size'].eq(12)]; nl = L.groupby(['year', 'best_ball']).size(); n = {y: int(nl.get((y, False), 0)) for y in (2019, 2020, 2021)}; m = w[~w.best_ball & (w.kind != 'startup slots')]; s = w[~w.best_ball & (w.kind == 'startup slots')]; lid = {y: set(L[(L.year == y) & ~L.best_ball].league_id) for y in n}; out['leagues'] = n
    fr = pd.concat([a[['trade_id', 'giver']].rename(columns={'giver': 'fr'}), a[['trade_id', 'receiver']].rename(columns={'receiver': 'fr'})]).drop_duplicates().merge(m[['trade_id', 'league_id', 'year']], on='trade_id'); per = fr.groupby(['year', 'league_id', 'fr']).size()
    for y in (2019, 2020):
        z = m[m.year.eq(y)]; t = per.loc[y]; v = np.zeros(12 * n[y]); v[:len(t)] = np.sort(t.to_numpy())[::-1][:len(v)]; lg = z.groupby('league_id').size().reindex(sorted(lid[y]), fill_value=0); big = np.sort(v)[::-1]
        out[str(y)] = {'trades': len(z), 'startupTrades': int(s.year.eq(y).sum()), 'tradesPerLeague': {'mean': lg.mean(), 'q10': lg.quantile(.1), 'median': lg.median(), 'q90': lg.quantile(.9)}, 'tradesPerTeam': {'mean': v.mean(), 'median': np.median(v), 'q90': np.quantile(v, .9), 'shareWithNone': float((v == 0).mean())}, 'shareOfTradeSeatsHeldByBusiestFifth': float(big[:len(big) // 5].sum() / big.sum())}
    k = m[m.day.between('2019-03-01', '2021-02-28')]; mo = k.groupby(k.day.dt.month).size(); yrs = {q: (n[2019] * (1 if q >= 3 else 0) + n[2020]) if q >= 3 else (n[2019] + n[2020]) for q in range(1, 13)}; out['tradesPerTeamByMonth'] = {int(q): float(2 * mo.get(q, 0) / (12 * yrs[q])) for q in range(1, 13)}
    g = c.f.games()[['season', 'week', 'gameday']].assign(gameday=lambda x: pd.to_datetime(x.gameday)); wk = {}
    for y in (2019, 2020):
        st = g[g.season.eq(y) & g.week.le(17)].groupby('week').gameday.min().to_numpy(); z = m[(m.day >= st[0]) & (m.day < f'{y}-12-31')]; q = np.searchsorted(st, z.day.to_numpy(), side='right'); wk[y] = np.bincount(q, minlength=18)[1:14] * 2 / (12 * n[y])
    out['tradesPerTeamByNflWeek'] = {str(i + 1): float((wk[2019][i] + wk[2020][i]) / 2) for i in range(13)}; dd = [(m.day.between(pd.Timestamp(c.DRAFT_DAY[y]) - pd.Timedelta(days=28), pd.Timestamp(c.DRAFT_DAY[y]) - pd.Timedelta(days=1)).sum(), m.day.between(c.DRAFT_DAY[y], pd.Timestamp(c.DRAFT_DAY[y]) + pd.Timedelta(days=27)).sum()) for y in (2019, 2020, 2021)]; out['fourWeeksBeforeAndAfterNflDraft'] = {str(y): [int(x) for x in d] for y, d in zip((2019, 2020, 2021), dd)}
    lo, hi = np.minimum(m.n0, m.n1), np.maximum(m.n0, m.n1); sh = (lo.clip(upper=4).astype(str) + ' for ' + hi.clip(upper=5).astype(str)).value_counts(normalize=True); out['shapes'] = {**{k_: float(v_) for k_, v_ in sh.head(10).items()}, 'note': 'assets per side, picks count; 5 = five or more'}; out['kinds'] = m.kind.value_counts(normalize=True).to_dict(); r1 = a[a.trade_id.isin(m.trade_id) & a.pick_round.eq(1)].trade_id.nunique(); out['shareWithAPick'] = float(m.kind.isin(['players and picks', 'picks only']).sum() / m.kind.isin(['players and picks', 'picks only', 'players only']).sum()); out['shareWithAFirstRoundPick'] = r1 / len(m)
    p = a[a.cls.eq('player') & a.trade_id.isin(m[m.year.isin([2019, 2020])].trade_id)]; ls = n[2019] + n[2020]; out['chanceAPlayerIsTradedPerLeagueSeason'] = {f'{lo}-{hi}': float((p.r.between(lo, hi + .999)).sum() / (ls * (hi - lo + 1))) for lo, hi in TIER[:-1]}; return out


def inequality(a, w, th, X, steep):
    mid = json.loads((c.RESULTS / 'balance.json').read_text())['averageLabelOfAPlayer']; md = np.where(a.sf, mid['superflex'], mid['oneqb']); b = bl.base_log(a, steep); t, side, n = a.t.to_numpy(), a.side.to_numpy(), len(w); r, _, _ = bl.residual(b, X, th, t, side, n); lp = b + X @ th; k = np.where(a.sf, steep['superflex'], steep['oneqb']); eq = 13 * np.exp(-lp / k) - 12; eqc = 13 * np.exp(-(lp - md) / k) - 12; D = np.bincount(2 * t + side, bl.dp(np.maximum(eq, 1)), 2 * n); d = np.log(D[0::2] / np.maximum(D[1::2], 1)); D0 = np.bincount(2 * t + side, bl.dp(np.where(a.cls.eq('player'), a.r, np.maximum(eqc, 1))), 2 * n); d0 = np.log(D0[0::2] / np.maximum(D0[1::2], 1)); bb = w.best_ball.to_numpy()
    def q(x, m): x = np.exp(np.abs(x[m])); return {'n': int(m.sum()), **{f'q{int(p * 100)}': float(np.quantile(x, p)) for p in (.25, .5, .75, .9, .95)}, **{f'shareAbove{y}': float((x > y).mean()) for y in (1.25, 1.5, 2, 2.5)}}
    lo, hi = np.minimum(w.n0, w.n1).to_numpy(), np.maximum(w.n0, w.n1).to_numpy(); best = a.assign(req=eq).groupby('t').req.min().to_numpy(); cuts = {'all': ~bb, 'players only': ~bb & w.kind.eq('players only').to_numpy(), 'players and picks': ~bb & w.kind.eq('players and picks').to_numpy(), 'picks only': ~bb & w.kind.eq('picks only').to_numpy(), **{f'{i} for {j}': ~bb & (lo == i) & (hi == j) for i, j in ((1, 1), (1, 2), (1, 3), (2, 2), (2, 3))}, 'best asset 1-24': ~bb & (best <= 24.99), 'best asset 25-60': ~bb & (best > 24.99) & (best <= 60.99), 'best asset 61-120': ~bb & (best > 60.99) & (best <= 120.99), 'best asset after 120': ~bb & (best > 120.99), 'superflex': ~bb & w.sf.to_numpy(), 'oneqb': ~bb & ~w.sf.to_numpy()}
    return {'unit': 'larger side divided by smaller side', 'marketPrice': {k_: q(r, m) for k_, m in cuts.items()}, 'dynastyProcessValue': {k_: q(d0, m) for k_, m in cuts.items() if k_ in ('all', 'players only', 'players and picks', '1 for 1', '1 for 2', '2 for 2', 'best asset 1-24', 'best asset 25-60')}}


def drift():
    a = pd.read_parquet(c.TMP / 'outcomes.parquet'); a = a[~a.best_ball & a.v0.gt(0) & a[['v1', 'v6', 'v12', 'v24']].notna().all(axis=1)]; fu, ro, pl = a.cls.eq('future'), a.cls.eq('rookie'), a.cls.eq('player'); r1 = a.pick_round.eq(1); ag = a.age; ex = a.day.dt.year - pd.to_numeric(a.draft_year, errors='coerce'); asset = a.pid.where(pl, 'pick' + a.pick_season.astype(str) + '.' + a.pick_round.astype(str)); q = a.day.dt.to_period('Q').astype(str)
    m = lambda x: np.where(x > .6, ((-np.log(np.maximum(x, .55) / 10376) / .02343 + 12) / 13).clip(.3) ** -1.333, 0.); G = {"next year's round 1": fu & r1, "next year's rounds 2-4": fu & ~r1, 'known slot, round 1': ro & r1, 'known slot, rounds 2-4': ro & ~r1, 'all players': pl, 'rookies, May to August': pl & ex.eq(0) & a.day.dt.month.between(5, 8), 'rookies, September to November': pl & ex.eq(0) & a.day.dt.month.ge(9), 'second-year players': pl & ex.eq(1), 'third year or later': pl & ex.ge(2), 'players under 23': pl & (ag < 23), 'players 23-24': pl & ag.between(23, 24.999), 'players 25-26': pl & ag.between(25, 26.999), 'players 27-28': pl & ag.between(27, 28.999), 'players 29 and older': pl & (ag >= 29)}
    for p in ('QB', 'RB', 'WR', 'TE'): G[p] = pl & a.pos.eq(p)
    for p in ('RB', 'WR'): G[f'{p} under 25'] = pl & a.pos.eq(p) & (ag < 25); G[f'{p} 27 and older'] = pl & a.pos.eq(p) & (ag >= 27)
    out = {}
    for k, s in G.items():
        z = a[s]; o = out[k] = {'n': len(z), 'effectiveAssets': c.n_eff(asset[s])}
        for h in (1, 6, 12, 24):
            f = lambda W, u=z.v0.to_numpy(), v=z[f'v{h}'].to_numpy(): float((W * v).sum() / (W * u).sum()); mu, mv = m(z.v0.to_numpy()), m(z[f'v{h}'].to_numpy()); o[f'after{h}'] = {'consensusValue': f(np.ones(len(z))), 'ci': c.multiway_ci(f, [asset[s], q[s]], 200).tolist(), 'marketPrice': float(mv.sum() / mu.sum())}
    return out


if __name__ == '__main__':
    A = pd.read_parquet(c.TMP / 'assets.parquet'); W = pd.read_parquet(c.TMP / 'trades.parquet'); R = {'_meta': {'label': 'REAL', 'sample': '12-team dynasty leagues without best ball, 2019 and 2020 league years, plus January to May 2021 where stated'}, **rates(W, A, c.rl.leagues())}
    B = json.loads((c.RESULTS / 'balance.json').read_text()); a, w = bl.load(); names, X = bl.design(a); R['acceptedInequality'] = inequality(a, w, np.load(c.TMP / 'theta.npy'), X, B['_meta']['steepness']); R['valueLater'] = {'_note': 'value after h months divided by the value on the trade day, summed over traded assets; intervals over assets and quarters', **drift()}; c.save('base_rates.json', R)
    r2 = lambda v: round(v, 3) if isinstance(v, float) else {k: r2(x) for k, x in v.items()} if isinstance(v, dict) else [r2(x) for x in v] if isinstance(v, list) else v
    for k in R:
        if k in ('acceptedInequality', 'valueLater', '_meta'): continue
        print(k, r2(R[k]))
    for sc in ('marketPrice', 'dynastyProcessValue'): print(sc); [print('   ', k, r2(v)) for k, v in R['acceptedInequality'][sc].items()]
    for k, v in R['valueLater'].items():
        if k[0] != '_': print(f"{k:26s} n={v['n']} eff={v['effectiveAssets']:.0f}", ' | '.join(f"{h[5:]}m {z['consensusValue']:.2f} [{z['ci'][0]:.2f},{z['ci'][1]:.2f}] mkt {z['marketPrice']:.2f}" for h, z in v.items() if h.startswith('after')))
