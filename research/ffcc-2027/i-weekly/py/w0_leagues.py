"""Builds the leagues used by W1, W2 and W6: REAL players, projections, kickoffs, statuses and points; SYNTHETIC rosters.

Each season, 12 synthetic managers draft from the real preseason consensus (value over replacement, noisy, legal needs), then
manage the roster every week from the dated rest-of-season consensus: drop the worst player for a clearly better free agent
and pick up a starter when a strict slot would be empty (bye or injury). Two league shapes:
  sf12_tep   QB 2RB 3WR TE 2FLEX SUPER_FLEX, half-PPR, +0.5 per TE catch, 22 skill players (dynasty shape)
  redraft12  QB 2RB 2WR TE FLEX, half-PPR, 14 skill players
Teams differ in skill (draft noise) so weekly mismatches of every size occur.

Output (outside the repository, player-level): $FFCC_IWEEKLY/leagues.json + leagues.bin, read by lib-data.mjs.
  python3 -W ignore research/ffcc-2027/i-weekly/py/w0_leagues.py [leagues per season and shape, default 40]
"""
from common import *

LEAGUES = int(sys.argv[1]) if len(sys.argv) > 1 else 40
TEAMS = 12
SHAPES = {
    'sf12_tep': dict(slots=['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX'], size=22, tep=.5,
                     repl=[13.6, 7.1, 6.9, 6.9], cap=[4, 9, 11, 4], need=[2, 3, 4, 1], keep=[2, 4, 5, 2]),
    'redraft12': dict(slots=['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'], size=14, tep=0.0,
                      repl=[16.6, 7.0, 6.5, 6.8], cap=[2, 6, 7, 2], need=[1, 2, 2, 1], keep=[1, 3, 3, 1]),
}
ROSTER_MAX = 24
CURVE = {p: np.array(json.loads((ROOT / 'shared/params/base.json').read_text())['pos'][p]['ppgByPreseasonRank']) for p in POS}
REC = {p: PARAMS['pos'][p]['receptionsByWeeklyRank'] for p in POS}


def curve_pts(pos, rank):
    c = CURVE[pos]
    return np.where(rank <= len(c), c[np.minimum(rank, len(c)).astype(int) - 1], c[-1] * np.exp(-.03 * np.maximum(rank - len(c), 0)))


def season_tables(d, r, s):
    """Arrays for one season: players x weeks."""
    x = d[d.season == s]
    q = r[r.season == s]
    ids = pd.Index(sorted(set(x.gsis_id) | set(q.gsis_id)))
    pos = pd.concat([x[['gsis_id', 'pos']], q[['gsis_id', 'pos']]]).drop_duplicates('gsis_id').set_index('gsis_id').pos.reindex(ids)
    prior = x.groupby('gsis_id').prior_cons.first().reindex(ids).to_numpy()
    n, W = len(ids), 18
    ros_v = np.full((n, W), np.nan)
    for p in POS:
        z = q[q.pos == p]
        ros_v[ids.get_indexer(z.gsis_id), z.week] = curve_pts(p, z.ros_rank.to_numpy())
    row = np.full((n, W), -1)
    k = x[x.proj.notna()]
    row[ids.get_indexer(k.gsis_id), k.week] = k.rowid
    use = np.full((n, W), np.nan)                      # projection if he can be started, else nan
    ok = k[~k.report_status.isin(['Out', 'Doubtful'])]
    use[ids.get_indexer(ok.gsis_id), ok.week] = ok.projT.fillna(ok.proj)
    return ids, np.array([POS.index(p) for p in pos]), prior, ros_v, row, use


def main():
    d = add_projections(panel())
    d = d.sort_values(['season', 'week', 'pos', 'gsis_id']).reset_index(drop=True)
    keep = d.proj.notna()
    d['rowid'] = np.where(keep, keep.cumsum() - 1, -1)
    d['vol'] = own_volatility(d)
    r = ros()
    teams = sorted(set(d.team) | set(d.opp))
    k = d[keep].copy()
    k['depth'] = k.sort_values('proj', ascending=False).groupby(['season', 'week', 'team', 'pos']).cumcount() + 1
    first = k.groupby(['season', 'week']).kick.transform('min')
    kick_min = ((k.kick - first).dt.total_seconds() / 60).round().astype(int)
    main_min = ((k.main_kick - first).dt.total_seconds() / 60).round().astype(int)
    st = k.report_status.map({'Questionable': 1, 'Doubtful': 2, 'Out': 3}).fillna(0).astype(int)
    f32 = {'proj': k.proj, 'projrec': k.projrec, 'projT': k.projT, 'projrecT': k.projrecT, 'pts': k.pts.fillna(0), 'rec': k.rec.fillna(0), 'vol': k.vol}
    i32 = {'pos': k.pos.map(POS.index), 'team': k.team.map(teams.index), 'opp': k.opp.map(teams.index), 'depth': k.depth, 'status': st, 'played': k.played.astype(int),
           'early': k.early.astype(int), 'kick': kick_min, 'main': main_min, 'rank': k.rk_s, 'season': k.season, 'week': k.week}
    meta = {'rows': len(k), 'f32': list(f32), 'i32': list(i32), 'teams': teams, 'shapes': {}, 'rosterMax': ROSTER_MAX}
    blobs = [np.asarray(v, dtype='<f4').tobytes() for v in f32.values()] + [np.asarray(v, dtype='<i4').tobytes() for v in i32.values()]
    for name, F in SHAPES.items():
        rng = np.random.default_rng(20270 + len(name))
        head, rosters = [], []
        repl = np.array(F['repl']); cap, need, keepn = map(np.array, (F['cap'], F['need'], F['keep']))
        for s in range(2020, 2027):
            ids, pos, prior, ros_v, row, use = season_tables(d, r, s)
            n = len(ids)
            weeks = [w for w in range(1, 18) if (row[:, w] >= 0).any()]
            tep = np.where(pos == 3, F['tep'] * 3.2, 0)              # typical startable TE: 3.2 catches a game
            base = np.where(np.isnan(prior), 0, prior) + tep - repl[pos]
            for L in range(LEAGUES):
                free = ~np.isnan(prior)
                T = [[] for _ in range(TEAMS)]
                skill = rng.uniform(.5, 2.6, TEAMS)                  # draft noise in points per game: sharp to careless managers
                for rd in range(F['size']):
                    for t in (range(TEAMS) if rd % 2 == 0 else reversed(range(TEAMS))):
                        cnt = np.bincount(pos[T[t]], minlength=4) if T[t] else np.zeros(4, int)
                        left = F['size'] - rd
                        short = np.maximum(need - cnt, 0)
                        okp = (cnt < cap) & ((short > 0) | (short.sum() < left))
                        v = base + skill[t] * rng.standard_normal(n) + np.where(cnt[pos] < need[pos], 1.0, 0) - .35 * np.maximum(cnt - need, 0)[pos]
                        v[~(free & okp[pos])] = -1e9
                        j = int(v.argmax()); T[t].append(j); free[j] = False
                last = np.where(np.isnan(prior), -2, base)
                for w in range(1, 18):
                    now = np.where(np.isnan(ros_v[:, w]), np.minimum(last, -2) - .5, ros_v[:, w] + tep - repl[pos])
                    last = now
                    free = np.ones(n, bool)
                    for t in T: free[t] = False
                    for t in rng.permutation(TEAMS):
                        for _ in range(2):
                            m = np.array(T[t]); cnt = np.bincount(pos[m], minlength=4)
                            can = cnt[pos[m]] > keepn[pos[m]]
                            if not can.any(): break
                            wi = m[can][now[m[can]].argmin()]
                            c = np.bincount(pos[m[m != wi]], minlength=4)
                            v = np.where(free & (c[pos] < cap[pos]), now, -1e9); j = int(v.argmax())
                            if v[j] < now[wi] + 1.0: break
                            T[t] = [x for x in T[t] if x != wi] + [j]; free[wi] = True; free[j] = False
                        if w not in weeks: continue
                        for p, k_need in enumerate([F['slots'].count('QB') + F['slots'].count('SUPER_FLEX'), F['slots'].count('RB'), F['slots'].count('WR'), 1]):
                            m = np.array(T[t]); have = (~np.isnan(use[m, w]) & (pos[m] == p)).sum()
                            if have >= k_need: continue
                            v = np.where(free & (pos == p) & ~np.isnan(use[:, w]), use[:, w], -1e9); j = int(v.argmax())
                            if v[j] < 0: continue
                            can = m[(pos[m] != p) | (np.bincount(pos[m], minlength=4)[p] > keepn[p])]
                            wi = can[now[can].argmin()]
                            T[t] = [x for x in T[t] if x != wi] + [j]; free[wi] = True; free[j] = False
                    if w not in weeks: continue
                    for t in range(TEAMS):
                        x = row[T[t], w]; x = x[x >= 0][:ROSTER_MAX]
                        head.append((s, w, L, t)); rosters.append(np.r_[x, np.full(ROSTER_MAX - len(x), -1)])
            print(name, s, 'team-weeks', len(head), flush=True)
        head, rosters = np.array(head, dtype='<i4'), np.array(rosters, dtype='<i4')
        meta['shapes'][name] = {'slots': F['slots'], 'tep': F['tep'], 'teamWeeks': len(head), 'leagues': LEAGUES, 'teams': TEAMS}
        blobs += [head.tobytes(), rosters.tobytes()]
    open(f'{WORK}/leagues.bin', 'wb').write(b''.join(blobs))
    open(f'{WORK}/leagues.json', 'w').write(json.dumps(meta))
    print('bytes', sum(map(len, blobs)), 'rows', len(k))


if __name__ == '__main__':
    main()
