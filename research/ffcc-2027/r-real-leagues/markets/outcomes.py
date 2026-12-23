"""Step 5. Values every asset of every trade again after 1, 6, 12 and 24 months and by points really scored. Writes $FFCC_R1_TMP/outcomes.parquet (never committed).

Players: consensus of the later date (1QB page; Superflex leagues through the same stand-in on both dates), DynastyProcess scale; gone from the page = 0.
Picks:   before the rookie draft the market price of that slot or round (balance.py); afterwards the player really taken there. A future pick has no slot in
         the archive: its slot is recovered from who drafted where and from the trade history (resolve_future). Picks of 2022 are valued with the average of that
         round's rookies, because the archive ends in May 2021.
Points:  above a free replacement (QB24, RB32, WR44, TE16 by points per game of that season), weeks 1 to 16, only games after the trade.
"""
import json
import numpy as np, pandas as pd
from scipy.optimize import linear_sum_assignment
import common as c
from balance import load, dp, MONTHS

H = {1: 30, 6: 182, 12: 365, 24: 730}


def resolve_future(a, d):
    """(league, season, original owner) -> draft slot. Maximises agreement between who should own each pick (trade history) and who used it."""
    d = d[~d.startup & d['round'].le(6)]; raw = c.rl.trades(); fu = raw[raw.kind.eq('future')].sort_values('ts'); ro = raw[raw.kind.eq('pick')].sort_values('ts'); out, agree = {}, []
    hold = {k: g for k, g in fu.groupby(['league_id', 'pick_season'])}; first = ro.drop_duplicates(['league_id', 'year', 'pick_round', 'pick_slot']).set_index(['league_id', 'year', 'pick_round', 'pick_slot']).giver.to_dict(); need = a[a.cls.eq('future')][['league_id', 'pick_season']].drop_duplicates()
    dg = {k: g for k, g in d.groupby(['league_id', 'year'])}
    for lg, s in need.itertuples(index=False):
        g = dg.get((lg, int(s)))
        if g is None: continue
        rounds = sorted(g['round'].unique()); teams = sorted(set(g.franchise_id) | {f'{i:04d}' for i in range(1, 13)})[:12]; H_ = {(t, q): t for t in teams for q in rounds}
        for r in hold.get((lg, s), pd.DataFrame()).itertuples(): H_[(r.pick_orig, int(r.pick_round))] = r.receiver
        used = {(int(x.pick), int(x.round)): x.franchise_id for x in g.itertuples()}; score = np.zeros((12, 12))
        for i, t in enumerate(teams):
            for sl in range(1, 13):
                for q in rounds: score[i, sl - 1] += H_.get((t, q)) == first.get((lg, int(s), float(q), float(sl)), used.get((sl, q)))
        i, j = linear_sum_assignment(-score); agree.append(score[i, j].sum() / (12 * len(rounds)))
        for x, y in zip(i, j): out[(lg, int(s), teams[x])] = (y + 1, score[x, y] / len(rounds))
    return out, float(np.mean(agree)), len(agree)


def points_table():
    """gameday, gsis_id, points above replacement per game in full PPR (TE premium 0.5 added in TE-premium leagues) and in half-PPR with TE premium."""
    w = c.f.player_weeks(2019, 2023); w = w[w.week <= 16].merge(c.f.games()[['game_id', 'gameday']], on='game_id'); need = {'QB': 24, 'RB': 32, 'WR': 44, 'TE': 16}; out = w[['gsis_id', 'position', 'season', 'gameday']].copy()
    for nm, sc in (('ppr', c.f.Scoring(rec=1.)), ('pprTep', c.f.Scoring(rec=1., te_bonus=.5)), ('halfTep', c.f.Scoring(rec=.5, te_bonus=.5))):
        p = c.f.score(w, sc); s = pd.DataFrame({'g': w.gsis_id, 'pos': w.position, 's': w.season, 'p': p}).groupby(['s', 'pos', 'g']).p.agg(['mean', 'size']).reset_index(); s = s[s['size'] >= 8].sort_values('mean', ascending=False)
        rep = {(y, q): g['mean'].iloc[need[q] - 1] for (y, q), g in s.groupby(['s', 'pos'])}; out[nm] = (p - [rep[k] for k in zip(w.season, w.position)]).clip(lower=-5)
    return out


def main():
    a, w = load(); one = pd.read_parquet(c.TMP / 'one.parquet'); T = json.loads((c.TMP / 'pick_table.json').read_text()); d = c.rl.drafts().copy(); d['pid'] = c.pid_of(d.fp_id, d.name, d.pos).to_numpy(); d.loc[d.fp_id.isna() & d.name.isna(), 'pid'] = None
    R, agree, nl = resolve_future(a, d); print('future picks: draft order recovered in', nl, 'league drafts, agreement with who really picked', round(agree, 3))
    key = [(l, int(s), o) if s == s else None for l, s, o in zip(a.league_id, a.pick_season, a.pick_orig)]; fu = a.cls.eq('future').to_numpy(); hit = [R.get(k) if f_ else None for k, f_ in zip(key, fu)]; a['slot_f'] = [h[0] if h else np.nan for h in hit]; a['slot_sure'] = [h[1] if h else np.nan for h in hit]
    a['slot_any'] = a.pick_slot.where(~fu, a.slot_f); dr = d[~d.startup].drop_duplicates(['league_id', 'year', 'round', 'pick']); m = a[['league_id', 'pick_season', 'pick_round', 'slot_any']].merge(dr[['league_id', 'year', 'round', 'pick', 'pid', 'gsis_id', 'ts']], left_on=['league_id', 'pick_season', 'pick_round', 'slot_any'], right_on=['league_id', 'year', 'round', 'pick'], how='left')
    pk = ~a.cls.eq('player').to_numpy(); a['rid'] = np.where(pk, m.pid.to_numpy(), None); a['rday'] = pd.Series(m.ts.dt.tz_localize(None).to_numpy(), a.index).where(pk); a['rgsis'] = np.where(pk, m.gsis_id.to_numpy(), None)
    # class averages for picks that cannot be resolved: rookies of a class in the order of the consensus two weeks after the NFL Draft
    ids = c.f.ids().dropna(subset=['fp_id']); yr = dict(zip(c.pid_of(ids.fp_id, ids.name, ids.position), pd.to_numeric(ids.draft_year, errors='coerce'))); one['dy'] = one.pid.map(yr); lists = {}
    for y in range(2019, 2023):
        t0 = c.snap_near([pd.Timestamp(c.DRAFT_DAY[y]) + pd.Timedelta(days=14)])[0]; q = one[one.date.eq(t0) & one.dy.eq(y)]; lists[y] = {True: q.sort_values('srk').pid.tolist(), False: q.sort_values('rk').pid.tolist()}
    rank = {fmt: one.set_index(['date', 'pid'])[col] for fmt, col in ((True, 'srk'), (False, 'rk'))}
    def player_value(snap, pid, sf):
        i = pd.MultiIndex.from_arrays([pd.to_datetime(np.asarray(snap)), np.asarray(pid, dtype=object)]); r = np.where(sf, rank[True].reindex(i).to_numpy(), rank[False].reindex(i).to_numpy()); return np.where(pd.isna(np.asarray(snap)), np.nan, np.where(np.isnan(r), 0., dp(r))), r
    def pick_rank(day):
        """market rank of a pick on a date: slot price when the slot is known (from March of its year), else next-year price by time to the draft."""
        out = np.full(len(a), np.nan); yrs = a.out.to_numpy() - (pd.to_datetime(np.asarray(day)) - pd.DatetimeIndex(a.day)).days / 365.25; dd = pd.to_datetime(np.asarray(day)); s = a.pick_season.to_numpy(); known = (dd.year == s) & (dd.month >= 3) | a.cls.eq('rookie').to_numpy(); sl = a.slot_any.to_numpy(); q = a.pick_round.to_numpy()
        for key, f_ in (('superflex', True), ('oneqb', False)):
            t = T[key]
            for y in (2019, 2020, 2021, 2022):
                for per, lo, hi in (('Jan to Mar', 28 / 365, 9), ('last 4 weeks before the NFL Draft', -.005, 28 / 365), ('after the NFL Draft', -9, -.005)):
                    k = pk & (a.sf.to_numpy() == f_) & known & (s == y) & (yrs > lo) & (yrs <= hi) & ~np.isnan(q); v = np.array(t[f'{min(y, 2021)}|{per}']['rank']); j = ((np.nan_to_num(q, nan=1) - 1) * 12 + np.nan_to_num(sl, nan=6.5)); out[k] = np.interp(j[k], np.arange(1, 49), v)
            for r in (1, 2, 3, 4): k = pk & (a.sf.to_numpy() == f_) & ~known & (q == r); out[k] = np.interp(yrs[k] * 12, MONTHS, t[f'next|{r}']['rank'])
        return np.where(pk & np.isnan(out), 300., out)
    a['v0'] = np.where(pk, dp(pick_rank(a.day)), np.where(a.snap.isna(), np.nan, np.where(a.r >= 419, 0., dp(a.r)))); a['r0'] = np.where(pk, pick_rank(a.day), a.r)
    prev = c.snap_near(a.day - pd.Timedelta(days=56), 'one'); a['vprev'] = np.where(pk, np.nan, player_value(prev, a.pid, a.sf)[0])
    for h, days in H.items():
        t = a.day + pd.Timedelta(days=days); s = c.snap_near(t, 'one'); done = pk & (t >= a.rday).fillna(False).to_numpy(); who = np.where(pk, np.where(done, a.rid, None), a.pid); v, r = player_value(s, who, a.sf); q = pick_rank(t)
        cl = np.zeros(len(a)); un = pk & a.rday.isna().to_numpy() & (t.dt.year >= a.pick_season).to_numpy() & (t >= pd.to_datetime(a.pick_season.map(lambda y: c.DRAFT_DAY.get(int(y), '2030-01-01') if y == y else '2030-01-01')) + pd.Timedelta(days=14)).to_numpy()
        for (y, rd, f_, sn), g in a[un].assign(sn=s[un].to_numpy()).groupby(['pick_season', 'pick_round', 'sf', 'sn']):
            L = lists.get(int(y), {}).get(f_, [])[int(rd - 1) * 12:int(rd) * 12]; cl[a.index.get_indexer(g.index)] = player_value([sn] * len(L), L, np.full(len(L), f_))[0].sum() / 12 if L else 0.
        a[f'v{h}'] = np.where(pk, np.where(done, v, np.where(un, cl, dp(q))), v)
    pt = points_table(); g = pt.sort_values('gameday'); gs = np.where(pk, a.rgsis, a.gsis_id); L = {k: (x.gameday.to_numpy(), np.vstack([np.zeros(3), x[['ppr', 'pprTep', 'halfTep']].clip(lower=0).cumsum().to_numpy()])) for k, x in g.groupby('gsis_id')}
    for h in (12, 24):
        lo, hi = a.day.to_numpy(), (a.day + pd.Timedelta(days=H[h])).to_numpy(); P = np.zeros((len(a), 3))
        for i, k in enumerate(gs):
            z = L.get(k) if isinstance(k, str) else None
            if z: P[i] = z[1][np.searchsorted(z[0], hi[i], side='right')] - z[1][np.searchsorted(z[0], lo[i], side='right')]
        a[f'own{h}'] = np.where(a.tep, P[:, 1], P[:, 0]); a[f'half{h}'] = P[:, 2]
        unknown = pk & a.rday.isna().to_numpy(); a.loc[unknown, [f'own{h}', f'half{h}']] = np.nan
    a.to_parquet(c.TMP / 'outcomes.parquet'); res = a[fu]; print('future picks resolved', res.rid.notna().mean().round(3), 'sure share', (res.slot_sure >= .75).mean().round(3)); print(a.groupby('cls')[['v0', 'v1', 'v6', 'v12', 'v24', 'own24', 'half24']].mean().round(0).to_string())
    chk = a[fu & a.slot_f.notna().to_numpy() & a.strength.notna().to_numpy() & a.month.isin([1, 2, 9, 10, 11]).to_numpy()]; print('recovered slot v final standing of the original owner, spearman', chk[['slot_f', 'strength']].corr('spearman').iloc[0, 1].round(3), len(chk))
    c.save('resolve.json', {'_meta': {'label': 'REAL', 'what': 'recovering the slot of a traded future pick from who drafted where'}, 'leagueDrafts': nl, 'agreement': agree, 'futurePicksResolved': float(res.rid.notna().mean()), 'spearmanSlotVsStanding': float(chk[['slot_f', 'strength']].corr('spearman').iloc[0, 1])})


if __name__ == '__main__':
    main()
