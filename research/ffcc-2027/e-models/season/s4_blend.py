"""S4: how fast does usage stabilise, and how should preseason consensus be mixed with the season so far? (REAL)

Usage: python3 -W ignore s4_blend.py     -> results/s4_stability.json, s4_blend.json, s4_decision.json, s4_role_jumps.json   (about 70 seconds)

Rest of season = games after week n up to fantasy week 17 (16 before 2021). Points are half-PPR per game played.
"""
import numpy as np, pandas as pd
from common import *
from s3_breakouts import preseason, kickoffs

WEEKS = range(1, 9)
ROLE = {'QB': ('attempts', 15), 'RB': ('opp', 6), 'WR': ('targets', 3), 'TE': ('targets', 2)}       # minimum per game TO DATE
METRICS = {'QB': ['attempts', 'xpts', 'pts', 'fpoe'], 'RB': ['rb_share', 'snap', 'tgt_share', 'xpts', 'pts', 'fpoe'],
           'WR': ['tgt_share', 'air_yards_share', 'snap', 'xpts', 'pts', 'fpoe'], 'TE': ['tgt_share', 'air_yards_share', 'snap', 'xpts', 'pts', 'fpoe']}
LIMIT = {'QB': 32, 'RB': 70, 'WR': 90, 'TE': 30}          # preseason ranks that count as relevant
EMERGED = {'QB': 13.0, 'RB': 7.0, 'WR': 7.0, 'TE': 5.5}   # or expected points per game to date at least this


def games_table():
    g = game_log()
    g = g[(g.season >= 2013)].copy()
    g = g[g.week <= g.season.map(last_week)]
    s = snaps()[['season', 'week', 'gsis_id', 'offense_pct']].dropna(subset=['gsis_id']).drop_duplicates(['season', 'week', 'gsis_id'])
    g = g.merge(s.rename(columns={'offense_pct': 'snap'}), on=['season', 'week', 'gsis_id'], how='left')
    g['fpoe'] = g.pts - g.xpts
    return g


# ------------------------------------------------------------ A. stability
def stability(g):
    out = {'_meta': {'evidence': 'REAL, 2013 to 2025', 'statistic': 'correlation between the average over weeks 1..n and the average over the rest of the season',
                     'sample': 'players with a real role to date (attempts 15, RB touches+targets 6, WR targets 3, TE targets 2 per game) and 4+ later games',
                     'k': 'games of noise: after n games trust the player\'s own number n/(n+k), the position average k/(n+k)', 'interval': '95%, seasons and players resampled'}}
    g = g[g.season <= 2025]
    for p in SKILL:
        x = g[g.position == p]
        o = {m: {'by_week': {}} for m in METRICS[p]}
        for n in WEEKS:
            a, b = x[x.week <= n], x[x.week > n]
            A = a.groupby(['season', 'gsis_id'])[METRICS[p] + [ROLE[p][0]] if ROLE[p][0] not in METRICS[p] else METRICS[p]].mean()
            na = a.groupby(['season', 'gsis_id']).size()
            B, nb = b.groupby(['season', 'gsis_id'])[METRICS[p]].mean(), b.groupby(['season', 'gsis_id']).size()
            j = A.join(B, rsuffix='_ros', how='inner')
            j = j[(j[ROLE[p][0]] >= ROLE[p][1]) & (na.reindex(j.index) >= np.ceil(n / 2)) & (nb.reindex(j.index) >= 4)].reset_index()
            for m in METRICS[p]:
                q = j[j[m].notna() & j[m + '_ros'].notna()]
                tw = TwoWay(q.season, q.gsis_id, n=1000)
                o[m]['by_week'][n] = tw.est(tw.corr(q[m].to_numpy(), q[m + '_ros'].to_numpy())) + [len(q)]
        # noise constant from the split between and within player-seasons (weeks 1 to 17, role filter on the full season)
        z = x.groupby(['season', 'gsis_id']).filter(lambda t: len(t) >= 8 and t[ROLE[p][0]].mean() >= ROLE[p][1])
        for m in METRICS[p]:
            r = z.groupby(['season', 'gsis_id'])[m].agg(['mean', 'var', 'size']).dropna()
            within = np.average(r['var'], weights=r['size'] - 1)
            between = max(r['mean'].var() - within * np.mean(1 / r['size']), 1e-9)
            o[m]['k_games'] = float(within / between)
            c = {n: v[0] for n, v in o[m]['by_week'].items()}
            o[m]['first_week_at_90pct_of_week8'] = next(n for n in WEEKS if c[n] >= .9 * c[8])
        out[p] = o
        print(p)
        for m in METRICS[p]:
            print(f'  {m:16s} k={o[m]["k_games"]:5.1f}  ' + ' '.join(f'{n}:{v[0]:.2f}' for n, v in o[m]['by_week'].items()), ' 90% of week 8 at week', o[m]['first_week_at_90pct_of_week8'], 'n', o[m]['by_week'][4][3])
    save('s4_stability.json', out)


# ------------------------------------------------------------ B. blend
def ros_consensus(season, week):
    """Rest-of-season positional consensus published between week `week` and the first game of the next week."""
    t = team_games()
    end = t[(t.season == season) & (t.week == week)].gameday.max()
    nxt = t[(t.season == season) & (t.week == week + 1)].gameday.min()
    e = _ros()
    x = e[(e.scrape_date > end) & (e.scrape_date <= nxt + pd.Timedelta(days=1))]         # Friday page: Thursday game may be known
    if x.empty:
        return None
    x = x[x.scrape_date == x.scrape_date.max()].sort_values('ecr').drop_duplicates('key')
    return x.assign(rr=x.groupby('pos').cumcount() + 1).set_index('key').rr


@functools.lru_cache(maxsize=1)
def _ros():
    e = f.ecr(['redraft-qb', 'redraft-rb', 'redraft-wr', 'redraft-te', 'redraft-offense'])
    e = e[(e.ecr_type == 'rp') & e.pos.isin(SKILL) & e.scrape_date.dt.month.isin([9, 10, 11, 12, 1])].copy()
    e['key'] = link(e)
    return e


def blend_rows(g, seasons, weeks=range(1, 13)):
    rows = []
    for s in seasons:
        pre = preseason(s).set_index('key')
        x = g[g.season == s]
        for n in weeks:
            a, b = x[x.week <= n], x[x.week > n]
            r = a.groupby(['gsis_id', 'position']).agg(gp=('pts', 'size'), ppg=('pts', 'mean'), xppg=('xpts', 'mean')).reset_index()
            r = r.join(b.groupby('gsis_id').agg(ros=('pts', 'mean'), ngames=('pts', 'size')), on='gsis_id')
            last = a.sort_values('week').groupby('gsis_id').xpts.apply(lambda v: np.average(v, weights=.5 ** (np.arange(len(v))[::-1] / 4)))
            r['xrec'] = r.gsis_id.map(last)                                   # same average, half-life four games
            r['prank'] = r.gsis_id.map(pre.prank.where(pre.pos.notna()))
            r['rr'] = np.nan
            c = ros_consensus(s, n)
            if c is not None:
                r['rr'] = r.gsis_id.map(c)
                r['has_ros'] = True
            else:
                r['has_ros'] = False
            r['season'], r['n'] = s, n
            r = r[(r.prank <= r.position.map(LIMIT)) | (r.xppg >= r.position.map(EMERGED))]
            rows.append(r)
    d = pd.concat(rows, ignore_index=True)
    d = d[d.ngames >= 3].copy()
    d['prank'] = d.prank.fillna(1.5 * d.position.map(LIMIT)).clip(upper=1.5 * d.position.map(LIMIT))
    d['rr'] = np.where(d.has_ros, d.rr.fillna(1.5 * d.position.map(LIMIT)).clip(upper=1.5 * d.position.map(LIMIT)), np.nan)
    return d.reset_index(drop=True)


def curve(rank, y, w):
    """Points per game as a straight line in log(rank + 3), weighted."""
    rank, y, w = (np.asarray(v, float) for v in (rank, y, w))
    X = np.column_stack([np.ones(len(rank)), np.log(rank + 3.0)])
    b = np.linalg.lstsq(X * np.sqrt(w)[:, None], y * np.sqrt(w), rcond=None)[0]
    return lambda r: b[0] + b[1] * np.log(np.asarray(r, float) + 3.0)


KS, SS = np.r_[0.5:12.1:0.5, 14:31:2], np.arange(0, 1.01, .1)


def fit_blend(t, xcol='xppg'):
    """Two numbers per position: k (games until the season so far counts as much as preseason) and s (share given to actual points)."""
    best = None
    for k in KS:
        W = (t.gp / (t.gp + k)).to_numpy()
        for s in SS:
            e = t.ros - t.c - W * ((1 - s) * (t[xcol] - t.c) + s * (t.ppg - t.c))
            v = float((t.ngames * e * e).sum())
            if best is None or v < best[0]:
                best = (v, float(k), float(s))
    return best[1], best[2]


def apply_blend(t, k, s, xcol='xppg'):
    W = t.gp / (t.gp + k)
    return t.c + W * ((1 - s) * (t[xcol] - t.c) + s * (t.ppg - t.c))


def blend(g):
    d = blend_rows(g, range(2019, 2026))
    preds = []
    for s in range(2020, 2026):
        for p in SKILL:
            tr, te = d[(d.season < s) & (d.position == p)].copy(), d[(d.season == s) & (d.position == p)].copy()
            cv = curve(tr.prank, tr.ros, tr.ngames)
            tr['c'], te['c'] = cv(tr.prank), cv(te.prank)
            te['preseason only'], te['points so far only'], te['expected points so far only'] = te.c, te.ppg, te.xppg
            k, a = fit_blend(tr)
            te['blend'] = apply_blend(te, k, a)
            k2, a2 = fit_blend(tr, 'xrec')
            te['blend, recent weeks count more'] = apply_blend(te, k2, a2, 'xrec')
            e = tr.ros - tr.c
            best = min(KS, key=lambda q: float((tr.ngames * (e - tr.gp / (tr.gp + q) * (tr.ppg - tr.c)) ** 2).sum()))
            te['blend, points only'] = apply_blend(te, best, 1.0)
            te['fixed 50/50 preseason and points'] = .5 * te.c + .5 * te.ppg
            rt = tr[tr.rr.notna()]
            te['rest-of-season consensus'] = np.nan
            te['blend + rest-of-season consensus'] = np.nan
            if rt.season.nunique() >= 1 and len(rt) > 100:
                cr = curve(rt.rr, rt.ros, rt.ngames)
                te['rest-of-season consensus'] = cr(te.rr)
                rt = rt.assign(m=apply_blend(rt, k, a), q=cr(rt.rr))
                w = rt.ngames
                u = float((w * (rt.ros - rt.q) * (rt.m - rt.q)).sum() / (w * (rt.m - rt.q) ** 2).sum())
                te['blend + rest-of-season consensus'] = te['rest-of-season consensus'] + np.clip(u, 0, 1) * (te.blend - te['rest-of-season consensus'])
            preds.append(te)
    q = pd.concat(preds, ignore_index=True)
    q.to_parquet(f'{TMP}/s4_oos.parquet')
    methods = ['preseason only', 'points so far only', 'expected points so far only', 'fixed 50/50 preseason and points', 'blend, points only', 'blend',
               'blend, recent weeks count more', 'rest-of-season consensus', 'blend + rest-of-season consensus']
    out = {'_meta': {'evidence': 'REAL, walk forward by season 2020 to 2025 (2019 training only)', 'target': 'half-PPR points per game over the rest of the season, weighted by games',
                     'interval': '95%, seasons and players resampled', 'weights': 'season weight = g/(g+k) with g = games played; s = part of it given to actual instead of expected points'},
           'accuracy': {}, 'accuracy_same_rows_as_consensus': {}}

    def score(x, ms):
        tw = TwoWay(x.season, x.gsis_id)
        w = x.ngames.to_numpy(float)
        r = {}
        for m in ms:
            e2, eb = w * (x.ros - x[m]).to_numpy() ** 2, w * (x.ros - x.blend).to_numpy() ** 2
            g_ = [x.season, x.n, x.position]
            a, b = group_ranks(x[m], pd.MultiIndex.from_arrays(g_).factorize()[0]), group_ranks(x.ros, pd.MultiIndex.from_arrays(g_).factorize()[0])
            r[m] = {'rmse': tw.est(np.sqrt(tw.ratio(e2, w))), 'rmse_minus_blend': tw.est(np.sqrt(tw.ratio(e2, w)) - np.sqrt(tw.ratio(eb, w))), 'rank_corr': tw.est(tw.corr(a, b))}
        return r
    ms1 = [m for m in methods if 'consensus' not in m]
    for name, x in [('all', q)] + [(p, q[q.position == p]) for p in SKILL] + [(f'weeks {a}-{b}', q[q.n.between(a, b)]) for a, b in ((1, 2), (3, 4), (5, 8), (9, 12))]:
        out['accuracy'][name] = {'n': len(x), 'methods': score(x.reset_index(drop=True), ms1)}
        y = x[x['blend + rest-of-season consensus'].notna()].reset_index(drop=True)
        out['accuracy_same_rows_as_consensus'][name] = {'n': len(y), 'seasons': sorted(int(v) for v in y.season.unique()), 'methods': score(y, ['preseason only', 'blend', 'rest-of-season consensus', 'blend + rest-of-season consensus'])}
        print('==', name, len(x))
        for m, r in out['accuracy'][name]['methods'].items():
            print(f'   {m:38s} rmse {r["rmse"][0]:.3f}  vs blend {r["rmse_minus_blend"][0]:+.3f} [{r["rmse_minus_blend"][1]:+.3f},{r["rmse_minus_blend"][2]:+.3f}]  rho {r["rank_corr"][0]:.3f}')
        for m, r in out['accuracy_same_rows_as_consensus'][name]['methods'].items():
            print(f'      same rows {m:34s} rmse {r["rmse"][0]:.3f}  vs blend {r["rmse_minus_blend"][0]:+.3f} [{r["rmse_minus_blend"][1]:+.3f},{r["rmse_minus_blend"][2]:+.3f}]  rho {r["rank_corr"][0]:.3f}')
    # the table to ship: all seasons, plus how stable the two constants are when a season is left out
    ship = {}
    for p in SKILL:
        t = d[d.position == p].copy()
        t['c'] = curve(t.prank, t.ros, t.ngames)(t.prank)
        k, s = fit_blend(t)
        jk = []
        for y in range(2019, 2026):
            z = d[(d.position == p) & (d.season != y)].copy()
            z['c'] = curve(z.prank, z.ros, z.ngames)(z.prank)
            jk.append(fit_blend(z))
        ship[p] = {'k': k, 's': s, 'leave_one_season_out': jk, 'table': {n: {'preseason': k / (n + k), 'expected_points_so_far': (1 - s) * n / (n + k), 'actual_points_so_far': s * n / (n + k)} for n in range(1, 13)}}
        # free weights per week (no formula) as a check of the shape
        free = {}
        for n in range(1, 13):
            z = t[t.n == n]
            X = np.column_stack([z.xppg - z.c, z.ppg - z.c]) * np.sqrt(z.ngames.to_numpy())[:, None]
            b = np.linalg.lstsq(X, ((z.ros - z.c) * np.sqrt(z.ngames)).to_numpy(), rcond=None)[0]
            free[n] = [1 - b.sum(), b[0], b[1]]
        ship[p]['free_weights_check'] = free
        print(p, 'k', k, 's', s, 'jackknife', jk, '| free preseason weight', {n: round(v[0], 2) for n, v in free.items()}, '| formula', {n: round(k / (n + k), 2) for n in range(1, 13)})
    out['ship'] = ship
    save('s4_blend.json', out)


def decision(size=6):
    """Hold or trade during the season: among six neighbours on the rest-of-season list take the favourite of each method. One number per season."""
    q = pd.read_parquet(f'{TMP}/s4_oos.parquet')
    q = q[q['blend + rest-of-season consensus'].notna() & (q.rr <= q.position.map({'QB': 24, 'RB': 60, 'WR': 72, 'TE': 24}))].copy()
    g = [q.season, q.n, q.position]
    q['tier'] = (q.rr.groupby(g).rank(method='first') - 1) // size
    c = ['season', 'n', 'position', 'tier']
    q['dev'] = q.ros - q.groupby(c).ros.transform('mean')
    out = {'_meta': {'evidence': 'REAL, walk forward 2021 to 2025', 'n': len(q), 'pick_of_six': 'rest-of-season points per game above the average of six neighbours on the consensus list', 'interval': 't interval, one number per season'}}
    base = None
    for m in ('rest-of-season consensus', 'blend', 'blend + rest-of-season consensus'):
        a = q.assign(s=q[m] if m != 'rest-of-season consensus' else -q.rr).sort_values(['s', 'rr'], ascending=[False, True]).drop_duplicates(c).groupby('season').dev.mean()
        e = np.sqrt((q.ngames * (q.ros - q[m]) ** 2).groupby(q.season).sum() / q.ngames.groupby(q.season).sum())
        base = (a, e) if base is None else base
        out[m] = {'pick_of_six': season_t(a.to_numpy()), 'rmse': float(e.mean()), 'pick_of_six_minus_consensus': season_t((a - base[0]).to_numpy()), 'rmse_minus_consensus': season_t((e - base[1]).to_numpy())}
        print('decision', m, {k: (round(v['est'], 3), np.round(v['ci95'], 3).tolist(), f'{v["positive"]}/{v["seasons"]}') if isinstance(v, dict) else round(v, 3) for k, v in out[m].items()})
    save('s4_decision.json', out)


# ------------------------------------------------------------ C. role jumps
def role_jumps(g):
    """After one game with a much larger share, how much of the jump is still there over the next four games?"""
    out = {'_meta': {'evidence': 'REAL, 2013 to 2025', 'jump': 'share in one game minus the average of the previous 3 played games (same team)',
                     'kept': '(average of the next 4 played games minus the earlier average) / jump', 'interval': '95%, seasons and players resampled'}}
    g = g[g.season <= 2025].sort_values(['gsis_id', 'season', 'week'])
    for p, m, size in (('RB', 'rb_share', .20), ('WR', 'tgt_share', .10), ('TE', 'tgt_share', .08)):
        x = g[(g.position == p) & g[m].notna()].copy()
        k = x.groupby(['gsis_id', 'season', 'team'])[m]
        x['pre'] = (k.shift(1) + k.shift(2) + k.shift(3)) / 3
        x['post'] = sum(k.shift(-i) for i in (1, 2, 3, 4)) / 4
        # was a teammate with a bigger role missing in the jump game?
        x['w1'] = k.shift(1).notna()
        avg = x.groupby(['gsis_id', 'season', 'team'])[m].transform(lambda v: v.shift(1).rolling(3, min_periods=2).mean())
        x['pre3'] = avg
        big = {}
        for (s, t), z in x.groupby(['season', 'team']):
            pv = z.pivot_table(index='week', columns='gsis_id', values=m)
            r = pv.rolling(3, min_periods=2).mean().shift(1).ffill(limit=2)
            absent = pv.isna() & r.notna()
            big[(s, t)] = (r.where(absent)).max(axis=1)
        x['absent_share'] = [big[(s, t)].get(w, np.nan) for s, t, w in zip(x.season, x.team, x.week)]
        e = x[x.pre.notna() & x.post.notna() & (x[m] - x.pre >= size)].reset_index(drop=True)
        e['jump'], e['kept'] = e[m] - e.pre, e.post - e.pre
        e['mate_out'] = e.absent_share.fillna(0) > e.pre
        o = {}
        for n, z in (('all jumps', e), ('a teammate with a bigger role was out', e[e.mate_out]), ('nobody ahead was out', e[~e.mate_out])):
            z = z.reset_index(drop=True)
            tw = TwoWay(z.season, z.gsis_id)
            o[n] = {'n': len(z), 'average_jump': float(z.jump.mean()), 'kept_share_of_jump': tw.est(tw.ratio(z.kept, z.jump)), 'kept_more_than_half': tw.est(tw.mean((z.kept > .5 * z.jump).astype(float)))}
        # two big games in a row
        x['prev'] = k.shift(1)
        x['pre2'] = (k.shift(2) + k.shift(3) + k.shift(4)) / 3
        z = x[x.pre2.notna() & x.post.notna() & (x[m] - x.pre2 >= size) & (x.prev - x.pre2 >= size)].reset_index(drop=True)
        tw = TwoWay(z.season, z.gsis_id)
        j = (z[m] + z.prev) / 2 - z.pre2
        o['two such games in a row'] = {'n': len(z), 'average_jump': float(j.mean()), 'kept_share_of_jump': tw.est(tw.ratio(z.post - z.pre2, j)), 'kept_more_than_half': tw.est(tw.mean(((z.post - z.pre2) > .5 * j).astype(float)))}
        out[f'{p} {m} +{size:.2f}'] = o
        print(p, m)
        for n, r in o.items():
            print('  ', n, r['n'], 'jump %.2f' % r['average_jump'], 'kept', np.round(r['kept_share_of_jump'], 2).tolist(), 'kept >half', np.round(r['kept_more_than_half'], 2).tolist())
    save('s4_role_jumps.json', out)


if __name__ == '__main__':
    g = games_table()
    stability(g)
    blend(g)
    decision()
    role_jumps(g)
