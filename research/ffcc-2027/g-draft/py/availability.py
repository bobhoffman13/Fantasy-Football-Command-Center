"""Will he last until my next pick? Fitted on REAL drafts, tested on REAL drafts of a later year.

  python -W ignore research/ffcc-2027/g-draft/py/availability.py            # needs py/real_prep.py first

Best ball: fitted on 2021 (Underdog, ADP on the screen), tested on 2022. Managed Superflex (Scott Fish Bowl, no ADP on the screen,
market rank = average pick in the other divisions of that year): fitted on 2016 to 2019, tested on 2020 and 2021.

Choice model: at every pick the chance of player i is proportional to exp(utility). Utility falls with the distance between his ADP and the
current pick (measured in units of pick^gamma, because late picks are looser), and changes with the picking team's roster, with a run on the
position, and with that team's habit of reaching. Survival to my next pick follows from one pass over the picks in between.
Writes results/availability.json and params/room.json (aggregates only).
"""
import json, os, sys, time
from pathlib import Path
import numpy as np
import pandas as pd
import numba as nb
from scipy.stats import norm

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'shared' / 'py'))
REAL = Path(os.environ.get('FFCC_DRAFT_TMP', '/tmp/g-draft')) / 'real'
NAMES = ['reach', 'log reach', 'fallen', 'log fallen', 'no ADP', 'RB count above room', 'WR count above room', 'QB starters filled', 'QB spare already',
         'TE starter filled', 'TE spare already', 'QB missing late', 'TE missing late', 'three in a row', 'count in last six', 'reach x team habit', 'K filled']
NF = len(NAMES)
ADP, NEED, RUN, HABIT = [0, 1, 2, 3, 4], [5, 6, 7, 8, 9, 10, 11, 12, 16], [13, 14], [15]
WINDOW = 90


@nb.njit(cache=False, fastmath=True)
def feats(x, a, pos, p, pg, rf, n, room, sqb, run3, six, habit, cap):
    d = (a - p) / pg
    for k in range(NF):
        x[k] = 0.0
    if d > 0:
        x[0] = d; x[1] = np.log1p(d); x[15] = d * habit
    else:
        x[2] = -d; x[3] = np.log1p(-d)
    if a > cap: x[4] = 1.0
    if pos == 1: x[5] = n - room
    elif pos == 2: x[6] = n - room
    elif pos == 0:
        f = min(1.0, max(0.0, n - sqb + 1)); x[7] = f; x[8] = min(1.0, max(0.0, n - sqb)); x[11] = (1 - f) * max(0.0, rf - 0.4)
    elif pos == 3:
        f = min(1.0, max(0.0, n)); x[9] = f; x[10] = min(1.0, max(0.0, n - 1)); x[12] = (1 - f) * max(0.0, rf - 0.4)
    elif pos == 4: x[16] = min(1.0, max(0.0, n))
    x[13] = run3; x[14] = six


@nb.njit(cache=False, fastmath=True)
def fit_pass(off, pos, pick, adp, teamat, N, T, sqb, g, cap, th, idx, drafts, want_h):
    """Log-likelihood, gradient, Hessian and per-draft gradient of the conditional logit."""
    m = len(idx); ll = 0.0; cnt = 0
    G = np.zeros((len(drafts), m)); H = np.zeros((m, m)); LL = np.zeros(len(drafts))
    x = np.zeros(NF); X = np.zeros((WINDOW + 1, m)); u = np.zeros(WINDOW + 1); xb = np.zeros(m)
    for k in range(len(drafts)):
        d = drafts[k]; a0, a1 = off[d], off[d + 1]
        n = np.zeros((T, 6)); last = np.full(6, -1); hs = np.zeros(T); hn = np.zeros(T)
        lo = a0
        for p in range(1, N + 1):
            t = teamat[d, p]
            pg = p ** g; rf = p / N
            while lo < a1 and pick[lo] < p: lo += 1
            c = 0; ch = -1; mx = -1e300
            for i in range(lo, a1):
                if pick[i] < p: continue
                mine = pick[i] == p
                if c >= WINDOW and not mine: continue
                q = pos[i]; run3 = 1.0 if last[0] == q and last[1] == q and last[2] == q else 0.0
                six = 0.0
                for z in range(6): six += last[z] == q
                rm = 0.0
                for z in range(T): rm += n[z, q]
                feats(x, adp[i], q, p, pg, rf, n[t, q] if t >= 0 else rm / T, rm / T, sqb, run3, six, hs[t] / (hn[t] + 4.0) if t >= 0 else 0.0, cap)
                v = 0.0
                for z in range(m): X[c, z] = x[idx[z]]; v += th[z] * x[idx[z]]
                u[c] = v; mx = max(mx, v)
                if mine: ch = c
                c += 1
                if c > WINDOW or (ch >= 0 and c >= WINDOW): break
            if ch < 0: continue
            s = 0.0
            for i in range(c): u[i] = np.exp(u[i] - mx); s += u[i]
            LL[k] += np.log(u[ch] / s); cnt += 1
            if want_h:
                xb[:] = 0
                for i in range(c):
                    w = u[i] / s
                    for z in range(m): xb[z] += w * X[i, z]
                for i in range(c):
                    w = u[i] / s
                    for z in range(m):
                        e = w * (X[i, z] - xb[z])
                        for y in range(z + 1): H[z, y] += e * (X[i, y] - xb[y])
                for z in range(m): G[k, z] += X[ch, z] - xb[z]
            # state update with the real pick
            for i in range(lo, a1):
                if pick[i] == p:
                    for z in range(5, 0, -1): last[z] = last[z - 1]
                    last[0] = pos[i]
                    if t >= 0:
                        n[t, pos[i]] += 1; hs[t] += min(3.0, max(0.0, (adp[i] - p) / pg)) - 0.45; hn[t] += 1
                    break
    return LL, cnt, G, H


def fit(D, idx, g, drafts, iters=9):
    idx = np.array(idx); th = np.zeros(len(idx))
    for i, k in enumerate(idx):
        th[i] = {0: -1.0, 2: 0.5}.get(int(k), 0.0)
    for _ in range(iters):
        LL, n, G, H = fit_pass(D['off'], D['pos'], D['pick'], D['adp'], D['team'], D['N'], D['T'], D['sqb'], g, D['cap'], th, idx, drafts, True)
        H = H + H.T - np.diag(np.diag(H)) + 1e-3 * np.eye(len(idx))
        st = np.linalg.solve(H, G.sum(0)); th = th + np.clip(st, -2, 2)
        if np.abs(st).max() < 1e-4: break
    Hi = np.linalg.inv(H); se = np.sqrt(np.diag(Hi @ (G.T @ G) @ Hi))
    full = np.zeros(NF); full[idx] = th; sef = np.zeros(NF); sef[idx] = se
    return full, sef, LL.sum() / n


def loglik(D, th, g, drafts):
    LL, n, _, _ = fit_pass(D['off'], D['pos'], D['pick'], D['adp'], D['team'], D['N'], D['T'], D['sqb'], g, D['cap'], th, np.arange(NF), drafts, False)
    return LL, n


SC = np.array([0.35, 0.5, 0.7, 1.0, 1.4, 2.0, 2.8])


@nb.njit(cache=False, fastmath=True)
def survive(off, pos, pick, adp, adpx, teamat, N, T, sqb, g, cap, th, drafts, live, prior, CAND, out, meta):
    """For every own pick c of every seat: chance that each of the CAND best available (by ADP) is still there at the seat's next pick.
    adp = list used by the model, adpx = list that defines the candidates (always the real ADP). live: learn the room's sharpness as it drafts."""
    x = np.zeros(NF); r = 0; S = np.zeros(600); u = np.zeros(600); U = np.zeros((7, WINDOW)); ids = np.zeros(600, np.int64)
    for k in range(len(drafts)):
        d = drafts[k]; a0, a1 = off[d], off[d + 1]
        n = np.zeros((T, 6)); last = np.full(6, -1); hs = np.zeros(T); hn = np.zeros(T); lg = np.zeros(7)
        for z in range(7): lg[z] = -0.5 * (np.log(SC[z]) / prior) ** 2
        for c in range(1, N + 1):
            t = teamat[d, c]
            if live:                                                   # score this pick under seven sharpness levels, before the state moves on
                pg = c ** g; mm = 0; ch = -1
                for i in range(a0, a1):
                    if pick[i] < c: continue
                    if mm >= WINDOW: break
                    q = pos[i]; rm = 0.0
                    for z in range(T): rm += n[z, q]
                    feats(x, adp[i], q, c, pg, c / N, n[t, q] if t >= 0 else rm / T, rm / T, sqb, 0.0, 0.0, 0.0, cap)
                    base = th[0] * x[0] + th[1] * x[1] + th[2] * x[2] + th[3] * x[3]; rest = 0.0
                    for z in range(4, NF): rest += th[z] * x[z]
                    for z in range(7): U[z, mm] = SC[z] * base + rest
                    if pick[i] == c: ch = mm
                    mm += 1
                if ch >= 0:
                    for z in range(7):
                        mx = -1e300; s = 0.0
                        for i in range(mm): mx = max(mx, U[z, i])
                        for i in range(mm): s += np.exp(U[z, i] - mx)
                        lg[z] += U[z, ch] - mx - np.log(s)
            for i in range(a0, a1):
                if pick[i] == c:
                    for z in range(5, 0, -1): last[z] = last[z - 1]
                    last[0] = pos[i]
                    if t >= 0: n[t, pos[i]] += 1; hs[t] += min(3.0, max(0.0, (adp[i] - c) / c ** g)) - 0.45; hn[t] += 1
                    break
            if t < 0: continue
            nx = c + 1
            while nx <= N and teamat[d, nx] != t: nx += 1
            if nx > N or nx == c + 1: continue
            sc = 1.0
            if live:
                mx = lg.max(); s = 0.0; v = 0.0
                for z in range(7): w = np.exp(lg[z] - mx); s += w; v += w * np.log(SC[z])
                sc = np.exp(v / s)
            mm = 0
            for i in range(a0, a1):                                    # rows are sorted by adpx; the model window follows its own list
                if pick[i] > c: ids[mm] = i; S[mm] = 1.0; mm += 1
                if mm >= WINDOW + 30: break
            nn = n.copy()
            for q in range(c + 1, nx):
                tq = teamat[d, q]; pg = q ** g; mx = -1e300; s = 0.0
                first = q == c + 1
                for j in range(mm):
                    i = ids[j]; po = pos[i]; rm = 0.0
                    for z in range(T): rm += nn[z, po]
                    run3 = 1.0 if first and last[0] == po and last[1] == po and last[2] == po else 0.0
                    six = 0.0
                    if th[14] != 0:
                        for z in range(max(0, 6 - (q - c - 1))): six += last[z] == po
                        six += min(6, q - c - 1) * 0.25
                    feats(x, adp[i], po, q, pg, q / N, nn[tq, po] if tq >= 0 else rm / T, rm / T, sqb, run3, six, hs[tq] / (hn[tq] + 4.0) if tq >= 0 else 0.0, cap)
                    v = sc * (th[0] * x[0] + th[1] * x[1] + th[2] * x[2] + th[3] * x[3])
                    for z in range(4, NF): v += th[z] * x[z]
                    u[j] = v; mx = max(mx, v)
                for j in range(mm): u[j] = S[j] * np.exp(u[j] - mx); s += u[j]
                for j in range(mm):
                    w = u[j] / s; S[j] -= w
                    if tq >= 0: nn[tq, pos[ids[j]]] += w
            for j in range(min(mm, CAND)):
                i = ids[j]
                out[r] = S[j]; meta[r, 0] = k; meta[r, 1] = c; meta[r, 2] = nx; meta[r, 3] = pos[i]; meta[r, 4] = adpx[i]; meta[r, 5] = 1.0 if pick[i] >= nx else 0.0; meta[r, 6] = j; meta[r, 7] = adp[i]
                r += 1
    return r


@nb.njit(cache=False)
def direct_x(off, pos, pick, adp, teamat, N, T, drafts, meta, R, X):
    """Features for the boosted-tree benchmark: everything the choice model sees, as numbers known at pick c."""
    k0 = -1; n = np.zeros((T, 6)); done = 0; last = np.full(6, -1); dev = 0.0
    byp = np.zeros(N + 2, np.int64)
    for r in range(R):
        k = int(meta[r, 0]); c = int(meta[r, 1]); nx = int(meta[r, 2]); po = int(meta[r, 3]); a = meta[r, 7]; d = drafts[k]
        if k != k0:
            k0 = k; n[:] = 0; done = 0; last[:] = -1; dev = 0.0; byp[:] = -1
            for i in range(off[d], off[d + 1]):
                if pick[i] <= N: byp[pick[i]] = i
        while done < c:
            done += 1; i = byp[done]
            if i >= 0:
                for z in range(5, 0, -1): last[z] = last[z - 1]
                last[0] = pos[i]; dev += min(3.0, abs(adp[i] - done) / done ** 0.7)
                if teamat[d, done] >= 0: n[teamat[d, done], pos[i]] += 1
        none = 0; two = 0
        for q in range(c + 1, nx):
            tq = teamat[d, q]
            if tq >= 0: none += n[tq, po] == 0; two += n[tq, po] >= 2
        six = 0; tr = 0
        for z in range(6): six += last[z] == po
        for z in range(3): tr += last[z] == po
        v = (a, a - c, a - nx, float(nx - c - 1), float(c), float(po), meta[r, 6], none / max(1, nx - c - 1), two / max(1, nx - c - 1), float(six), float(tr), dev / c, (a - nx) / c ** 0.7)
        for z in range(13): X[r, z] = v[z]


def load_bbm(year, table='adp'):
    z = np.load(REAL / f'bbm_{year}.npz'); T, N = 12, 216
    off = np.r_[0, np.cumsum(np.bincount(z['draft']))]
    p = np.arange(1, N + 1); r = (p - 1) // T; s = (p - 1) % T
    row = np.r_[-1, np.where(r % 2 == 0, s, T - 1 - s)]
    D = dict(off=off, pos=z['pos'].astype(np.int64), pick=z['pick'].astype(np.int64), adp=z['adp'].astype(float), team=np.tile(row, (len(off) - 1, 1)), N=N, T=T, sqb=1, cap=215.5,
             points=z['points'], pid=z['pid'], names=z['names'], day0=str(z['day0']), day=z['meta'][:, 1], year=np.full(len(off) - 1, year))
    return D


def load_sfb():
    d = pd.read_parquet(REAL / 'sfb.parquet').sort_values(['year', 'dv', 'adp'], kind='stable').reset_index(drop=True)
    key = d.dv.astype('category'); dv = pd.factorize(d.dv)[0]; off = np.r_[0, np.cumsum(np.bincount(dv))]; N = 264
    team = np.full((len(off) - 1, N + 1), -1)
    f = d.pick <= N; fr = d[f].groupby('dv').franchise_id.transform(lambda s: pd.factorize(s, sort=True)[0]).to_numpy()
    team[dv[f], d.pick[f].to_numpy()] = np.where(fr < 12, fr, -1)
    return dict(off=off, pos=d.pos.to_numpy(np.int64), pick=d.pick.to_numpy(np.int64), adp=d.adp.to_numpy(float), team=team, N=N, T=12, sqb=2, cap=258.0, year=d.groupby(dv).year.first().to_numpy())


def expert_list(D, year):
    """The same drafts seen by somebody who only has the expert consensus of the day (kickers and defences removed), not the site's ADP."""
    import re
    import ffdata as f
    e = pd.read_parquet(f'{f.DATA}/dp/db_fpecr.parquet', columns=['ecr_type', 'fp_page', 'player', 'pos', 'ecr', 'scrape_date'])
    e['scrape_date'] = pd.to_datetime(e.scrape_date)
    nm = lambda s: re.sub(r'\b(jr|sr|ii|iii|iv|v)\b', '', re.sub(r'[^a-z ]', '', str(s).lower().replace('-', ' '))).replace(' ', '')
    have = {}
    for typ in ('bo', 'ro'):
        x = e[(e.ecr_type == typ) & e.pos.isin(['QB', 'RB', 'WR', 'TE']) & e.scrape_date.between(f'{year}-04-01', f'{year}-09-15')]
        if x.scrape_date.nunique() >= 5: have[typ] = x
    typ = 'bo' if 'bo' in have else 'ro'; x = have[typ].assign(k=lambda q: q.player.map(nm))
    page = x.fp_page.value_counts().index[0]; x = x[x.fp_page == page]
    days = x.scrape_date.drop_duplicates().sort_values().to_numpy('datetime64[ns]'); idx = {k: i for i, k in enumerate(map(nm, D['names']))}
    tab = np.full((len(days), len(D['names'])), 300.0)
    for j, t in enumerate(days):
        q = x[x.scrape_date == t].sort_values('ecr').drop_duplicates('k'); q = q.assign(r=np.arange(1, len(q) + 1)); q = q[q.k.isin(idx)]
        tab[j, [idx[k] for k in q.k]] = q.r
    dd = pd.Timestamp(D['day0']) + pd.to_timedelta(D['day'], unit='D'); dd = np.asarray(dd, 'datetime64[ns]'); j = np.clip(np.searchsorted(days, dd, side='right') - 1, 0, None)
    drow = np.repeat(np.arange(len(D['off']) - 1), np.diff(D['off']))
    return tab[j[drow], D['pid']], dict(type=typ, page=str(page), snapshots=len(days), ageDays=float(np.median((dd - days[j]) / np.timedelta64(1, 'D'))))


def score(p, y, k, nd, rng, ref=None):
    """Brier and log loss with 95% intervals from resampling whole drafts; ref: difference to a reference forecast."""
    q = np.clip(p, 0.005, 0.995); b = np.bincount(k, (p - y) ** 2, nd); l = np.bincount(k, -(y * np.log(q) + (1 - y) * np.log(1 - q)), nd); n = np.bincount(k, minlength=nd)
    W = rng.multinomial(nd, np.full(nd, 1 / nd), 400); o = dict(brier=round(b.sum() / n.sum(), 4), logLoss=round(l.sum() / n.sum(), 4), n=int(n.sum()), drafts=int((n > 0).sum()))
    if ref is not None:
        rb = np.bincount(k, (ref - y) ** 2, nd); df = (W @ (b - rb)) / (W @ n)
        o['brierMinusNormal'] = [round((b - rb).sum() / n.sum(), 4), *np.round(np.percentile(df, [2.5, 97.5]), 4).tolist()]
    return o


def spread(D, drafts):
    a, dlt = [], []
    for d in drafts:
        s = slice(D['off'][d], D['off'][d + 1]); m = D['pick'][s] <= D['N']; a.append(D['adp'][s][m]); dlt.append(D['pick'][s][m] - D['adp'][s][m])
    a, dlt = np.concatenate(a), np.concatenate(dlt); m = a < D['cap'] - 30; a, dlt = a[m], dlt[m]
    b = np.digitize(a, [6, 12, 24, 36, 48, 72, 96, 120, 150, 180, 216]); A = np.array([a[b == i].mean() for i in np.unique(b)]); S = np.array([dlt[b == i].std() for i in np.unique(b)])
    c = np.polyfit(np.log(A), np.log(S), 1); return np.exp(c[1]), c[0], [dict(adp=round(x, 0), sd=round(y, 1)) for x, y in zip(A, S)]


def reliab(p, y):
    b = np.clip((p * 10).astype(int), 0, 9)
    return [dict(said=round(float(p[b == i].mean()), 3), happened=round(float(y[b == i].mean()), 3), n=int((b == i).sum())) for i in range(10) if (b == i).sum()]


def study(tr, te, trd, ted, label, extra=None, boosted=True, cand=24):
    rng = np.random.default_rng(7); t0 = time.time(); R = {}
    grid = {g: fit(tr, ADP, g, trd[:200], 6)[2] for g in (0.5, 0.6, 0.7, 0.8)}; g = max(grid, key=grid.get)
    M = {}
    for name, idx in (('ADP only', ADP), ('+ needs', ADP + NEED), ('+ needs + runs', ADP + NEED + RUN), ('+ needs + runs + habits', ADP + NEED + RUN + HABIT)):
        M[name] = fit(tr, idx, g, trd)
    base, nb_ = loglik(te, M['ADP only'][0], g, ted); W = rng.multinomial(len(ted), np.full(len(ted), 1 / len(ted)), 400)
    R['nextPick'] = {}
    for name, (th, se, ll) in M.items():
        L, n = loglik(te, th, g, ted); df = (W @ (L - base)) / (n / len(ted)) / len(ted)
        R['nextPick'][name] = dict(logLikPerPickHeldOut=round(L.sum() / n, 4), gainOverAdpOnly=[round((L - base).sum() / n, 4), *np.round(np.percentile(df, [2.5, 97.5]), 4).tolist()], picks=int(n))
    th, se, _ = M['+ needs + runs + habits']; R['coefficients'] = {NAMES[i]: [round(th[i], 3), round(se[i], 3)] for i in range(NF) if se[i] > 0}; R['gamma'] = g
    s0, s1, tab = spread(tr, trd); R['spreadTrain'] = tab; R['spreadTest'] = spread(te, ted)[2]; R['normalCurveSd'] = [round(s0, 3), round(s1, 3)]
    cap = len(ted) * te['T'] * (te['N'] // te['T']) * cand; runs = {}
    def go(th, live=False, prior=0.35, adp=None, D=te, dr=ted, c2=cap):
        o, m = np.zeros(c2), np.zeros((c2, 8)); n = survive(D['off'], D['pos'], D['pick'], D['adp'] if adp is None else adp, D['adp'], D['team'], D['N'], D['T'], D['sqb'], g, D['cap'], th, dr, live, prior, cand, o, m); return o[:n], m[:n]
    for name in M: runs['model: ' + name], meta = go(M[name][0])
    runs['model: + needs, learns the room'], _ = go(M['+ needs'][0], True)
    for name, (th2, live, prior, adp) in (extra or {}).items(): runs[name], _ = go(th2, live, prior, adp)
    k, c, nx, po, a, y = meta[:, 0].astype(int), meta[:, 1], meta[:, 2], meta[:, 3].astype(int), meta[:, 4], meta[:, 5]
    sd = s0 * np.maximum(a, 1) ** s1; up = 1 - norm.cdf((nx - .5 - a) / sd); dn = 1 - norm.cdf((c + .5 - a) / sd)
    P = {'rule: ADP later than my next pick': (a >= nx).astype(float), 'normal curve around ADP': up, 'normal curve, given he is still there': np.clip(up / np.maximum(dn, 1e-9), 0, 1), **runs}
    if boosted:
        import lightgbm as lgb
        bd = trd[-160:]; o1, m1 = go(M['ADP only'][0], D=tr, dr=bd, c2=len(bd) * 12 * (tr['N'] // 12) * cand); X1 = np.zeros((len(m1), 13)); X2 = np.zeros((len(meta), 13))
        direct_x(tr['off'], tr['pos'], tr['pick'], tr['adp'], tr['team'], tr['N'], 12, bd, m1, len(m1), X1); direct_x(te['off'], te['pos'], te['pick'], te['adp'], te['team'], te['N'], 12, ted, meta, len(meta), X2)
        b = lgb.train(dict(objective='binary', learning_rate=0.08, num_leaves=63, min_data_in_leaf=400, num_threads=1, verbose=-1, bagging_fraction=0.7, bagging_freq=1), lgb.Dataset(X1, m1[:, 5]), 160)
        P['boosted trees on everything'] = b.predict(X2, num_threads=1)
    ref = P['normal curve, given he is still there']; near = np.abs(a - nx) <= np.maximum(6, 0.15 * nx)
    R['survival'] = {n: dict(all=score(p, y, k, len(ted), rng, ref), closeCalls=score(p[near], y[near], k[near], len(ted), rng, ref[near])) for n, p in P.items()}
    best = P['model: + needs']; R['reliability'] = reliab(best, y); R['reliabilityNormal'] = reliab(ref, y)
    R['byGap'] = [dict(picksBetween=f'{lo}-{hi}', **{n: score(P[n][m], y[m], k[m], len(ted), rng)['brier'] for n in ('rule: ADP later than my next pick', 'normal curve, given he is still there', 'model: + needs')}, n=int(m.sum())) for lo, hi in ((1, 6), (7, 14), (15, 22)) for m in [(nx - c - 1 >= lo) & (nx - c - 1 <= hi)] if m.sum()]
    R['fell'] = [dict(fallenBy=f'{lo}+ units', said=round(float(best[m].mean()), 3), happened=round(float(y[m].mean()), 3), n=int(m.sum())) for lo, hi in ((0.5, 1), (1, 2), (2, 9)) for q in [(c - a) / np.maximum(c, 1) ** g] for m in [(q >= lo) & (q < hi)] if m.sum() > 200]
    R['draftsTrain'], R['draftsTest'] = len(trd), len(ted); print(label, 'seconds', round(time.time() - t0)); return R, M, g


@nb.njit(cache=False)
def run_effect(off, pos, pick, adp, teamat, N, T, sqb, g, cap, th, drafts, L):
    """After L picks in a row of one position: how often does the next pick follow, against what the model without runs expects? Per draft and position."""
    O = np.zeros((len(drafts), 6, 3)); x = np.zeros(NF)
    for k in range(len(drafts)):
        d = drafts[k]; n = np.zeros((T, 6)); last = np.full(6, -1)
        for p in range(1, N + 1):
            t = teamat[d, p]; q0 = last[0]; ok = q0 >= 0
            for z in range(L): ok = ok and last[z] == q0
            if ok:
                s = 0.0; h = 0.0; mm = 0; got = 0.0
                for i in range(off[d], off[d + 1]):
                    if pick[i] < p: continue
                    if mm >= WINDOW: break
                    mm += 1; q = pos[i]; rm = 0.0
                    for z in range(T): rm += n[z, q]
                    feats(x, adp[i], q, p, p ** g, p / N, n[t, q] if t >= 0 else rm / T, rm / T, sqb, 0.0, 0.0, 0.0, cap)
                    v = 0.0
                    for z in range(NF): v += th[z] * x[z]
                    v = np.exp(v); s += v
                    if q == q0: h += v
                    if pick[i] == p and q == q0: got = 1.0
                O[k, q0, 0] += got; O[k, q0, 1] += h / s; O[k, q0, 2] += 1
            for i in range(off[d], off[d + 1]):
                if pick[i] == p:
                    for z in range(5, 0, -1): last[z] = last[z - 1]
                    last[0] = pos[i]
                    if t >= 0: n[t, pos[i]] += 1
                    break
    return O


def runs_table(D, th, g, drafts):
    rng = np.random.default_rng(3); o = {}
    for L in (2, 3, 4):
        O = run_effect(D['off'], D['pos'], D['pick'], D['adp'], D['team'], D['N'], D['T'], D['sqb'], g, D['cap'], th, drafts, L)
        W = rng.multinomial(len(drafts), np.full(len(drafts), 1 / len(drafts)), 400)
        for q, nm in ((-1, 'any position'), (0, 'QB'), (1, 'RB'), (2, 'WR'), (3, 'TE')):
            x = O.sum(1) if q < 0 else O[:, q]
            if x[:, 2].sum() < 100: continue
            r = (W @ x[:, 0]) / (W @ x[:, 1]); o[f'{L} in a row, {nm}'] = dict(happened=round(x[:, 0].sum() / x[:, 2].sum(), 3), expected=round(x[:, 1].sum() / x[:, 2].sum(), 3), ratio=[round(x[:, 0].sum() / x[:, 1].sum(), 3), *np.round(np.percentile(r, [2.5, 97.5]), 3).tolist()], n=int(x[:, 2].sum()))
    return o


if __name__ == '__main__':
    out = dict(_meta=dict(label='REAL, held-out later year', source='Underdog Best Ball Mania 2021 (fit) and 2022 (test); Scott Fish Bowl 2016-2019 (fit), 2020-2021 (test) from dynastyprocess/data-mfl_public (CC0)',
                          candidates='the 24 best available by ADP at every pick of every seat, after that seat has picked; pairs of back-to-back picks are left out', intervals='95%, whole drafts resampled'))
    A, B = load_bbm(2021), load_bbm(2022); na, nb2 = len(A['off']) - 1, len(B['off']) - 1
    exp22, info = expert_list(B, 2022); exp21, _ = expert_list(A, 2021); Ax = dict(A, adp=exp21)
    trd = np.arange(500); ted = np.arange(700)
    thx = fit(Ax, ADP + NEED, 0.7, trd)[0]
    bb, Mb, gb = study(A, B, trd, ted, 'best ball', extra={'experts instead of ADP: + needs': (thx, False, 0.35, exp22), 'experts instead of ADP, learns the room': (thx, True, 0.35, exp22)})
    bb['expertList'] = info; bb['runs'] = runs_table(B, Mb['+ needs'][0], gb, np.arange(nb2)[:1500]); out['bestBall'] = bb
    S = load_sfb(); tr, te = np.where(S['year'] <= 2019)[0], np.where(S['year'] >= 2020)[0]; rng = np.random.default_rng(1); rng.shuffle(tr)
    sf, Ms, gs = study(S, S, tr, te, 'managed superflex', extra={'fitted on best ball, not adapted': (Mb['+ needs'][0], False, 0.7, None), 'fitted on best ball, learns the room': (Mb['+ needs'][0], True, 0.7, None)}, cand=24)
    sf['runs'] = runs_table(S, Ms['+ needs'][0], gs, te); out['managedSuperflex'] = sf
    (HERE.parent / 'results' / 'availability.json').write_text(json.dumps(out, indent=1, default=float))
    f4 = lambda v: [round(float(q), 4) for q in v]
    (HERE.parent / 'params' / 'room.json').write_text(json.dumps(dict(_meta=dict(source=out['_meta']['source'], method='conditional logit, see py/availability.py; utility of player i at pick p for team t', features=NAMES,
        caveats='best ball: ADP on the screen, 18 rounds, no kicker or defence; managed: Superflex, tight-end premium, 22 rounds, no ADP on the screen. Your own leagues sit somewhere in between: the engine learns the sharpness while the draft runs.'),
        sharp=dict(gamma=gb, theta=f4(Mb['+ needs'][0])), managed=dict(gamma=gs, theta=f4(Ms['+ needs'][0])), expertOnly=dict(gamma=0.7, theta=f4(thx))), indent=1))
    for n, r in (('BB', bb), ('SFB', sf)):
        print(n, 'gamma', r['gamma'], 'next pick', {a: b['gainOverAdpOnly'] for a, b in r['nextPick'].items()})
        for a, b in r['survival'].items(): print('  %-44s all %.4f %s close %.4f %s logloss %.3f' % (a, b['all']['brier'], b['all']['brierMinusNormal'][1:], b['closeCalls']['brier'], b['closeCalls']['brierMinusNormal'], b['all']['logLoss']))
        print('  coef', r['coefficients']); print('  rel', [(q['said'], q['happened']) for q in r['reliability']]); print('  normal', [(q['said'], q['happened']) for q in r['reliabilityNormal']])
        print('  runs', {a: (b['happened'], b['expected'], b['ratio'], b['n']) for a, b in r['runs'].items() if a[0] == '3'}); print('  gap', r['byGap']); print('  fell', r['fell'])
    print(info)
