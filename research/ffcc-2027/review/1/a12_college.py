"""Claim 6b: do college and athletic numbers add anything once the draft position is known? Own model: penalised logistic regression, trained only on earlier classes. Outcome built from raw points:
at least one of the first three seasons inside QB 24, RB 32, WR 44, TE 16 by points per game (8 games or more)."""
from lib1 import *
p = pd.read_parquet('/tmp/c-picks/cache/panel.parquet', columns=['cls', 'pick', 'gsis_id', 'name', 'pos', 'college', 'age_draft', 'wt', 'speed_score', 'agility', 'burst']); c = pd.read_parquet('/tmp/c-picks/cache/college.parquet')
P = points(1999, 2025); q = P.groupby(['gsis', 'season', 'pos']).pts.agg(['mean', 'size']).reset_index().query('size >= 8'); q['r'] = q.groupby(['season', 'pos'])['mean'].rank(ascending=False); q['ok'] = q.r <= q.pos.map({'QB': 24, 'RB': 32, 'WR': 44, 'TE': 16}); st = set(zip(q[q.ok].gsis, q[q.ok].season))
p = p[p.cls.between(2005, 2023) & p.pos.isin(SK)].copy(); p['y'] = [int(any((g, s) in st for s in range(k, k + 3))) for g, k in zip(p.gsis_id, p.cls)]
c['nm'] = c.player.map(norm); c['s'] = pd.to_numeric(c.season); c['dom'] = (c.rec_yds.fillna(0) / c.t_rec_yds.clip(lower=1) + c.rec_td.fillna(0) / c.t_rec_td.clip(lower=1)) / 2; c['rsh'] = c.rush_yds.fillna(0) / c.t_rush_yds.clip(lower=1); c['ypa'] = c.cmp_yds / (c.cmp_n + c.inc_n + c.int_n).clip(lower=1); c = c.sort_values(['nm', 's', 'dom']).drop_duplicates(['nm', 's'], keep='last'); L = {(a, b): i for i, (a, b) in enumerate(zip(c.nm, c.s))}; A = c[['dom', 'rsh', 'ypa']].to_numpy(float)
last = [A[L[(norm(n), k - 1)]] if (norm(n), k - 1) in L else [np.nan] * 3 for n, k in zip(p.name, p.cls)]; p[['dom', 'rsh', 'ypa']] = np.array(last); p = p[p.cls >= 2006]; F = ['age_draft', 'wt', 'speed_score', 'agility', 'burst', 'dom', 'rsh', 'ypa']
for f in F: z = p.groupby('pos')[f]; p['z_' + f] = ((p[f] - z.transform('mean')) / z.transform('std')).fillna(0).clip(-3, 3)
def X(d, full, cap=True):
    b = [(d.pos == s).astype(float) for s in SK]; lp = np.log(d.pick) - 4; m = b + ([lp * v for v in b] + [lp ** 2] if cap else []); return np.column_stack(m + ([d['z_' + f] * v for f in F for v in b] if full else []))
def fit(x, y, off, pen):                                       # Newton steps, ridge on every column of x, fixed offset
    w = np.zeros(x.shape[1])
    for _ in range(40): h = 1 / (1 + np.exp(-(off + x @ w))); H = (x * (h * (1 - h))[:, None]).T @ x + np.diag(pen); w = w + np.linalg.solve(H, x.T @ (y - h) - pen * w)
    return w
def loss(eta, y): h = np.clip(1 / (1 + np.exp(-eta)), .005, .995); return -(y * np.log(h) + (1 - y) * np.log(1 - h)).mean()
def stage(tr, te, cap, extra, pen):                            # first the draft position, then only what the college numbers add to it
    a, b = X(tr, False, cap).astype(float), X(te, False, cap).astype(float); w = fit(a, tr.y.to_numpy(float), np.zeros(len(a)), np.full(a.shape[1], .5)); e0, e1 = a @ w, b @ w
    if not extra: return loss(e1, te.y.to_numpy())
    f = lambda d: np.column_stack([d['z_' + f_] * v for f_ in F for v in [(d.pos == s_).astype(float) for s_ in SK]]); za, zb = f(tr), f(te); v = fit(za, tr.y.to_numpy(float), e0, np.full(za.shape[1], float(pen))); return loss(e1 + zb @ v, te.y.to_numpy())
o = {k: {} for k in ('pick alone against position only', 'numbers without the pick', 'numbers on top of the pick, weak penalty', 'numbers on top of the pick, strong penalty')}; n = 0
for y in range(2011, 2024):
    tr, te = p[p.cls <= y - 3], p[p.cls == y]; n += len(te); b0, b1 = stage(tr, te, False, False, 0), stage(tr, te, True, False, 0); o['pick alone against position only'][y] = b0 - b1; o['numbers without the pick'][y] = b0 - stage(tr, te, False, True, 20)
    o['numbers on top of the pick, weak penalty'][y] = b1 - stage(tr, te, True, True, 20); o['numbers on top of the pick, strong penalty'][y] = b1 - stage(tr, te, True, True, 100)
save('a12_college', {'players tested': n, 'starters': float(p.y.mean()), 'college numbers found': float(p.dom.notna().mean()), **{k: tci(pd.Series(v)) for k, v in o.items()}})
