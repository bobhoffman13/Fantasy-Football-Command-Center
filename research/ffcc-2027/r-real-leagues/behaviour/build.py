"""Step 1: attach to every player-week what was knowable, build the line-ups to compare, write team-week tables to $FFCC_BEHAVIOUR_TMP.

Snapshot time (2020): the weekly consensus was scraped on Thursday and committed on Friday 02:07 New York time (weeks with a Thursday game); for
week 6 Saturday 22:12. So Thursday games may already have been over: their players are LOCKED to what the manager did (main version).
Known on Sunday morning ('fri'): final injury report (Out, Doubtful), reserve lists, byes. 90 minutes before kickoff ('sun'): inactives too.
Rank -> points is learned on 2021 to 2025 only, in each league's own scoring.
"""
import sys
from core import *


def nfl_week(year):
    """gsis_id, week -> team, status, final designation, game date. Bye weeks keep the last known team."""
    ro = pd.read_parquet(f'{f.DATA}/nflverse/roster_weekly_{year}.parquet', columns=['gsis_id', 'week', 'team', 'status', 'game_type', 'position'])
    ro = ro[ro.game_type.eq('REG') & ro.position.isin(['QB', 'RB', 'WR', 'TE', 'FB', 'K']) & ro.gsis_id.notna()].drop_duplicates(['gsis_id', 'week'], keep='last')
    ro['team'] = ro.team.replace(FIX)
    ids = ro.gsis_id.unique(); weeks = range(1, int(ro.week.max()) + 1)
    x = ro.set_index(['gsis_id', 'week']).reindex(pd.MultiIndex.from_product([ids, weeks], names=['gsis_id', 'week']))
    x['team'] = x.groupby(level=0).team.ffill(); x['team'] = x.groupby(level=0).team.bfill(); x = x.reset_index()
    inj = pd.read_parquet(f'{f.DATA}/nflverse/injuries_{year}.parquet'); inj = inj[inj.game_type.eq('REG')].drop_duplicates(['gsis_id', 'week'], keep='last')
    x = x.merge(inj[['gsis_id', 'week', 'report_status']], on=['gsis_id', 'week'], how='left')
    g = f.games(); g = g[(g.season == year) & (g.game_type == 'REG')]
    t = pd.concat([g[['week', 'gameday', c]].rename(columns={c: 'team'}) for c in ('home_team', 'away_team')]); t['team'] = t.team.replace(FIX)
    x = x.merge(t, on=['week', 'team'], how='left')
    x['week'] = x.week.astype('int8')
    return x[['gsis_id', 'week', 'team', 'status', 'report_status', 'gameday']]


def points(first, last):
    p = f.player_weeks(first, last, f.PPR)[['gsis_id', 'season', 'week', 'position']].copy(); raw = f.player_weeks(first, last, f.PPR)
    for c, s in SCORING.items(): p[c] = f.score(raw, s)
    return p


def rank_curves(first=2021, last=2025):
    """cluster -> page position -> expected points by weekly consensus rank, for players not ruled out by Sunday morning (a later absence counts as 0)."""
    w = weekly_pages(first, last); w['gsis_id'] = w.fp_id.map(f.fp_to_gsis()); w = w.dropna(subset=['gsis_id'])
    k = pd.concat([nfl_week(y).assign(season=y) for y in range(first, last + 1)]); w = w.merge(k, on=['season', 'week', 'gsis_id'], how='inner')
    w = w.merge(points(first, last).drop(columns='position'), on=['season', 'week', 'gsis_id'], how='left')
    out = w.gameday.isna() | w.report_status.isin(['Out', 'Doubtful']) | (w.status.isin(OUT_STATUS) & w['std'].isna())
    w = w[~out]; top = {'QB': 40, 'RB': 75, 'WR': 100, 'TE': 45}; res, chk = {}, {}
    for c in SCORING:
        res[c] = {}
        for p in POS[:4]:
            z = w[w.pg.eq(p) & w.prank.le(top[p])]; res[c][p] = curve(z.prank, z[c].fillna(0)); chk[f'{c}_{p}'] = [round(float(res[c][p][i - 1]), 1) for i in (1, 6, 12, 18, 24, 30, 36)]
    return res, chk


def preseason(year):
    """fp/gsis -> (pos, positional rank) in full PPR just before week 1."""
    if year == 2019:                      # file made by e-models/season/extract_archive_2019.py
        a = pd.read_parquet('/tmp/season/archive2019.parquet'); a = a[a.page.eq('ppr-cheatsheets') & a.date.eq(a[a.page.eq('ppr-cheatsheets') & (a.date <= '2019-09-05')].date.max())]
        a = a[a.pos.isin(POS[:4])].dropna(subset=['gsis_id']).sort_values('ecr')
    else:
        import duckdb
        a = duckdb.connect().sql(f"select id fp_id, pos, ecr, scrape_date from '{f.DATA}/dp/db_fpecr.parquet' where page_type='redraft-offense' and ecr_type='rp' and scrape_date between '2020-08-25' and '2020-09-10'").df()
        a = a[a.scrape_date.eq(a.scrape_date.max()) & a.pos.isin(POS[:4])].sort_values('ecr'); a['gsis_id'] = a.fp_id.map(f.fp_to_gsis()); a = a.dropna(subset=['gsis_id'])
    a = a.drop_duplicates('gsis_id'); a['pr'] = a.groupby('pos').cumcount() + 1
    return a.set_index('gsis_id')[['pos', 'pr']]


def naive(year, cur, k=5):
    """No experts during the season: preseason rank as a prior worth 5 games, then the player's own average. Known before week w."""
    p = points(year, year); pre = preseason(year); deep = {'QB': 40, 'RB': 80, 'WR': 100, 'TE': 45}; rows = []
    ids = sorted(set(p.gsis_id) | set(pre.index)); pos = p.drop_duplicates('gsis_id').set_index('gsis_id').position
    for c in SCORING:
        m = p.pivot_table(index='gsis_id', columns='week', values=c).reindex(index=ids, columns=range(1, 19))
        pp = pd.Series({i: (pre.pos[i] if i in pre.index else pos.get(i, 'WR')) for i in ids}); rk = pd.Series({i: min(int(pre.pr[i]), 150) if i in pre.index else deep.get(pp[i], 100) for i in ids})
        prior = np.array([cur[c][pp[i]][rk[i] - 1] for i in ids]); v = m.to_numpy(); n = np.cumsum(~np.isnan(v), 1); s = np.cumsum(np.nan_to_num(v), 1)
        for w in range(1, WEEKS + 1):
            a, b = (np.zeros(len(ids)), np.zeros(len(ids))) if w == 1 else (s[:, w - 2], n[:, w - 2])
            rows.append(pd.DataFrame({'gsis': ids, 'week': np.int8(w), 'cluster': c, 'nv': (k * prior + a) / (k + b), 'pv': prior}))
    return pd.concat(rows, ignore_index=True)


def main():
    cur, chk = rank_curves(); meta = {'curves_points_at_rank_1_6_12_18_24_30_36': chk}
    ids = r._ids().assign(pid=lambda d: pd.to_numeric(d.mfl_id, errors='coerce')).dropna(subset=['pid']); ids['pid'] = ids.pid.astype(int); ids = ids.drop_duplicates('pid').set_index('pid')
    wp = weekly_pages(2020, 2020)
    for y in (2019, 2020):
        d = pd.read_parquet(f'{TMP}/lu_{y}.parquet') if '--cached' in sys.argv else lineups(y); info = league_info(y)
        q = infer_rules(d, info); q.to_parquet(f'{TMP}/rules_{y}.parquet')
        d['cluster'] = d.lg.map(info.cluster).astype('category'); d['gsis'] = d.pid.map(ids.gsis_id); d['fp'] = d.pid.map(ids.fp_id); idpos = d.pid.map(ids.pos)
        d = d.merge(nfl_week(y).rename(columns={'gsis_id': 'gsis'}), on=['gsis', 'week'], how='left')
        played = d.score.notna().to_numpy(); bye = (d.gsis.notna() & d.gameday.isna() & d.team.notna()).to_numpy()
        res = (d.status.isin(OUT_STATUS) & ~played).to_numpy(); od = (d.report_status.isin(['Out', 'Doubtful']) & ~played).to_numpy()
        odp = (d.report_status.isin(['Out', 'Doubtful'])).to_numpy(); noteam = (d.gsis.notna() & d.team.isna() & ~played).to_numpy()
        d['kout'] = bye | res | odp | noteam                    # knowable on Sunday morning; a Doubtful player counts as out even if he then played
        d['ina'] = d.kout | d.status.eq('INA').to_numpy()                          # plus the official inactives, 90 minutes before each kickoff
        d['why'] = np.select([played, bye & ~played, res | noteam, od, d.status.eq('INA').to_numpy()], ['played', 'bye', 'reserve or cut', 'out or doubtful', 'inactive on the day'], 'active, no snap or unknown')
        nv = naive(y, cur); d = d.merge(nv, on=['gsis', 'week', 'cluster'], how='left'); d[['nv', 'pv']] = d[['nv', 'pv']].fillna(.2)
        d['E'], d['rank'], d['locked'] = np.nan, np.nan, False
        if y == 2020:
            z = wp[wp.week <= WEEKS][['week', 'fp_id', 'pg', 'prank', 'snap']]; snaps = z.groupby('week').snap.first(); best = None
            for c in SCORING: z[c] = [cur[c][p][min(k, 150) - 1] for p, k in zip(z.pg, z.prank)]
            z = z.sort_values('std', ascending=False).drop_duplicates(['week', 'fp_id'])
            d = d.drop(columns=['E', 'rank']).merge(z.rename(columns={'fp_id': 'fp', 'prank': 'rank'}).drop(columns=['snap', 'pg']), on=['week', 'fp'], how='left')
            d['E'] = np.select([d.cluster.eq(c) for c in SCORING], [d[c] for c in SCORING], np.nan); d = d.drop(columns=list(SCORING))
            d['locked'] = (d.gameday <= d.week.map(snaps)).fillna(False).to_numpy()
        d = d.sort_values(['lg', 'week', 'fr', 'pos', 'pid'], kind='stable').reset_index(drop=True)
        off, tw = offsets(d); lo, hi, T = rule_arrays(tw.lg.to_numpy(), q); pos = d.pos.to_numpy(); sc = np.nan_to_num(d.score.to_numpy(float)); st = d.started.to_numpy(); pk = pos == 4
        played = d.score.notna().to_numpy(); kout, ina, lock = d.kout.to_numpy(), d.ina.to_numpy(), d.locked.to_numpy(); tie = .01 * st
        tw['A'], tw['H'] = seg_sum(off, sc, st), seg_sum(off, sc, d.best.to_numpy()); reb = seg_sum(off, sc, lineup(off, pos, sc, np.ones(len(d), bool), np.zeros(len(d), bool), lo, hi, T, False))
        tw['T'], tw['nst'] = T, seg_sum(off, np.ones(len(d)), st); tw['cluster'] = tw.lg.map(info.cluster); tw['sf'] = tw.lg.map(info.sf); tw['rs'] = tw.lg.map(info.roster_size)
        meta[str(y)] = {'leagues': int(tw.lg.nunique()), 'team_weeks': len(tw), 'rebuilt_best_equals_archive': float((np.abs(reb - tw.H) < .011).mean()), 'rebuilt_lower_when_different': float((reb < tw.H)[np.abs(reb - tw.H) >= .011].mean()),
                        'mean_abs_difference_all': float(np.abs(reb - tw.H).mean()), 'line_up_size_as_required': float((tw.nst == T).mean()), 'position_differs_from_id_file': float((idpos.map(PC) != d.pos).mean()) if len(idpos) == len(d) else None}
        def var(name, val, avail, forced, keep=False):
            m = lineup(off, pos, np.asarray(val, float) + tie, avail | forced, forced, lo, hi, T); tw[name] = seg_sum(off, sc, m); tw[name + '_n'] = seg_sum(off, np.ones(len(d)), m & ~st)
            if keep: d['pick_' + name] = m
            return m
        none = pk & st; ok = ~pk; lk = none | (lock & st); fre = ok & ~lock
        if y == 2020:
            E = d.E.fillna(.2).to_numpy(); Eo = np.where(kout, 0, E)
            var('thu', E, fre & ~d.gameday.isna().to_numpy(), lk); m = var('fri', E, fre & ~kout, lk, True); var('sun', E, fre & ~ina, lk); var('free', E, ok & ~kout, none)
            tw['EA'], tw['EF'] = seg_sum(off, Eo, st), seg_sum(off, Eo, m)
            m = var('hole', E, fre & ~kout, (st & ~kout) | lk); tw['EH'] = seg_sum(off, Eo, m); var('holed', E, fre & ~ina, (st & ~ina) | lk)
            ran = st & played; tw['unranked_started'] = seg_sum(off, np.ones(len(d)), st & d.E.isna().to_numpy() & ~kout & ~pk)
        N = d.nv.to_numpy(); var('nfri', N, ok & ~kout, none); var('nhole', N, ok & ~kout, (st & ~kout) | none); var('pre', d.pv.to_numpy(), ok & ~kout, none)
        mis = st & ~played & ~pk
        tw['dnp'], tw['dnp_known'] = seg_sum(off, np.ones(len(d)), mis), seg_sum(off, np.ones(len(d)), mis & kout); tw['empty'] = np.clip(T - tw.nst, 0, None)
        meta[str(y)]['started_did_not_play'] = d.loc[mis, 'why'].value_counts(normalize=False).to_dict(); meta[str(y)]['starts'] = int((st & ~pk).sum())
        meta[str(y)]['started_unmatched_id'] = float(d.gsis[st & ~pk].isna().mean())
        d.drop(columns=['fp', 'status', 'report_status', 'gameday', 'cluster']).to_parquet(f'{TMP}/pw_{y}.parquet'); tw.to_parquet(f'{TMP}/tw_{y}.parquet')
        print(y, json.dumps(meta[str(y)], default=str)); print(tw.drop(columns=['lg', 'week', 'fr']).mean(numeric_only=True).round(3).to_dict())
    print(chk); save('build_check', {'_meta': {'evidence': 'REAL', 'what': 'data checks behind every other result'}, **meta})


if __name__ == '__main__': main()
