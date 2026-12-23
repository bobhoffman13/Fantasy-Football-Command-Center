"""LANDING SPOT, COMPARABLES, TYPES (REAL): once the NFL draft pick is known, does it help to know where a rookie landed, or whom he resembles?

Landing spot, rebuilt for every drafted QB, RB, WR, TE since 2003 from last season's statistics and the roster of week 1. That includes moves made after the draft,
so the landing spot gets a small unfair advantage here. If it still shows nothing, that is a strong no.
  vacated   share of last year's opportunities at his position that left the team (RB carries and targets, WR and TE targets, QB passes)
  best_rival  half-PPR points last year of the best other player at his position on the week-1 roster, wherever he played
  volume    opportunities of that position on the team last year, per game        offence   half-PPR points of the whole team last year, per game
  competition_drafted  another rookie at his position taken earlier by the same team in the same draft
Outcomes: starter season within three years (known: position and pick; or pick and rookie rank), points in the FIRST year, one-year return against price.
Comparables: the k most similar rookies of other classes (same position; draft pick, age; or also size, speed, college production) against the smooth curve of the pick alone.
Types: four groups per position by size, speed and production (k-means, no outcome used), added to the pick.
Every test leaves one class out; the class is the unit. Writes results/landing_spot.json. Run after 05_fetch_college.py: python3 -W ignore research/ffcc-2027/c-picks/12_landing_spot.py
"""
import importlib, pathlib
import numpy as np
import pandas as pd
import lib as L
P = importlib.import_module('09_prospects')
NV = pathlib.Path('/home/user/ffcc-data/nflverse'); FIX = dict(ARZ='ARI', BLT='BAL', CLV='CLE', HST='HOU', OAK='LV', SD='LAC', SL='LA', STL='LA', LAR='LA', JAC='JAX')
SPOT = ['vacated', 'best_rival', 'volume', 'offence', 'competition_drafted']; P.GOOD.update(vacated=1, best_rival=-1, volume=1, offence=1, competition_drafted=-1)


def season(y):
    s = pd.read_parquet(NV / f'stats_player_week_{y}.parquet'); s = s[s.season_type.eq('REG') & s.team.notna()].copy(); s['team'] = s.team.replace(FIX); s['pos'] = s.position.replace({'FB': 'RB', 'HB': 'RB'})
    s['half'] = (s.fantasy_points + s.fantasy_points_ppr) / 2; s['opp'] = np.select([s.pos.eq('RB'), s.pos.isin(['WR', 'TE']), s.pos.eq('QB')], [s.carries.fillna(0) + s.targets.fillna(0), s.targets.fillna(0), s.attempts.fillna(0)], 0); return s


def spots(p):
    out = []
    for c, g in p[p.cls.between(2003, 2026) & p.gsis_id.notna()].groupby('cls'):
        s = season(c - 1); r = pd.read_parquet(NV / f'roster_weekly_{c}.parquet', columns=['week', 'team', 'gsis_id', 'status']); r = r[r.gsis_id.notna()].copy(); r['team'] = r.team.replace(FIX)
        first = r.sort_values('week').drop_duplicates('gsis_id'); own = first.set_index('gsis_id').team; wk = r[r.week.eq(r.week.min())]; here = wk.groupby('team').gsis_id.agg(set)
        pts = s.groupby('player_id').half.sum(); opp = s.groupby(['team', 'pos', 'player_id']).opp.sum(); games = s.groupby('team').week.nunique(); total = s.groupby('team').half.sum() / games; pos = s.drop_duplicates('player_id', keep='last').set_index('player_id').pos
        for x in g.itertuples():
            t = own.get(x.gsis_id)
            if t is None or t not in games.index or t not in here.index: continue
            o = opp.get(t, pd.Series(dtype=float)); o = o[x.pos] if x.pos in o.index.get_level_values(0) else pd.Series(dtype=float); mates = [i for i in here[t] if i != x.gsis_id and pos.get(i) == x.pos]
            same = g[(g.pos == x.pos) & (g['pick'] < x.pick) & (g.gsis_id.map(own) == t)]
            out.append(dict(cls=c, gsis_id=x.gsis_id, vacated=1 - o[o.index.isin(here[t])].sum() / o.sum() if o.sum() > 0 else np.nan, best_rival=pts.reindex(mates).max() if mates else 0., volume=o.sum() / games[t], offence=total[t], competition_drafted=float(len(same) > 0)))
    d = pd.DataFrame(out); d['best_rival'] = d.best_rival.fillna(0); return d


def pooled(a, metrics, base, y='hit'):
    pool = {c: [0, 0] for c in a.cls.unique()}
    for pos in L.POS:
        for c, (g, n) in P.loco(a[a.pos == pos], metrics if not callable(metrics) else metrics(pos), base, y)[0].items(): pool[c][0] += g * n; pool[c][1] += n
    return P.summary({c: (g / n, n) for c, (g, n) in pool.items() if n})


def neighbours(a, feats, k):
    """Share of starters among the k nearest rookies of the other classes, pulled towards the average of the position by two pretend cases. Against the smooth curve."""
    pool = {c: [0, 0] for c in a.cls.unique()}
    for pos in L.POS:
        d = a[a.pos == pos].copy(); d['lp'] = np.log(d['pick']); X = pd.DataFrame({f: ((d[f] - d[f].mean()) / d[f].std()).fillna(0) for f in feats}, d.index); X['lp'] = ((d.lp - d.lp.mean()) / d.lp.std()) * 2  # the pick counts double
        for c in sorted(d.cls.unique()):
            tr, te = d.cls != c, d.cls == c; M = np.sqrt(((X[te].values[:, None, :] - X[tr].values[None]) ** 2).sum(2)); idx = np.argsort(M, 1)[:, :k]; y = d.hit[tr].values; mu = y.mean(); q = (y[idx].sum(1) + 2 * mu) / (k + 2)
            B = lambda z_: np.column_stack([np.ones(len(z_)), z_.lp, z_['pick'] / 50]); Xa, Xb = B(d[tr]), B(d[te]); m, s = Xa[:, 1:].mean(0), Xa[:, 1:].std(0); Xa[:, 1:] = (Xa[:, 1:] - m) / s; Xb[:, 1:] = (Xb[:, 1:] - m) / s
            p0 = 1 / (1 + np.exp(-Xb @ P.logit(Xa, y.astype(float), 1.0))); pool[c][0] += (L.log_loss(d.hit[te], p0) - L.log_loss(d.hit[te], q)) * te.sum(); pool[c][1] += te.sum()
    return P.summary({c: (g / n, n) for c, (g, n) in pool.items() if n})


def kinds(a):
    """Four types per position from size, speed, production: k-means with fixed seed."""
    a = a.copy(); names = []
    for j in range(1, 4): a[f'type{j}'] = 0.
    for pos in L.POS:
        i = a.pos == pos; X = np.column_stack([((a.loc[i, m] - a.loc[i, m].mean()) / a.loc[i, m].std()).clip(-3, 3).fillna(0) for m in P.USE[pos] if m != 'age_draft']); r = np.random.default_rng(7); best = None
        for _ in range(20):
            C = X[r.choice(len(X), 4, replace=False)]
            for _ in range(50):
                z = ((X[:, None] - C[None]) ** 2).sum(2).argmin(1); C2 = np.array([X[z == q].mean(0) if (z == q).any() else C[q] for q in range(4)])
                if np.allclose(C, C2): break
                C = C2
            e = ((X - C[z]) ** 2).sum()
            if best is None or e < best[0]: best = (e, z.copy())
        for j in range(1, 4): a.loc[i, f'type{j}'] = (best[1] == j).astype(float)
    return a


def main():
    p = pd.read_parquet(L.CACHE / 'panel.parquet'); p['key'] = P.R.key(p['name']); p = p[p.pos.isin(L.POS) & ~p.was_fb.fillna(False).astype(bool)]; p = P.college_metrics(p); p['hit'] = (p.best3_sf >= 2).where(p.best3_sf.notna())
    s = spots(p); p = p.merge(s, on=['cls', 'gsis_id'], how='left'); res = {'_meta': dict(evidence='REAL', unit='one draft class', script='12_landing_spot.py', rookies_with_spot=int(p.vacated.notna().sum()), note='roster of week 1: moves after the draft are included, a small advantage for the landing spot', multiple_tests='p_adjusted = Holm within each question')}
    a = p[p.cls.between(2003, 2023) & p.hit.notna() & p.vacated.notna()].copy(); a['hit'] = a.hit.astype(float); A = {}
    for pos in L.POS:
        d = a[a.pos == pos]; A[pos] = {}
        for m in SPOT: e, sg = P.loco(d, [m], ['pick']); A[pos][m] = P.summary(e, dict(direction='as claimed' if sg * P.GOOD[m] > 0 else 'opposite', effect_per_sd=sg))
    P.holm([v for q in A.values() for v in q.values()]); res['starter_within_3_years_beyond_pick'] = A; res['starter_within_3_years_beyond_pick_all_together'] = pooled(a, SPOT, ['pick'])
    # first year: half-PPR points above a replacement starter, rank correlation inside a class after pick and position
    f = a[a.p1_sf.notna()].copy(); Y = {k: {m: v for m in SPOT if (v := P.corr(f if k == 'all positions' else f[f.pos == k], m, 'p1_sf', 'pick'))} for k in ['all positions'] + list(L.POS)}; P.holm([v for q in Y.values() for v in q.values()]); res['points_in_first_year_beyond_pick'] = Y
    t = pd.read_parquet(L.CACHE / 'slots.parquet'); t = t[t.fmt == 'oneqb']; m1 = t.merge(p[['cls', 'gsis_id', 'hit'] + SPOT].dropna(subset=['gsis_id']).drop_duplicates(['cls', 'gsis_id']), on=['cls', 'gsis_id'], how='left')
    b = m1[m1.cls.between(2016, 2023) & m1.hit.notna() & m1['pick'].notna() & m1.vacated.notna()].copy(); b['hit'] = b.hit.astype(float); B = {}
    for pos in ('RB', 'WR'):
        d = b[b.pos == pos]; B[pos] = {}
        for m in SPOT: e, sg = P.loco(d, [m], ['slot', 'pick']); B[pos][m] = P.summary(e, dict(direction='as claimed' if sg * P.GOOD[m] > 0 else 'opposite'))
    P.holm([v for q in B.values() for v in q.values()]); res['starter_beyond_pick_and_rookie_rank'] = B
    pp = p[['cls', 'gsis_id', 'p1_sf']].dropna(subset=['gsis_id']).drop_duplicates(['cls', 'gsis_id']); b2 = m1.merge(pp, on=['cls', 'gsis_id'], how='left', suffixes=('', '_y')); col = 'p1_sf' if 'p1_sf' in b2 else 'p1_sf_y'; b2 = b2[b2.cls.between(2016, 2025) & b2[col].notna() & b2.vacated.notna() & (b2.slot <= 36)]
    res['points_in_first_year_beyond_rookie_rank'] = {m: P.corr(b2, m, col, 'slot') for m in SPOT}; P.holm([v for v in res['points_in_first_year_beyond_rookie_rank'].values() if v])
    # the same in points: best against worst third of `vacated` inside each class, after rank and position
    b2 = b2.copy(); b2['rest'] = np.nan
    for c, g in b2.groupby('cls'): X = np.column_stack([np.ones(len(g)), np.log(g.slot)] + [(g.pos == k).astype(float) for k in g.pos.unique()[1:]]); b2.loc[g.index, 'rest'] = g[col] - X @ np.linalg.lstsq(X, g[col].values, rcond=None)[0]
    th = b2.groupby('cls').vacated.rank(pct=True); hi, lo = b2[th > 2 / 3].groupby('cls').rest.mean(), b2[th <= 1 / 3].groupby('cls').rest.mean(); w = L.boot_mean_ci(list((hi - lo).values))
    res['points_in_first_year_most_vacated_third_minus_least'] = dict(classes=w['n'], points=w['mean'], ci95=w['t'], share_vacated={'most': float(b2[th > 2 / 3].vacated.mean()), 'least': float(b2[th <= 1 / 3].vacated.mean())}, rookies=int(len(b2)))
    r = m1[m1.cls.between(2019, 2025) & m1.r1.notna() & m1.w0.notna() & (m1.slot <= 36) & m1.vacated.notna()].copy(); r['edge'] = np.log(r.r1 + 150) - np.log(r.w0 + 150); res['one_year_return_against_price'] = {m: P.corr(r, m, 'edge', 'slot') for m in SPOT}; P.holm([v for v in res['one_year_return_against_price'].values() if v])
    q = p[p.cls.between(2008, 2023) & p.hit.notna()].copy(); q['hit'] = q.hit.astype(float); body = ['age_draft', 'wt', 'speed_score', 'dom_best']
    res['comparables_against_smooth_curve'] = {f'{n}, {k} nearest': neighbours(q, fe, k) for n, fe in {'pick and age': ['age_draft'], 'pick, age, size, speed, production': body}.items() for k in (10, 25, 60)}
    res['types_beyond_pick'] = pooled(kinds(q), ['type1', 'type2', 'type3'], ['pick']); L.save('landing_spot.json', res); return res


if __name__ == '__main__':
    r = main(); f = lambda v: '' if v is None else f"{v.get('gain', v.get('corr')):+.4f} [{v['ci95'][0]:+.4f},{v['ci95'][1]:+.4f}] p{v['p']:.3f}" + (f"/adj {v['p_adjusted']:.2f}" if 'p_adjusted' in v else '') + (f" {v['direction'][:3]}" if 'direction' in v else '') + (f" {v['same_sign']}/{v['classes']} same sign" if 'same_sign' in v else f" better {v['better_in']}/{v['classes']}") + f" n{v['n']}"
    print(r['_meta']['rookies_with_spot'], 'rookies with a landing spot')
    for k, v in r.items():
        if k == '_meta': continue
        if 'points' in v: print(k, L.clean(v)); continue
        if 'classes' in v: print(k, f(v)); continue
        print(k)
        for m, x in v.items():
            if 'classes' in (x or {}): print(f'   {m:44s}', f(x))
            elif x: [print(f'   {m:14s}{n:26s}', f(y)) for n, y in x.items()]
