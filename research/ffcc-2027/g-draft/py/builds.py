"""What kinds of managers are there, and does any famous way to build a team win more than once? REAL drafts and REAL results.

  python -W ignore research/ffcc-2027/g-draft/py/builds.py        # needs py/real_prep.py and py/availability.py

Best ball 2021 and 2022 (roster points) and Scott Fish Bowl 2016 to 2020 (managed Superflex, all-play win rate). A type counts as real only if
it is more common than among simulated drafters who all follow the same fitted model. Writes results/builds.json (aggregates only).
"""
import glob, json
import numpy as np
import pandas as pd
import numba as nb
from scipy.stats import t as tdist
import availability as V

HERE, V_MFL = V.HERE, '/home/user/dynastyprocess/data-mfl_public'
R = V.REAL


@nb.njit(cache=False, fastmath=True)
def simulate(off, pos, adp, teamat, N, T, sqb, g, cap, th, drafts, seed):
    """The same lists drafted by twelve identical managers who follow the fitted model."""
    np.random.seed(seed); out = np.full((len(drafts), N + 1), -1, np.int64); x = np.zeros(V.NF); u = np.zeros(V.WINDOW)
    for k in range(len(drafts)):
        d = drafts[k]; a0, a1 = off[d], off[d + 1]; used = np.zeros(a1 - a0, np.bool_); n = np.zeros((T, 6)); ids = np.zeros(V.WINDOW, np.int64)
        for p in range(1, N + 1):
            t = max(0, teamat[d, p]); m = 0; s = 0.0
            for i in range(a0, a1):
                if used[i - a0]: continue
                q = pos[i]; rm = 0.0
                for z in range(T): rm += n[z, q]
                V.feats(x, adp[i], q, p, p ** g, p / N, n[t, q], rm / T, sqb, 0.0, 0.0, 0.0, cap)
                v = 0.0
                for z in range(V.NF): v += th[z] * x[z]
                u[m] = np.exp(v); s += u[m]; ids[m] = i; m += 1
                if m >= V.WINDOW: break
            w = np.random.random() * s; j = 0
            while j < m - 1 and w > u[j]: w -= u[j]; j += 1
            i = ids[j]; used[i - a0] = True; n[t, pos[i]] += 1; out[k, p] = i
    return out


def order_of(D, drafts):
    out = np.full((len(drafts), D['N'] + 1), -1)
    for k, d in enumerate(drafts):
        i = np.arange(D['off'][d], D['off'][d + 1]); m = D['pick'][i] <= D['N']; out[k, D['pick'][i][m]] = i[m]
    return out


@nb.njit(cache=False)
def ranks_of(order, off, drafts, N):
    """Place of every chosen player among those still available (1 = top of the list)."""
    o = np.zeros((len(drafts), N + 1), np.int64)
    for k in range(len(drafts)):
        a0, a1 = off[drafts[k]], off[drafts[k] + 1]; used = np.zeros(a1 - a0, np.bool_)
        for p in range(1, N + 1):
            i = order[k, p]
            if i < 0: continue
            r = 1
            for j in range(a0, i): r += not used[j - a0]
            used[i - a0] = True; o[k, p] = r
    return o


def teams(D, drafts, order):
    N, T = D['N'], D['T']; rk = ranks_of(order, D['off'], np.asarray(drafts), N); rows = []
    for k, d in enumerate(drafts):
        tm = D['team'][d]; o = order[k]
        for t in range(T):
            p = np.where(tm == t)[0]; p = p[p > 0]; i = o[p]
            if (i < 0).any(): continue
            q = D['pos'][i]; r = rk[k, p]; f = lambda z, j=0: (np.where(q == z)[0][j] + 1) if (q == z).sum() > j else 99
            lr = np.log(r); rows.append((d, t, p[0], (q[:5] == 1).sum(), (q[:4] == 1).sum(), (q[:2] == 1).sum(), (q[2:6] == 1).sum(), f(0), f(0, 1), f(3), (q == 0).sum(), (q == 1).sum(), (q == 2).sum(), (q == 3).sum(), (r == 1).mean(), (r <= 3).mean(), (r > 12).mean(), lr[::2].mean(), lr[1::2].mean()))
    return pd.DataFrame(rows, columns='d t slot rb5 rb4 rb2 rb36 qb1 qb2 te1 nQB nRB nWR nTE top1 top3 far odd even'.split())


def kinds(x, sf):
    qb = (x.qb2 <= 3) if sf else (x.qb1 <= 5)
    return pd.DataFrame({'follows the list (3 of 4 picks among the top three)': x.top3 >= 0.75, 'reaches often (1 of 5 picks from below the top twelve)': x.far >= 0.2,
                         'quarterback early': qb, 'quarterback late': (x.qb1 >= 4) if sf else (x.qb1 >= 10), 'zero running back (at most one in five rounds)': x.rb5 <= 1, 'running back heavy (three in four rounds)': x.rb4 >= 3,
                         'one early running back, then none until round 7': (x.rb2 == 1) & (x.rb36 == 0), 'tight end early (first three rounds)': x.te1 <= 3, 'tight end late (round 9 or later)': x.te1 >= 9})


def habits(x):
    return dict(topOfList=round(x.top1.mean(), 3), topThree=round(x.top3.mean(), 3), splitHalf=round(np.corrcoef(x.odd, x.even)[0, 1], 3))


if __name__ == '__main__':
    P = json.loads((HERE.parent / 'params' / 'room.json').read_text()); out = dict(_meta=dict(label='REAL (descriptive); "by chance" columns SYNTHETIC: identical managers drawn from the fitted model', unit='season; t interval over seasons'), kinds={}, counts={}, habits={}, results={})
    A, B, S = V.load_bbm(2021), V.load_bbm(2022), V.load_sfb(); rows = []
    for name, D, dr, key, sf in (('best ball 2021', A, np.arange(1500), 'sharp', 0), ('best ball 2022', B, np.arange(1500), 'sharp', 0), ('managed superflex 2016-2021', S, np.arange(len(S['off']) - 1), 'managed', 1)):
        real = teams(D, dr, order_of(D, dr)); sim = teams(D, dr, simulate(D['off'], D['pos'], D['adp'], D['team'], D['N'], D['T'], D['sqb'], P[key]['gamma'], D['cap'], np.array(P[key]['theta']), np.asarray(dr), 5))
        a, b = kinds(real, sf).mean(), kinds(sim, sf).mean(); out['kinds'][name] = {k: dict(real=round(a[k], 3), byChance=round(b[k], 3)) for k in a.index}
        out['habits'][name] = dict(real=habits(real), byChance=habits(sim), teams=len(real)); out['counts'][name] = {k: round(real[k].mean(), 2) for k in ('nQB', 'nRB', 'nWR', 'nTE')}
        real['season'] = np.asarray(D['year'])[real.d]; real['src'] = 'managed' if sf else 'bestBall'
        if not sf:
            pt = D['points'][real.d, real.t]; real['y'] = 100 * (pt / np.nanmean(D['points'][real.d], axis=1) - 1)
        else:
            d = pd.read_parquet(R / 'sfb.parquet'); dv = pd.factorize(d.sort_values(['year', 'dv', 'adp'], kind='stable').dv)[1]; key2 = pd.Series(dv).str.split('-', expand=True)
            fr = d[d.pick <= 264].groupby('dv').franchise_id.unique().map(lambda v: np.sort(v[~np.isnan(v)]))
            st = pd.concat([pd.read_parquet(p).assign(year=int(p.split('year=')[1][:4])) for p in glob.glob(f'{V_MFL}/scottfishbowl/standings/**/*.parquet', recursive=True)])
            for c in ('league_id', 'franchise_id', 'allplay_winpct'): st[c] = pd.to_numeric(st[c], errors='coerce')
            w = st.set_index(['year', 'league_id', 'franchise_id']).allplay_winpct.to_dict(); names = [dv[i] for i in real.d]
            real['y'] = [100 * w.get((int(n.split('-')[0]), int(n.split('-')[1]), int(fr[n][t])), np.nan) if t < len(fr[n]) else np.nan for n, t in zip(names, real.t)]
        rows.append(real)
    for src, sf, unit in (('bestBall', 0, 'roster points, % above the draft average'), ('managed', 1, 'all-play win rate, percentage points above the same slot')):
        x = pd.concat([r for r in rows if r.src.iloc[0] == src]); x = x[x.y.notna()].copy(); x['y'] -= x.groupby(['season', 'slot']).y.transform('mean'); K = kinds(x, sf); res = {}
        for k in K:
            by = {}
            m = K[k].to_numpy(); yy = x.y.to_numpy(); ss = x.season.to_numpy()
            for s in np.unique(ss):
                q = ss == s; by[int(s)] = [round(float(yy[q & m].mean() - yy[q & ~m].mean()), 2) if (q & m).sum() >= 30 else None, int((q & m).sum())]
            v = np.array([z[0] for z in by.values() if z[0] is not None]); n = len(v)                       # a season counts only with 30 such teams or more
            if n < 2: continue
            h = tdist.ppf(.975, n - 1) * v.std(ddof=1) / np.sqrt(n)
            res[k] = dict(bySeason=by, mean=round(v.mean(), 2), interval=[round(v.mean() - h, 2), round(v.mean() + h, 2)], seasonsBetter=int((v > 0).sum()), seasons=n)
        out['results'][src] = dict(unit=unit, builds=res)
    (HERE.parent / 'results' / 'builds.json').write_text(json.dumps(out, indent=1, default=float))
    for a, b in out['kinds'].items(): print(a, {k[:28]: (v['real'], v['byChance']) for k, v in b.items()}, out['habits'][a], out['counts'][a])
    for a, b in out['results'].items():
        for k, v in b['builds'].items(): print(a, k[:44], [z[0] for z in v['bySeason'].values()], 'mean', v['mean'], v['interval'], v['seasonsBetter'], '/', v['seasons'], 'n', sum(z[1] for z in v['bySeason'].values()))
