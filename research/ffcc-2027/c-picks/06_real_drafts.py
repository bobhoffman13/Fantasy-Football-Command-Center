"""Real rookie drafts 2019-2021 (REAL): how far managers stray from the consensus order, and how likely a player is to last.

Data: public SafeLeagues rookie drafts (shared/py/realleagues.py, CC0). 12 teams, full PPR, many with TE premium; drafts start
three to eight days after the NFL Draft. Only drafts whose first 24 picks are at least 95% rookies of that year are used.
Two reference orders per class and format (1QB, Superflex):
  experts  FantasyPros order inside the class on the last snapshot before the draft started (1QB: rookie page; Superflex: overall
           Superflex page, which only exists for 2021)
  room     average pick in the OTHER drafts of the same class and format (leave one draft out): what the crowd itself thinks
Question: the N-th player of the reference order, is he still there when slot N+k is on the clock?
Writes results/real_drafts.json (aggregates only) and, outside the repository, the average pick per player for slots.py.
Run: python3 -W ignore research/ffcc-2027/c-picks/06_real_drafts.py
"""
import numpy as np
import pandas as pd
from scipy import optimize, stats
import lib as L
import rookie_window as R
import realleagues as rl

BANDS = [(1, 1), (2, 3), (4, 6), (7, 9), (10, 12), (13, 18), (19, 24), (25, 36)]
KS = (1, 2, 3, 4, 6, 8, 12)
END = 49                                   # 48 picks are observed in every draft; a player nobody took is "after 48"


def identity(d, x):
    """Player id shared with the consensus archive. Position is not used first: the league files carry today's position, which differs
    from draft-day position for some players (a receiver listed as a tight end), and a name+position join then loses them."""
    by_id = x.dropna(subset=['fp_id']).drop_duplicates('fp_id').set_index('fp_id').pid
    k = x.assign(k=x.key + '|' + x.pos).drop_duplicates('k').set_index('k').pid
    n = x.groupby('key').pid.agg(['nunique', 'first']); n = n[n['nunique'] == 1]['first']
    key = R.key(d.name)
    return d.fp_id.map(by_id).fillna((key + '|' + d.pos.fillna('')).map(k)).fillna(key.map(n)).fillna('m:' + key)


def clean_drafts(x):
    d = rl.drafts()
    d = d[~d.startup & d.overall.le(48) & d['size'].eq(12)].copy()
    d['rook'] = pd.to_numeric(d.draft_year, errors='coerce').eq(d.year)
    d['did'] = d.league_id.astype(str) + '-' + d.year.astype(str)
    ok = d[d.overall <= 24].groupby('did').rook.agg(['mean', 'size'])
    d = d[d.did.isin(ok.index[(ok['mean'] >= .95) & (ok['size'] >= 23)])]
    d['fmt'] = np.where(d.sf, 'sf', 'oneqb'); d['key'] = identity(d, x)
    # slot among rookies: a veteran or an empty pick uses up a slot in the room, so the real overall number is kept
    return d[d.rook].drop_duplicates(['did', 'key'])


def expert_order(x, year, fmt, when):
    page = 'rk' if fmt == 'oneqb' else 'sf'
    r = R.snap(x, page, 'before', when)
    if r is None:
        return None, None
    m = pd.read_parquet(L.CACHE / 'windows.parquet'); m = set(m[m.cls == year].pid)
    q = r[1][r[1].pid.isin(m)]
    return pd.Series(np.arange(1, len(q) + 1), index=q.pid.values), str(r[0].date())


def takes(d, x):
    """One row per (draft, player in a reference top 36): reference rank and the pick at which he went (END = not in the first 48)."""
    rows, dates = [], {}
    for (y, fmt), g in d.groupby(['year', 'fmt']):
        wide = g.pivot(index='did', columns='key', values='overall')
        filled = wide.fillna(END + 6.0)                                  # undrafted counts as pick 55 in the average only
        tot, n = filled.sum(), len(filled)
        loo = (tot - filled) / (n - 1)
        rk = loo.rank(axis=1, method='first')
        t = wide.fillna(END)
        a = pd.DataFrame(dict(N=rk.stack().astype(int), T=t.stack())).reset_index(); a = a[a.N <= 36]
        rows.append(a.assign(ref='room', year=y, fmt=fmt))
        start = pd.to_datetime(g.ts).min().tz_localize(None).normalize()
        e, dt = expert_order(x, y, fmt, start); dates[f'{y}_{fmt}'] = dict(drafts=n, starts=str(start.date()), expert_page=dt)
        if e is not None:
            dates[f'{y}_{fmt}']['expert_top24_never_drafted'] = int((~e.index[e <= 24].isin(wide.columns)).sum())
            e = e[e <= 36]; t2 = t.reindex(columns=e.index).fillna(END); t2.columns.name = 'key'
            b = t2.stack().rename('T').reset_index(); b['N'] = b.key.map(e).astype(int); rows.append(b.assign(ref='experts', year=y, fmt=fmt))
    return pd.concat(rows, ignore_index=True), dates


def last_table(t):
    """Share of drafts in which the N-th player is still there at slot N+k, per class; the range over classes is the honest spread."""
    out = {}
    for (ref, fmt), g in t.groupby(['ref', 'fmt']):
        out.setdefault(ref, {})[fmt] = {}
        for a, b in BANDS:
            q = g[g.N.between(a, b)]; r = dict(players_x_drafts=len(q), drafts=int(q.did.nunique()), classes=sorted(int(v) for v in q.year.unique()),
                                             gone_before_his_rank=float((q['T'] < q.N).mean()), median_shift=float((q['T'] - q.N).median()))
            for k in KS:
                ok = q[q.N + k <= 48]
                if ok.empty:
                    continue
                s = (ok['T'] >= ok.N + k); by = s.groupby(ok.year).mean()
                r[f'there_at_plus_{k}'] = dict(p=float(by.mean()), by_class={int(y): float(v) for y, v in by.items()})
            out[ref][fmt][f'{a}-{b}' if a != b else f'{a}'] = r
    return out


def spread(t):
    """How far the actual pick is from the reference rank: sd of log(T/N) with 'after 48' treated as censored (normal model)."""
    out = {}
    for (ref, fmt), g in t.groupby(['ref', 'fmt']):
        r = {}
        for a, b in BANDS:
            q = g[g.N.between(a, b)]; z = np.log(q['T'] / q.N).values; cens = q['T'].values >= END; lim = np.log((END - .5) / q.N).values

            def nll(p):
                m, s = p[0], np.exp(p[1]); return -(stats.norm.logpdf(z[~cens], m, s).sum() + stats.norm.logsf(lim[cens], m, s).sum())
            p = optimize.minimize(nll, [0, -1.], method='Nelder-Mead').x
            r[f'{a}-{b}' if a != b else f'{a}'] = dict(mean_log=float(p[0]), sd_log=float(np.exp(p[1])), not_in_first_48=float(cens.mean()))
        out.setdefault(ref, {})[fmt] = r
    return out


# ------------------------------------------------------------------ a small model for the engine
def prob_there(N, s, c):
    """P(the N-th player is still there when slot s is on the clock). Student-t on log(pick / rank) with a spread that depends on N."""
    N, s = np.asarray(N, float), np.asarray(s, float)
    sd = np.exp(c[0] + c[1] * np.log(N) + c[2] * np.log(N) ** 2)
    return np.where(s <= 1, 1.0, stats.t.sf((np.log(np.maximum(s - .5, .5) / N) - c[3]) / sd, 4))


def fit_model(t):
    s = np.arange(2, 49); N = np.arange(1, 37)
    cnt = np.zeros((36, 47)); hit = np.zeros((36, 47))
    for y, g in t.groupby('year'):                                  # every class weighs the same, whatever its number of drafts
        w = 1 / g.did.nunique()
        for n, q in g.groupby('N'):
            v = np.sort(q['T'].values); cnt[n - 1] += w * len(v); hit[n - 1] += w * (len(v) - np.searchsorted(v, s, side='left'))
    G, S_ = np.meshgrid(N, s, indexing='ij'); near = (S_ >= G * .4) & (S_ <= G * 3 + 3)

    def loss(c):
        p = np.clip(prob_there(G, S_, c), 1e-4, 1 - 1e-4); return -((hit * np.log(p) + (cnt - hit) * np.log(1 - p)) * near).sum() / (cnt * near).sum()
    r = optimize.minimize(loss, [-1.5, 0.0, 0.0, 0.0], method='Nelder-Mead', options=dict(maxiter=3000, xatol=1e-4, fatol=1e-7))
    return r.x, r.fun


def check_model(t):
    """Leave one class out: Brier score of the model against two simple rules on the events that matter (slot N+1 to N+12)."""
    out = []
    for y in sorted(t.year.unique()):
        tr, te = t[t.year != y], t[t.year == y]
        if tr.empty:
            continue
        c, _ = fit_model(tr); rows = []
        for k in KS:
            q = te[te.N + k <= 48]; yv = (q['T'] >= q.N + k).astype(float).values
            base = (tr[tr.N + k <= 48].pipe(lambda z: (z['T'] >= z.N + k))).mean()
            rows.append((len(q), ((prob_there(q.N, q.N + k, c) - yv) ** 2).mean(), ((base - yv) ** 2).mean(), (yv ** 2).mean(), float(prob_there(q.N, q.N + k, c).mean()), float(yv.mean())))
        a = np.array(rows); w = a[:, 0] / a[:, 0].sum()
        out.append(dict(test_class=int(y), brier_model=float(w @ a[:, 1]), brier_same_chance_for_every_rank=float(w @ a[:, 2]), brier_order_is_exact=float(w @ a[:, 3]), predicted=float(w @ a[:, 4]), observed=float(w @ a[:, 5])))
    return out


def format_shift(d):
    """How much earlier a position goes when the format changes, same class: TE premium against none, Superflex against 1QB.
    Mean difference in average pick over players of that position who go in the first 36 picks of either format (undrafted = 55)."""
    out = {}
    avg = lambda q: (lambda w: w.mean())(q.pivot(index='did', columns='key', values='overall').fillna(END + 6.0))
    pos = d.drop_duplicates('key').set_index('key').pos
    for nm, split, inside in (('TE premium', 'tep', 'sf'), ('Superflex', 'sf', None)):
        rows = []
        for k, q in d.groupby(['year', inside] if inside else ['year']):
            a, b = q[q[split].astype(bool)], q[~q[split].astype(bool)]
            if min(a.did.nunique(), b.did.nunique()) < 15:
                continue
            A, B = avg(a), avg(b); z = pd.concat([A, B], axis=1, keys=['a', 'b']).fillna(END + 6.0); z = z[z.min(axis=1) <= 36]; z['pos'] = pos.reindex(z.index); g = (z.a - z.b).groupby(z.pos).mean()
            rows.append(dict(group='-'.join(str(int(v)) for v in (k if isinstance(k, tuple) else (k,))), drafts=[int(a.did.nunique()), int(b.did.nunique())], **{p: float(g[p]) for p in L.POS if p in g}))
        out[nm] = dict(rows=rows, mean={p: float(np.mean([r[p] for r in rows if p in r])) for p in L.POS} if rows else None, note='negative = drafted earlier; picks')
    return out


def averages(d):
    """Average pick per player, class and format (undrafted = 55); written outside the repository."""
    out = []
    for (y, fmt), g in d.groupby(['year', 'fmt']):
        w = g.pivot(index='did', columns='key', values='overall').fillna(END + 6.0); m = w.mean()
        i = g.drop_duplicates('key').set_index('key')
        out.append(pd.DataFrame(dict(cls=y, fmt=fmt, key=m.index, avg_pick=m.values, drafted_share=(w <= 48).mean().values, gsis_id=i.gsis_id.reindex(m.index).values, fp_id=i.fp_id.reindex(m.index).values, pos=i.pos.reindex(m.index).values, drafts=len(w))))
    a = pd.concat(out, ignore_index=True); a.to_parquet(L.CACHE / 'real_adp_2019_2021.parquet'); return a


def main():
    x = R.store(); d = clean_drafts(x); a = averages(d); t, dates = takes(d, x)
    res = {'_meta': dict(evidence='REAL', source='SafeLeagues rookie drafts 2019-2021 (dynastyprocess/data-mfl_public, CC0)', drafts=int(d.did.nunique()), by_class_and_format=dates,
                         warning='Three classes, one operator, 12 teams, full PPR, drafts in the first week after the NFL Draft. "p" is the mean of the class averages.')}
    res['still_there'] = last_table(t); res['spread_log_pick_over_rank'] = spread(t); res['model'] = {}
    for (ref, fmt), g in t.groupby(['ref', 'fmt']):
        c, l = fit_model(g); res['model'].setdefault(ref, {})[fmt] = dict(coefficients=c.tolist(), log_loss=float(l), leave_one_class_out=check_model(g))
    res['model']['form'] = 'P(there at slot s | rank N) = P(t4 > (ln((s-0.5)/N) - c3) / exp(c0 + c1 ln N + c2 ln(N)^2))'
    # how close are experts and room to each other, and to one single draft?
    q = t[t.N <= 24]; res['typical_miss_top24'] = {f'{r}_{fm}_{int(y)}': dict(mean_abs_picks=float((g['T'] - g.N).abs().mean()), median_abs_picks=float((g['T'] - g.N).abs().median())) for (r, fm, y), g in q.groupby(['ref', 'fmt', 'year'])}
    res['format_shift'] = format_shift(d); L.save('real_drafts.json', res); return res, a


if __name__ == '__main__':
    r, a = main(); print(L.clean(r['format_shift']))
    print(r['_meta']['drafts'], r['_meta']['by_class_and_format'])
    for ref in r['still_there']:
        for fm, z in r['still_there'][ref].items():
            print('==', ref, fm)
            for b, v in z.items():
                print(f"  rank {b:6s} n{v['players_x_drafts']:6d} gone before {v['gone_before_his_rank']:.2f} |", ' '.join(f"+{k} {v[f'there_at_plus_{k}']['p']:.2f}[{'/'.join(f'{u:.2f}' for u in v[f'there_at_plus_{k}']['by_class'].values())}]" for k in KS if f'there_at_plus_{k}' in v), '| sd log', round(r['spread_log_pick_over_rank'][ref][fm][b]['sd_log'], 2))
            m = r['model'][ref][fm]; print('   model', np.round(m['coefficients'], 3), m['leave_one_class_out'])
    print(r['typical_miss_top24'])
