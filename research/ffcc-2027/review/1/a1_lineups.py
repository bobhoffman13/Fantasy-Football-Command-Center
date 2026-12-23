"""Claims R2-1 to R2-4 and A (idle starters). Own route: no inferred league rules, no rank-to-points curve.
The experts may only re-order players INSIDE each position; the number of starters per position is what the manager used, so every line-up is legal."""
from lib1 import *
W = 13
L = pd.concat([pd.read_parquet(x).assign(year=int(x.split('year=')[1][:4])) for x in glob.glob(f'{M}/league/year=*/*.parquet')]); L['league_id'] = L.league_id.astype(int)
def load(y):
    ok = set(L[(L.year == y) & (L.franchise_count == 12) & (L.best_ball != True)].league_id)
    d = pd.concat([pd.read_parquet(x, columns=['league_id', 'franchise_id', 'week', 'starter_status', 'should_start', 'player_score', 'player_id', 'pos']) for x in glob.glob(f'{M}/starters/year={y}/*.parquet')])
    d['lg'] = d.league_id.astype(int); d = d[d.lg.isin(ok) & (d.week.astype(int) <= W)]
    d = pd.DataFrame({'lg': d.lg.astype('int32'), 'fr': d.franchise_id.astype(int).astype('int16'), 'week': d.week.astype(int).astype('int8'), 'pid': d.player_id.astype(str), 'pos': d.pos, 'st': d.starter_status.eq('starter'), 'best': d.should_start.eq(1), 'score': pd.to_numeric(d.player_score, errors='coerce').astype('float32')})
    d = d.drop_duplicates(['lg', 'fr', 'week', 'pid']); n = d.groupby(['lg', 'week']).fr.nunique().unstack(); good = n.index[(n == 12).all(axis=1) & n.notna().all(axis=1) & (n.shape[1] == W)]
    return d[d.lg.isin(good)].reset_index(drop=True)
I = ids().dropna(subset=['mfl_id']).drop_duplicates('mfl_id').set_index('mfl_id')
def avail(y):
    r = pd.read_parquet(f'{D}/nflverse/roster_weekly_{y}.parquet', columns=['gsis_id', 'week', 'team', 'status', 'game_type']); r = r[(r.game_type == 'REG') & r.gsis_id.notna()].drop_duplicates(['gsis_id', 'week'], keep='last'); r['team'] = r.team.replace(FIX)
    i = pd.read_parquet(f'{D}/nflverse/injuries_{y}.parquet', columns=['gsis_id', 'week', 'report_status', 'game_type']); i = i[i.game_type == 'REG'].drop_duplicates(['gsis_id', 'week'], keep='last'); r = r.merge(i[['gsis_id', 'week', 'report_status']], on=['gsis_id', 'week'], how='left')
    g = games(); g = g[g.season == y]; t = pd.concat([g[['week', 'gameday', c]].rename(columns={c: 'team'}) for c in ('home_team', 'away_team')]); r = r.merge(t, on=['week', 'team'], how='left')
    r['known_out'] = r.gameday.isna() | r.report_status.isin(['Out', 'Doubtful']) | ~r.status.isin(['ACT', 'INA', 'DEV']); r['ina'] = r.status.eq('INA'); return r[['gsis_id', 'week', 'known_out', 'ina', 'gameday']]
def allplay(A, X):                                      # A, X: [league-week, 12]
    w = (X[:, :, None] > A[:, None, :] + 1e-6) + .5 * (np.abs(X[:, :, None] - A[:, None, :]) <= 1e-6); w[:, range(12), range(12)] = 0; return w.sum(2) / 11
def summary(tw, col):
    tw = tw.sort_values(['lg', 'week', 'fr']); A, X = tw.A.to_numpy().reshape(-1, 12), tw[col].to_numpy().reshape(-1, 12); w = (allplay(A, X) - allplay(A, A)).mean(1).reshape(-1, W) * 14; p = (X - A).mean(1).reshape(-1, W); n = len(p); rng = np.random.default_rng(1); o = {}
    for nm, m in (('points', p), ('wins14', w)):
        b = np.array([m[rng.integers(0, n, n)][:, rng.integers(0, W, W)].mean() for _ in range(800)]); g = stats.t.ppf(.975, W - 1) / 1.96 * np.sqrt(W / (W - 1)); lo, hi = np.percentile(b, [2.5, 97.5]); o[nm] = [m.mean(), m.mean() - (m.mean() - lo) * g, m.mean() + (hi - m.mean()) * g]
    o['weeks_positive'] = int((p.mean(0) > 0).sum()); return o
if __name__ == '__main__':
    R = {}
    for y in (2019, 2020):
        d = load(y); d['gsis'] = d.pid.map(I.gsis_id); d['fp'] = d.pid.map(I.fantasypros_id); d = d.merge(avail(y).rename(columns={'gsis_id': 'gsis'}), on=['gsis', 'week'], how='left')
        d['known_out'] = np.where(d.known_out.isna(), d.gsis.notna(), d.known_out).astype(bool); d['ina'] = d.ina.fillna(False).astype(bool); d['pts'] = d.score.fillna(0); played = d.score.notna(); d.loc[played & d.known_out & d.gameday.isna(), 'known_out'] = False
        # audit number: last week's starters, this week
        s = d[d.st & d.pos.isin(SK + ['PK'])][['lg', 'fr', 'week', 'pid']]; prev = s.assign(week=(s.week + 1).astype('int8')); prev = prev[prev.week <= W].merge(d[['lg', 'fr', 'week', 'pid', 'score', 'gameday']].rename(columns={'score': 'sc'}), on=['lg', 'fr', 'week', 'pid'], how='left'); own = prev.sc.notna() | prev.gameday.notna()
        allsc = d.dropna(subset=['score']).drop_duplicates(['week', 'pid', 'lg'])[['lg', 'week', 'pid', 'score']]; k = prev.assign(idle=prev.sc.isna(), p=prev.sc.fillna(0)).groupby(['lg', 'fr', 'week']).agg(idle=('idle', 'sum'), old=('p', 'sum')); act = d[d.st].groupby(['lg', 'fr', 'week']).pts.sum(); k['A'] = act.reindex(k.index).fillna(0)
        R[f'audit_{y}'] = {'team_weeks': len(k), 'share_with_idle_starter': float((k.idle > 0).mean()), 'loss_if_left_alone': float((k.A - k.old).mean())}
        x = d[d.pos.isin(SK)].copy()
        if y == 2020:
            e = pages(['weekly-qb', 'weekly-rb', 'weekly-wr', 'weekly-te', 'weekly-offense'], ['wp']); g = games(); g = g[g.season == 2020]; sun = g[g.gameday.dt.dayofweek == 6].groupby('week').gameday.min(); out = []
            for w in range(1, W + 1):
                z = e[(e.day < sun[w]) & (e.day >= sun[w] - pd.Timedelta(days=4))]; z = z[z.day == z.day.max()].sort_values('ecr').drop_duplicates('id'); z['rk'] = z.groupby('pos').cumcount() + 1; out.append(z.assign(week=np.int8(w))[['week', 'id', 'rk', 'day']])
            e = pd.concat(out).rename(columns={'id': 'fp', 'day': 'snap'}); R['snapshots_2020'] = {int(k_): str(v.date()) + ' ' + v.day_name()[:3] for k_, v in e.groupby('week').snap.first().items()}
            x = x.merge(e, on=['week', 'fp'], how='left'); snap = x.week.map(e.groupby('week').snap.first()); lock = (x.gameday <= snap).fillna(False)
            for nm, dead in (('experts_inside_position', x.known_out), ('plus_inactives', x.known_out | x.ina)):
                k = x.rk.fillna(900) - .5 * x.st; k = k.where(~dead, 5000 - 10 * x.st)                     # a manager's own absent starter is the last resort
                k = np.where(lock & x.st, -1e4, np.where(lock, 1e5, k)); x['k'] = k; o = x.k.groupby([x.lg, x.fr, x.week, x.pos]).rank(method='first'); n = x.st.groupby([x.lg, x.fr, x.week, x.pos]).transform('sum'); x[nm] = o <= n
            x['hole'] = (x.st & x.known_out); x['hole2'] = x.st & (x.known_out | x.ina); q = x.groupby(['lg', 'fr', 'week']); t = pd.DataFrame({'A': d[d.st].groupby(['lg', 'fr', 'week']).pts.sum()}).reindex(d.groupby(['lg', 'fr', 'week']).size().index, fill_value=0); sk = (x.pts * x.st).groupby([x.lg, x.fr, x.week]).sum()
            for nm in ('experts_inside_position', 'plus_inactives'): t[nm] = t.A - sk + (x.pts * x[nm]).groupby([x.lg, x.fr, x.week]).sum(); t['chg_' + nm] = (x[nm] & ~x.st).groupby([x.lg, x.fr, x.week]).sum()
            t['H'] = (d.pts * d.best).groupby([d.lg, d.fr, d.week]).sum(); t['hole'], t['hole2'] = q.hole.sum(), q.hole2.sum(); t = t.fillna(0).reset_index(); R['team_weeks_2020'] = len(t); R['leagues_2020'] = int(t.lg.nunique())
            t['only_holes'] = np.where(t.hole > 0, t.experts_inside_position, t.A); t['only_holes_ina'] = np.where(t.hole2 > 0, t.plus_inactives, t.A)
            for c in ('experts_inside_position', 'plus_inactives', 'only_holes', 'only_holes_ina', 'H'): R[c] = summary(t, c)
            R['share_with_known_hole'] = float((t.hole > 0).mean()); R['no_hole_points'] = float((t.experts_inside_position - t.A)[t.hole == 0].mean()); R['hole_points'] = float((t.experts_inside_position - t.A)[t.hole > 0].mean()); R['changes_per_week'] = float(t.chg_experts_inside_position.mean())
            by = (t.experts_inside_position - t.A).groupby(t.week).mean(); R['by_week'] = by.round(2).to_dict()
        else: t = pd.DataFrame({'A': d[d.st].groupby(['lg', 'fr', 'week']).pts.sum().reindex(d.groupby(['lg', 'fr', 'week']).size().index, fill_value=0), 'H': (d.pts * d.best).groupby([d.lg, d.fr, d.week]).sum()}).fillna(0).reset_index()
        t.to_parquet(f'{TMP}/tw_{y}.parquet'); x[x.week == 1][['lg', 'fr', 'pid', 'fp', 'gsis', 'pos', 'st']].to_parquet(f'{TMP}/w1_{y}.parquet'); del d, x
    save('a1_lineups', R)
