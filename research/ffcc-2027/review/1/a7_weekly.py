"""Claim 5: own line-up simulation. Sunday lists straight from git (commit time = proof of knowledge), Thursday lists from the archive, rosters drawn with own code.
Only the authors' model forecasts (ens_inj, xfp, ridge_inj) are taken from their cache, because they are what is being judged."""
from lib1 import *
import subprocess, io
R = {}; repo = f'{D}/repos/dpdata'; g = games(); PN = pd.read_parquet('/tmp/weekly/preds.parquet', columns=['season', 'week', 'gsis_id', 'pos', 'kick', 'pts', 'played', 'ens_inj', 'xfp', 'ridge_inj', 'gbm_inj', 'savg']); PN = PN[PN.season >= 2021]
pth = subprocess.run(['git', '-C', repo, 'log', '--format=%H|%aI|%cI', '--', 'files/fp_latest_weekly.csv'], capture_output=True, text=True).stdout.split(); log = pd.DataFrame([x.split('|') for x in pth], columns=['h', 'a', 'c']); log['a'], log['c'] = pd.to_datetime(log.a, utc=True), pd.to_datetime(log.c, utc=True); R['commits'] = {'n': len(log), 'author date differs from commit date by more than 5 minutes': int(((log.c - log.a).abs() > pd.Timedelta('5min')).sum())}
main = PN.assign(k=pd.to_datetime(PN.kick, utc=True)); main['ny'] = main.k.dt.tz_convert('America/New_York'); s = main[(main.ny.dt.dayofweek == 6) & (main.ny.dt.hour >= 12)].groupby(['season', 'week']).k.min(); m2 = main.groupby(['season', 'week']).k.agg(lambda v: v.value_counts().index[0])
i = ids().dropna(subset=['fantasypros_id', 'gsis_id']).drop_duplicates('fantasypros_id').set_index('fantasypros_id').gsis_id; rows, ages = [], []
for (y, w), k in s.items():
    c = log[(log.c <= k - pd.Timedelta('30min')) & (log.c >= k - pd.Timedelta('40h'))]
    if c.empty: continue
    c = c.sort_values('c').iloc[-1]; t = pd.read_csv(io.StringIO(subprocess.run(['git', '-C', repo, 'show', f'{c.h}:files/fp_latest_weekly.csv'], capture_output=True, text=True).stdout), dtype=str); ages.append((y, w, (k - c.c).total_seconds() / 3600))
    pc = [q for q in ('page_pos', 'page', 'pos', 'player_position_id') if q in t][0]; pp = t['pos'] if 'pos' in t else t.player_position_id; idc = 'fantasypros_id' if 'fantasypros_id' in t else 'player_id'; t = t[t[pc].str.upper().eq(pp.str.upper()) & pp.isin(SK)] if pc in ('page_pos', 'page') else t[pp.isin(SK)]
    rows.append(pd.DataFrame({'season': y, 'week': w, 'gsis_id': t[idc].map(i), 'es': pd.to_numeric(t.ecr, errors='coerce'), 'main': k}))
S = pd.concat(rows).dropna(subset=['gsis_id', 'es']).sort_values('es').drop_duplicates(['season', 'week', 'gsis_id']); A = pd.DataFrame(ages, columns=['season', 'week', 'h']); R['hours before the main kickoff'] = {'weeks': len(A), 'quantiles 0/25/50/75/100': [float(v) for v in A.h.quantile([0, .25, .5, .75, 1])], 'committed less than 90 minutes before (inactives known)': int((A.h < 1.5).sum())}
wk = pages([f'weekly-{p}' for p in ('qb', 'rb', 'wr', 'te')], ['wp']); ros = pages([f'redraft-{p}' for p in ('qb', 'rb', 'wr', 'te')], ['rp']); gg = g[g.season >= 2020].groupby(['season', 'week']).gameday.min(); T, Q = [], []
for (y, w), d0 in gg.items():
    th = d0 if d0.dayofweek == 3 else d0 - pd.Timedelta(days=(d0.dayofweek - 3) % 7); a = wk[(wk.day >= th - pd.Timedelta(days=1)) & (wk.day <= th + pd.Timedelta(days=1))]; b = ros[(ros.day <= th + pd.Timedelta(days=1)) & (ros.day >= th - pd.Timedelta(days=12))]
    if len(a): a = a[a.day == a.day.max()]; T.append(pd.DataFrame({'season': y, 'week': w, 'gsis_id': a.id.map(i), 'et': a.ecr.to_numpy()}))
    if len(b): b = b[b.day == b.day.max()]; Q.append(pd.DataFrame({'season': y, 'week': w, 'gsis_id': b.id.map(i), 'pos': b.pos.to_numpy(), 'r': b.ecr.to_numpy()}))
T = pd.concat(T).dropna().sort_values('et').drop_duplicates(['season', 'week', 'gsis_id']); Q = pd.concat(Q).dropna().sort_values('r').drop_duplicates(['season', 'week', 'gsis_id'])
p20 = points(2020, 2020); cur = T[T.season == 2020].merge(p20.rename(columns={'gsis': 'gsis_id'}), on=['season', 'week', 'gsis_id']); C = {p: np.polyfit(np.log(x.et + 3), x.pts, 1) for p, x in cur.groupby('pos')}      # rank to points: 2020 only, so never from a test season
X = PN.merge(S, on=['season', 'week', 'gsis_id'], how='outer').merge(T, on=['season', 'week', 'gsis_id'], how='left'); X['main'] = [s.get((a, b)) for a, b in zip(X.season, X.week)]; X = X[X.pos.isin(SK) & X.main.notna() & X[['season', 'week']].apply(tuple, axis=1).isin(set(zip(A.season, A.week)))]; X['k'] = pd.to_datetime(X.kick, utc=True); X = X[X.k >= X.main]; f = lambda c: [np.polyval(C[p], np.log(v + 3)) if v == v else -50. for p, v in zip(X.pos, X[c])]
X['sun'], X['thu'] = f('es'), f('et'); X['pl'] = X.played.fillna(False).astype(bool); X['pts0'] = np.where(X.pl, X.pts.fillna(0), 0.); ROS = {'QB': 3, 'RB': 7, 'WR': 8, 'TE': 3}; TAKE = {'QB': 1, 'RB': 2, 'WR': 3, 'TE': 1}; rng = np.random.default_rng(8)
def fill(px, y):                                            # columns are blocked by position; greedy is optimal because the slots are nested
    tot = np.zeros(len(px)); rest = []; c = 0
    for p in SK:
        b, v = px[:, c:c + ROS[p]], y[:, c:c + ROS[p]]; c += ROS[p]; o = np.argsort(-b, 1, kind='stable'); b, v = np.take_along_axis(b, o, 1), np.take_along_axis(v, o, 1); tot += np.where(b[:, :TAKE[p]] > -90, v[:, :TAKE[p]], 0).sum(1); rest.append((p, b[:, TAKE[p]:], v[:, TAKE[p]:]))
    b, v = np.hstack([z[1] for z in rest if z[0] != 'QB']), np.hstack([z[2] for z in rest if z[0] != 'QB']); o = np.argsort(-b, 1, kind='stable'); b, v = np.take_along_axis(b, o, 1), np.take_along_axis(v, o, 1); tot += np.where(b[:, :2] > -90, v[:, :2], 0).sum(1)
    q = [z for z in rest if z[0] == 'QB'][0]; b, v = np.hstack([b[:, 2:], q[1]]), np.hstack([v[:, 2:], q[2]]); o = b.argmax(1); r = np.arange(len(b)); return tot + np.where(b[r, o] > -90, v[r, o], 0)
SK_ = SK; out = []
for (y, w), x in X.groupby(['season', 'week']):
    q = Q[(Q.season == y) & (Q.week <= w)]
    if q.empty: continue
    q = q[q.week == q.week.max()]; x = x.reset_index(drop=True); loc = dict(zip(x.gsis_id, range(len(x)))); both = x.et.notna().sum() > 50; has = x.es.notna().to_numpy(); act = has & x.pl.to_numpy(); Y = x.pts0.to_numpy()
    for rep in range(8):
        cols = []
        for p in SK:
            z = q[q.pos == p]; o = z.gsis_id.to_numpy()[np.argsort(z.r.to_numpy() * np.exp(rng.normal(0, .25, len(z))))][:12 * ROS[p]]; o = np.array([loc.get(v, -1) for v in o]); o = np.r_[o, -np.ones(12 * ROS[p] - len(o), int)].reshape(ROS[p], 12); cols.append(np.array([rng.permutation(v) for v in o]))
        I_ = np.vstack(cols).T; pick = lambda sc, ok: np.where((I_ >= 0) & ok[I_], sc[I_], -99.); yy = np.where(I_ >= 0, Y[I_], 0.); L_ = {'sun': fill(pick(x['sun'].to_numpy(), act), yy)}
        for mdl in ('ens_inj', 'ridge_inj', 'gbm_inj', 'xfp', 'savg'): L_[mdl] = fill(pick(x[mdl].fillna(x['sun']).to_numpy(), act), yy)
        L_['half'] = fill(pick((.5 * x['ens_inj'].fillna(x['sun']) + .5 * x['sun']).to_numpy(), act), yy)
        if both: has_t = x.et.notna().to_numpy(); L_['sun0'] = fill(pick(x['sun'].to_numpy(), has), yy); L_['thu0'] = fill(pick(x['thu'].to_numpy(), has_t), yy); L_['thu_no_absentees'] = fill(pick(x['thu'].to_numpy(), has_t & x.pl.to_numpy()), yy); L_['sun_both'] = L_['sun']; L_['ens_both'] = L_['ens_inj']
        out.append(pd.DataFrame(L_).assign(season=y, week=w))
O = pd.concat(out); M_ = O.groupby('season').mean(numeric_only=True); O['week'] = O.week; dd = lambda a, b: tci(O.dropna(subset=[a, b]).groupby('season').apply(lambda z: (z[a] - z[b]).mean()))
R['lineups'] = len(O); R['points per lineup, Sunday experts'] = float(O['sun'].mean()); R['model minus Sunday experts (players who played)'] = {m: dd(m, 'sun') for m in ('ens_inj', 'ridge_inj', 'gbm_inj', 'xfp', 'savg', 'half')}
R['Thursday list never touched minus Sunday list'] = dd('thu0', 'sun0'); R['Thursday minus Sunday, absent players replaced in both'] = dd('thu_no_absentees', 'sun_both'); R['own model (Friday injury report) minus Thursday experts, players who played'] = dd('ens_both', 'thu_no_absentees'); R['Sunday list with absentees at 0 minus Sunday list among players who played'] = dd('sun0', 'sun_both')
save('a7_weekly', R)
