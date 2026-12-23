"""One row per team-season: results, roster strength, line-up habits and activity. Written to $FFCC_BEHAVIOUR_TMP/ts_<year>.parquet (never committed)."""
from core import *
KICK = {2019: ('2019-09-05', '2019-12-03'), 2020: ('2020-09-10', '2020-12-09')}      # first kickoff, end of week 13


def activity(year):
    t = r._load('transactions'); t = t[t.year.eq(year)].copy(); t['fr'] = pd.to_numeric(t.franchise_id, errors='coerce'); t['d'] = t.timestamp.dt.tz_localize(None); a, b = map(pd.Timestamp, KICK[year])
    t = t[t.fr.notna() & (t.d > pd.Timestamp(f'{year}-02-05')) & (t.d < b)]; t['ins'] = t.d >= a; add = t[t.type.isin(['BBID_WAIVER', 'FREE_AGENT']) & t.type_desc.eq('added')]; tr = t[t.type.eq('TRADE') & t.type_desc.eq('traded_away')]
    k = ['league_id', 'fr']; o = pd.DataFrame({'adds_season': add[add.ins].groupby(k).size(), 'adds_pre': add[~add.ins].groupby(k).size(), 'bid_spent': add[add.ins].groupby(k).bbid_spent.sum(), 'bids_won': add[add.ins & add.type.eq('BBID_WAIVER')].groupby(k).size()})
    w = add[add.ins].assign(w=((add.d[add.ins] - a).dt.days // 7)); o['weeks_with_add'] = w.groupby(k).w.nunique()
    both = pd.concat([tr.assign(who=tr.fr), tr.assign(who=pd.to_numeric(tr.trade_partner, errors='coerce'))]).drop_duplicates(['league_id', 'timestamp', 'who'])
    o = o.join(both[both.ins].groupby(['league_id', 'who']).size().rename('trades_season').rename_axis(k), how='outer').join(both[~both.ins].groupby(['league_id', 'who']).size().rename('trades_pre').rename_axis(k), how='outer')
    lgs = set(t.league_id); return o.fillna(0), lgs


def build(year):
    tw = pd.read_parquet(f'{TMP}/tw_{year}.parquet'); A = tw.A.to_numpy().reshape(-1, WEEKS, TEAMS); ap = allplay(A.reshape(-1, TEAMS), A.reshape(-1, TEAMS)); tw['ap'] = ap.reshape(-1); tw['rel'] = (A - A.mean(2, keepdims=True)).reshape(-1)
    k = ['lg', 'fr']; g = tw.groupby(k); ts = g.agg(ap=('ap', 'mean'), pf=('rel', 'mean'), A=('A', 'mean'), H=('H', 'mean'), dnp=('dnp', 'sum'), holes=('dnp_known', 'sum'), nfri=('nfri', 'mean'), nhole=('nhole', 'mean'), **({c: (c, 'mean') for c in ('fri', 'sun', 'hole', 'EA', 'EF')} if year == 2020 else {}))
    for h, s in (('odd', tw.week % 2 == 1), ('even', tw.week % 2 == 0)):
        q = tw[s].groupby(k); ts['ap_' + h] = q.ap.mean(); ts['H_' + h] = q.H.mean(); ts['eff_' + h] = q.A.sum() / q.H.sum(); ts['holes_' + h] = q.dnp_known.sum(); ts['ngap_' + h] = q.nfri.mean() - q.A.mean()
        if year == 2020: ts['paper_' + h] = q.EF.mean() - q.EA.mean(); ts['EF_' + h] = q.EF.mean(); ts['cgap_' + h] = q.fri.mean() - q.A.mean()
    for w in (3, 6, 9): ts[f'ap_to{w}'] = tw[tw.week <= w].groupby(k).ap.mean(); ts[f'ap_after{w}'] = tw[tw.week > w].groupby(k).ap.mean()
    ts['eff'] = ts.A / ts.H; ts['ngap'] = ts.nfri - ts.A
    pw = pd.read_parquet(f'{TMP}/pw_{year}.parquet', columns=['lg', 'week', 'fr', 'pos', 'pv', 'pid']); pw = pw[pw.week.eq(1)].reset_index(drop=True); off, key = offsets(pw); lo, hi, T = rule_arrays(key.lg.to_numpy(), pd.read_parquet(f'{TMP}/rules_{year}.parquet'))
    v = pw.pv.to_numpy(); ok = pw.pos.to_numpy() != 4; key['pre'] = seg_sum(off, v, lineup(off, pw.pos.to_numpy(), v, ok, ~ok & False, lo, hi, T)); ts = ts.join(key.set_index(k).pre)
    s = r._load('standings'); s = s[s.year.eq(year)].assign(fr=lambda d: d.franchise_id.astype(int)).rename(columns={'league_id': 'lg'}).set_index(k); ts = ts.join(s[['h2h_wins', 'h2h_ties', 'potential_points']])
    ts['nm'] = s.franchise_name.str.lower().str.replace(r'[^a-z0-9]', '', regex=True).reindex(ts.index)          # only to detect a changed name, stays in the temporary folder
    act, lgs = activity(year); act.index.names = k; act.index = act.index.set_levels(act.index.levels[1].astype(int), level=1); ts = ts.join(act); c = act.columns; ts.loc[ts.index.get_level_values(0).isin(lgs), c] = ts.loc[ts.index.get_level_values(0).isin(lgs), c].fillna(0)
    b = ts.groupby(level=0); ts['rk_ap'] = b.ap.rank(ascending=False, method='first'); ts['rec'] = ts.h2h_wins + .5 * ts.h2h_ties + ts.pf / 1e4; ts['rk_rec'] = b.rec.rank(ascending=False, method='first'); ts['rk_pot'] = b.H.rank(ascending=False, method='first')
    for c in ('pre', 'H', 'EF', 'A'):
        if c in ts: ts[c + '_z'] = ts[c] - b[c].transform('mean')
    i = league_info(year); lg = ts.index.get_level_values(0); ts['sf'], ts['cluster'], ts['rs'] = i.sf.reindex(lg).to_numpy(), i.cluster.reindex(lg).to_numpy(), i.roster_size.reindex(lg).to_numpy()
    ts.to_parquet(f'{TMP}/ts_{year}.parquet'); return ts


if __name__ == '__main__':
    for y in (2019, 2020): t = build(y); print(y, len(t), t[['ap', 'h2h_wins', 'eff', 'holes', 'pre', 'adds_season', 'adds_pre', 'trades_season', 'trades_pre', 'bid_spent']].describe(percentiles=[.1, .5, .9]).round(2).loc[['mean', '10%', '50%', '90%']].to_string())
