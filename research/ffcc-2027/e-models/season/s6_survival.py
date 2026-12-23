"""S6: is he still useful in one, two, three years? Simple tables against a fitted model, and a check of workstream B's ageing tables. (REAL)

Usage: python3 -W ignore s6_survival.py     -> results/s6_survival.json   (about 40 seconds)

Useful = workstream B's definition: top 32 QB, 48 RB, 72 WR, 24 TE by season points, or by points per game with 6+ games.
Sample = every useful player-season since 1999. Test seasons 2010 to 2024, each model fitted only on outcomes known at the end of that season.
"""
import numpy as np, pandas as pd
import lightgbm as lgb
from common import *
from s3_breakouts import logit_fit

N = {'QB': 32, 'RB': 48, 'WR': 72, 'TE': 24}
AGING = os.path.join(HERE, '..', '..', 'shared', 'params', 'aging.json')


def seasons():
    w = f.player_weeks(1999, 2025, f.HALF)
    s = w.groupby(['season', 'gsis_id']).agg(pos=('position', 'last'), pts=('pts', 'sum'), gp=('pts', 'size')).reset_index()
    s['ppg'] = s.pts / s.gp
    s['rk'] = s.groupby(['season', 'pos']).pts.rank(ascending=False, method='first')
    q = s[s.gp >= 6]
    s['rkp'] = q.groupby(['season', 'pos']).ppg.rank(ascending=False, method='first').reindex(s.index)
    n = s.pos.map(N)
    s['useful'] = (s.rk <= n) | (s.rkp.fillna(9999) <= n)
    b = bio()
    s['age'] = np.floor((pd.to_datetime(s.season.astype(str) + '-09-01') - s.gsis_id.map(b.birth)).dt.days / 365.25)
    s['exp'] = s.season - s.gsis_id.map(b.rookie) + 1
    s['lpick'] = np.log(s.gsis_id.map(b.pick).fillna(262))
    prev = s[['season', 'gsis_id', 'useful', 'ppg']].assign(season=s.season + 1).rename(columns={'useful': 'u_prev', 'ppg': 'ppg_prev'})
    s = s.merge(prev, on=['season', 'gsis_id'], how='left')
    s['u_prev'] = s.u_prev.fillna(False).astype(float)
    for h in (1, 2, 3):
        nx = s[['season', 'gsis_id', 'useful']].assign(season=s.season - h).rename(columns={'useful': f'y{h}'})
        s = s.merge(nx, on=['season', 'gsis_id'], how='left')
        s[f'y{h}'] = np.where(s.season + h <= 2025, s[f'y{h}'].fillna(False).astype(float), np.nan)
    u = s[s.useful & s.age.notna()].copy()
    u['lev'] = np.log(np.fmin(u.rk, u.rkp.fillna(9999)) / u.pos.map(N))                       # 0 = just useful, -3 = the very best
    u['band'] = pd.cut(np.exp(u.lev), [0, .25, .5, 5], labels=['top quarter', 'second quarter', 'rest']).astype(str)
    u['stage'] = [age_group(p, a) for p, a in zip(u.pos, u.age)]
    u['young'], u['old'] = (u.pos.map(lambda p: AGE_CUTS[p][0]) - u.age).clip(lower=0), (u.age - u.pos.map(lambda p: AGE_CUTS[p][1])).clip(lower=0)
    u['mid'] = u.age - u.pos.map(lambda p: sum(AGE_CUTS[p]) / 2)
    u['gps'], u['new'] = u.gp / 17, (u.exp <= 1) * 1.0
    return u.reset_index(drop=True)


def shrunk(tr, te, y, keys, k=20):
    """Cell averages pulled towards the position average (k extra observations)."""
    base = tr.groupby('pos')[y].mean()
    t = tr.groupby(keys)[y].agg(['sum', 'size'])
    m = pd.Series([base[i[0] if isinstance(i, tuple) else i] for i in t.index], index=t.index)
    v = (t['sum'] + k * m) / (t['size'] + k)
    ix = pd.MultiIndex.from_frame(te[keys]) if len(keys) > 1 else pd.Index(te[keys[0]])
    return np.where(np.isnan(v.reindex(ix).to_numpy()), te.pos.map(base), v.reindex(ix).to_numpy())


CORE = ['mid', 'young', 'old', 'lev', 'levmid']
MORE = CORE + ['u_prev', 'gps', 'lpick', 'lpick_y', 'new', 'ppgr']


def add(u):
    u['levmid'], u['lpick_y'] = u.lev * u.mid / 5, u.lpick * (u.exp <= 3)
    g = u.groupby(['season', 'pos']).ppg
    u['ppgr'] = (u.ppg - g.transform('mean')) / g.transform('std')
    return u


def logit(tr, te, y, cols, grid=(30.0, 10.0, 3.0, 1.0)):
    """One regression per position; penalty chosen on the last four training seasons."""
    out = np.full(len(te), np.nan)
    for p in SKILL:
        a, b = tr[tr.pos == p], (te.pos == p).to_numpy()
        mu, sd = a[cols].mean(), a[cols].std().replace(0, 1)
        Z = lambda d: ((d[cols] - mu) / sd).to_numpy(float)
        last = sorted(a.season.unique())[-4:]
        def loss(l):
            i, o = a[~a.season.isin(last)], a[a.season.isin(last)]
            q = logit_fit(Z(i), i[y].to_numpy(), l)
            e = q[0] + Z(o) @ q[1:]
            return float(np.sum(np.logaddexp(0, e) - o[y].to_numpy() * e))
        q = logit_fit(Z(a), a[y].to_numpy(), min(grid, key=loss))
        out[b] = 1 / (1 + np.exp(-(q[0] + Z(te[b]) @ q[1:])))
    return out


def tree(tr, te, y):
    c = MORE + ['age', 'posc']
    m = lgb.LGBMClassifier(num_leaves=6, learning_rate=.04, n_estimators=150, min_child_samples=40, reg_lambda=20, subsample=.7, subsample_freq=1, colsample_bytree=.6, n_jobs=1, num_threads=1, verbose=-1, seed=3)
    A = lambda d: d.assign(posc=d.pos.map({p: i for i, p in enumerate(SKILL)}))[c]
    return m.fit(A(tr), tr[y]).predict_proba(A(te))[:, 1]


def b_table(te, col):
    a = json.load(open(AGING))['pos']
    def one(p, g, top):
        t = a[p]['survivalTop' if top else 'survivalRest'] if col == 'tier' else a[p]['survival']
        k = sorted(int(v) for v in t)
        return t[str(int(np.clip(g, k[0], k[-1])))]
    return np.array([one(p, g, r <= .5) for p, g, r in zip(te.pos, te.age, np.exp(te.lev))], float)


def main():
    u = add(seasons())
    out = {'_meta': {'evidence': 'REAL, walk forward, test seasons 2010 to 2024 (one-year), to 2023 and 2022 for two and three years', 'useful': N, 'n': len(u), 'interval': 't interval, one number per season',
                     'gain': 'log loss of the position average minus log loss of the method, x 1000 (higher is better)'}, 'horizons': {}}
    for h in (1, 2, 3):
        y = f'y{h}'
        preds = []
        for s in range(2010, 2026 - h):
            tr, te = u[(u.season + h <= s) & u[y].notna()], u[(u.season == s)].copy()
            te['position'] = te.pos.map(tr.groupby('pos')[y].mean())
            te['position, age'] = shrunk(tr, te, y, ['pos', 'age'])
            te['position, level'] = shrunk(tr, te, y, ['pos', 'band'])
            te['position, age group, level'] = shrunk(tr, te, y, ['pos', 'stage', 'band'])
            te['regression: age and level'] = logit(tr, te, y, CORE)
            te['regression: age, level, history, draft pick'] = logit(tr, te, y, MORE)
            te['boosted trees, same inputs'] = tree(tr, te, y)
            if h == 1:
                te['table of workstream B by age (saw all years)'] = b_table(te, 'age')
                te['table of workstream B by age and tier (saw all years)'] = b_table(te, 'tier')
            else:                                                                 # one-year age table multiplied along the years
                t1 = u[(u.season + 1 <= s) & u.y1.notna()]
                te['one-year age table compounded'] = np.prod([shrunk(t1, te.assign(age=te.age + j), 'y1', ['pos', 'age']) for j in range(h)], axis=0)
            preds.append(te)
        q = pd.concat(preds, ignore_index=True)
        names = [c for c in q.columns if c in ('position',) or c.startswith(('position,', 'regression', 'boosted', 'table of', 'one-year'))]
        ll = lambda p: -(q[y] * np.log(np.clip(p, .01, .99)) + (1 - q[y]) * np.log(1 - np.clip(p, .01, .99)))
        L = {n: ll(q[n]).groupby(q.season).mean() for n in names}
        o = {'n': len(q), 'seasons': int(q.season.nunique()), 'share_still_useful': float(q[y].mean()), 'methods': {}}
        for n in names:
            o['methods'][n] = {'log_loss': float(L[n].mean()), 'gain_x1000': season_t(1000 * (L['position'] - L[n]).to_numpy()), 'gain_over_age_group_level_table_x1000': season_t(1000 * (L['position, age group, level'] - L[n]).to_numpy()),
                               'observed_minus_predicted': float((q[y] - q[n]).mean()), 'calibration_slope': float(logit_fit(np.log(np.clip(q[n], .01, .99) / (1 - np.clip(q[n], .01, .99))).to_numpy()[:, None], q[y].to_numpy(), 0.0)[1])}
            z = o['methods'][n]
            print(f'{h}y {n:56s} gain {z["gain_x1000"]["est"]:+6.1f} [{z["gain_x1000"]["ci95"][0]:+.1f},{z["gain_x1000"]["ci95"][1]:+.1f}] {z["gain_x1000"]["positive"]}/{z["gain_x1000"]["seasons"]} | over table {z["gain_over_age_group_level_table_x1000"]["est"]:+5.1f} [{z["gain_over_age_group_level_table_x1000"]["ci95"][0]:+.1f},{z["gain_over_age_group_level_table_x1000"]["ci95"][1]:+.1f}] | obs-pred {z["observed_minus_predicted"]:+.3f} slope {z["calibration_slope"]:.2f}')
        out['horizons'][f'{h}y'] = o
    ship = {}
    for p in SKILL:
        for st in ('young', 'prime', 'old'):
            for b in ('top quarter', 'second quarter', 'rest'):
                z = u[(u.pos == p) & (u.stage == st) & (u.band == b)]
                ship[f'{p} {st}, {b}'] = {'n': len(z), **{f'{h}y': float(z[f'y{h}'].mean()) for h in (1, 2, 3)}}
    out['table_1999_2025'] = {'reading': 'share still useful after 1, 2, 3 years; age groups ' + ', '.join(f'{p} young < {a}, old {b}+' for p, (a, b) in AGE_CUTS.items()) + '; level = position rank as a share of the useful list', 'cells': ship}
    # comparison with B: one-year survival by age (own shrunk table on all years) and 12-month value retention
    a = json.load(open(AGING))['pos']
    cmp_, big = {}, []
    for p in SKILL:
        z = u[(u.pos == p) & u.y1.notna()].groupby('age').y1.agg(['mean', 'size'])
        r = {int(k): {'ours': float(v['mean']), 'b': float(a[p]['survival'][str(int(k))]), 'n': int(v['size'])} for k, v in z.iterrows() if v['size'] >= 30 and str(int(k)) in a[p]['survival']}
        cmp_[p] = r
        big += [(abs(v['ours'] - v['b']), p, k, v['n']) for k, v in r.items()]
    out['against_b_survival'] = {'by_age': cmp_, 'mean_absolute_difference': float(np.average([v[0] for v in big], weights=[v[3] for v in big])), 'largest': [{'pos': v[1], 'age': v[2], 'difference': float(v[0]), 'n': v[3]} for v in sorted(big, reverse=True)[:3]]}
    print('B survival, mean abs difference', round(out['against_b_survival']['mean_absolute_difference'], 3), 'largest', [(v[1], v[2], round(v[0], 2), v[3]) for v in sorted(big, reverse=True)[:3]])
    ret = {}
    for kind in ('dsf', 'oneqb'):
        d = pd.read_parquet(f'{TMP}/s1_panel_{kind}.parquet')
        d = d[(d.rk <= 150) & d.p_0.notna() & d.p_12.notna() & (d.p_0 >= 300)].copy()
        d['b'] = [a[p]['valueRetentionMean'].get(str(int(np.clip(g, min(map(int, a[p]['valueRetentionMean'])), max(map(int, a[p]['valueRetentionMean'])))))) for p, g in zip(d.pos, d.age)]
        ret[kind] = {g: {'n': len(z), 'ours': float(z.p_12.sum() / z.p_0.sum()), 'b': float((z.b * z.p_0).sum() / z.p_0.sum()), 'relative_to_same_price': None} for g, z in d.groupby('grp') if len(z) >= 60}
    out['value_after_12_months_per_1_paid'] = {'reading': 'sum of values a year later / sum of prices, decisions every month; b = workstream B valueRetentionMean applied to the same rows (its ages count on 1 September, its page is Superflex)', **ret}
    print('value kept', {k: (round(v['ours'], 2), round(v['b'], 2)) for k, v in ret['dsf'].items()})
    save('s6_survival.json', out)


if __name__ == '__main__':
    main()
