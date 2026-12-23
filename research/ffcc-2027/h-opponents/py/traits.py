"""Which habits belong to the person? Share per event, k, and an out-of-sample race: league average, own raw average, shrunken average.

Pass rule, fixed before the first run: (1) the shrunken record beats the league average on the later year with a 95% interval above zero, and
(2) a normal manager shows enough events in one season for a weight n / (n + k) of at least one third. (1) without (2) = real but too slow. Else noise."""
from common import *
KL = 20.0   # how many events of the league it takes to trust the league's own average half (ASSUMED, same for all three predictors)


def seq(d, k, g):
    d = d.sort_values(['lg', 't', 'm'], kind='stable').reset_index(drop=True); a, b = d.groupby('lg').x, d.groupby(['lg', 'm']).x
    os, on = b.cumsum() - d.x, b.cumcount(); cs, cn = a.cumsum() - d.x, a.cumcount()
    lg = (cs - os + KL * g) / (cn - on + KL)
    return pd.DataFrame({'l': d.lg, 'm': d.m, 'y': d.x, 'n': on, 'lg': lg, 'raw': os / on.replace(0, np.nan), 'shr': (os + k * lg) / (on + k)})


def race(p, lo=3, hi=10 ** 9):
    q = p[p.n.between(lo, hi)]; e = lambda c: ((q.y - q[c]) ** 2).to_numpy(); v = float(((q.y - q.y.mean()) ** 2).mean())
    s, c = ci_ratio(e('lg') - e('shr'), e('lg'), q.l); s2, c2 = ci_ratio(e('lg') - e('raw'), e('lg'), q.l)
    return {'n': len(q), 'shrunk_vs_league': s, 'ci': c, 'raw_vs_league': s2, 'raw_ci': c2}


def breakeven(p):
    """First number of own earlier events from which the raw personal average predicts as well as the league average (monotone fit over n)."""
    q = p[p.n.ge(1)]; q = q.assign(d=(q.y - q.raw) ** 2 - (q.y - q.lg) ** 2, w=1 / q.n)      # expected difference = s2/n - t2: a line in 1/n
    X = np.c_[np.ones(len(q)), q.w]; b = np.linalg.lstsq(X, q.d, rcond=None)[0]
    return float(-b[1] / b[0]) if b[0] < 0 < b[1] else None


def spread_check(d, k, s2, first=(3, 5, 7)):
    """Is the claimed range s2 / (n + k) right? Later mean minus card = luck of the later weeks + what the card did not know. 1 = exact, above 1 = widen."""
    d = d.sort_values(['lg', 'm', 't']); d['n'] = d.groupby(['lg', 'm']).cumcount(); num, den, lg = [], [], []
    for n in first:
        a, b = d[d.n < n].groupby(['lg', 'm']).x.agg(['mean', 'size']), d[d.n >= n].groupby(['lg', 'm']).x.agg(['mean', 'size', 'var']); z = a[a['size'].eq(n)].join(b, rsuffix='_b').dropna(subset=['mean_b']); z = z[z.size_b >= 3]
        la, lb = d[d.n < n].groupby('lg').x.mean(), d[d.n >= n].groupby('lg').x.mean(); L_ = z.index.get_level_values(0); est = n * (z['mean'] - L_.map(la)) / (n + k); err = ((z.mean_b - L_.map(lb)) - est) ** 2 - z['var'].fillna(s2) / z.size_b
        num.append(err.to_numpy()); den.append(np.full(len(z), s2 / (n + k))); lg.append(L_.to_numpy())
    return ci_ratio(np.concatenate(num), np.concatenate(den), np.concatenate(lg), 500)


def nextyear(d, A, B, who, need=2):
    """Correlation of a franchise's league-centred habit from one league year to the next, for all, for kept names and for new names."""
    z = d.assign(c=d.x - d.groupby('lg').x.transform('mean')).groupby(['league_id', 'fr', 'year']).c.agg(['mean', 'size']).reset_index()
    x = z[z.year.eq(A)].merge(z[z.year.eq(B)], on=['league_id', 'fr'], suffixes=('_a', '_b')); x = x[(x.size_a >= need) & (x.size_b >= need)].merge(who[who.to.eq(B)], on=['league_id', 'fr'], how='left')
    def r_(q):
        g = q.assign(ab=q.mean_a * q.mean_b, aa=q.mean_a ** 2, bb=q.mean_b ** 2).groupby('league_id')[['ab', 'aa', 'bb']].sum().to_numpy(); f = lambda w: (w @ g[:, 0]) / np.sqrt((w @ g[:, 1]) * (w @ g[:, 2]))
        return {'r': f(np.ones(len(g))), 'ci': [float(v) for v in np.percentile([f(w) for w in draws(len(g), 600)], [2.5, 97.5])], 'n': len(q)}
    return {'all': r_(x), 'same_name': r_(x[x.same.eq(True)]), 'new_name': r_(x[x.same.eq(False)])} if len(x) > 200 else None


def tables():
    a = pd.read_parquet(TMP / 'pickups.parquet'); s = pd.read_parquet(TMP / 'trades.parquet'); k = pd.read_parquet(TMP / 'rookies.parquet'); out = {}
    ev = lambda d, x, t: pd.DataFrame({'league_id': d.league_id, 'fr': d.fr, 'year': d.year, 'lg': d.league_id * 10 + d.year % 10, 'm': d.fr, 'x': x, 't': t}).dropna(subset=['x'])
    u = a[a.pos.isin(POS)]
    for p in POS:
        w = u.assign(z=u.pos.eq(p).astype(float)).groupby(['league_id', 'year', 'fr', 'week']).agg(z=('z', 'mean')).reset_index(); out[f'picks up {p}'] = ev(w, w.z, w.week)
    # price against the same player in the same week in other leagues of the same format
    b = a[a.type.eq('BBID_WAIVER') & a.amount.notna()].copy(); b['y'] = np.log1p(100 * b.amount / b.budget); g = b.groupby(['year', 'week', 'player_id', 'sf']).y
    b['n'] = g.transform('size'); b['res'] = b.y - (g.transform('sum') - b.y) / (b.n - 1); b = b[b.n >= 6]; b.to_parquet(TMP / 'bids_res.parquet')
    w = b.groupby(['league_id', 'year', 'fr', 'week']).agg(res=('res', 'mean')).reset_index(); out['pays more than others for the same player (bids)'] = ev(w, w.res, w.week)
    w = b.groupby(['league_id', 'year', 'fr', 'week']).agg(y=('y', 'mean')).reset_index(); out['wins with high bids (share of budget, against the league)'] = ev(w, w.y, w.week)
    for p in POS:
        q = s[s.pl_in.gt(0)]; out[f'buys {p} in trades'] = ev(q, q[f'{p}_in'] / q.pl_in, q.ts); q = s[s.pl_out.gt(0)]; out[f'sells {p} in trades'] = ev(q, q[f'{p}_out'] / q.pl_out, q.ts)
    q = s[(s.pk_in + s.pk_out).gt(0)]; out['takes picks rather than gives them'] = ev(q, np.sign(q.pk_in - q.pk_out), q.ts)
    q = s[s.age_in.notna() & s.age_out.notna()]; out['buys older or younger players'] = ev(q, (q.age_in - q.age_out).clip(-8, 8), q.ts)
    out['bundles or splits (pieces in minus out)'] = ev(s, np.sign(s.pl_in + s.pk_in - s.pl_out - s.pk_out), s.ts)
    out['reaches in rookie drafts'] = ev(k, k.reach.clip(-1.5, 1.5), k.overall)
    z = pd.concat([pd.read_parquet(TMP / f'lineups_{y}.parquet') for y in (2019, 2020)]); out['starts a player who does not play'] = ev(z, z.out.gt(0).astype(float), z.week)
    return out


def main():
    who = pd.read_parquet(TMP / 'people.parquet'); res = {}
    for name, d in tables().items():
        A, B = (2020, 2021) if 'rookie' in name else (2019, 2020); tr, te = d[d.year.eq(A)], d[d.year.eq(B)]
        a, b = icc(tr), icc(te); k = min(max(a['k'], 0.5), 1e4); p = seq(te, k, float(tr.x.mean())); lgs = te.lg.nunique()
        n = te.groupby(['lg', 'm']).size(); n = np.r_[n.to_numpy(), np.zeros(max(0, lgs * 12 - len(n)))]
        rc = race(p); med = float(np.median(n)); o = {'train_year': A, 'test_year': B, 'share_train': a, 'share_test': {x: b[x] for x in ('share_of_one_event', 'ci', 'k', 'k_ci', 'events', 'managers', 'leagues')},
             'k_used': k, 'events_per_season_median': med, 'events_q25_q75': [float(np.percentile(n, 25)), float(np.percentile(n, 75))], 'weight_after_a_normal_season': med / (med + k),
             'raw_beats_league_from_n': breakeven(p), 'later_events_from_3': rc, 'by_n': {f'{x}-{y}': race(p, x, y) for x, y in ((1, 2), (3, 5), (6, 10), (11, 99)) if p.n.between(x, y).sum() > 400}, 'next_year': nextyear(d, A, B, who)}
        if name.startswith(('wins with', 'starts a')): o['claimed_spread_needed'] = spread_check(te, k, a['within_var']); print('   spread needed', o['claimed_spread_needed'], 'mean', round(float(te.x.mean()), 3))
        o['mean_event'] = float(te.x.mean()); o['verdict'] = 'noise' if rc['ci'][0] <= 0 else 'usable' if o['weight_after_a_normal_season'] >= 1 / 3 else 'real but too slow'; res[name] = o
        ny = o['next_year'] or {}; f3 = lambda v: '-' if v is None else f'{v:.2f}'
        print(f"{name[:49]:50}{a['share_of_one_event']:6.3f} {b['share_of_one_event']:6.3f} [{b['ci'][0]:.3f},{b['ci'][1]:.3f}] k {k:7.1f}/{b['k']:7.1f} med {med:4.0f} w {o['weight_after_a_normal_season']:.2f} be {f3(o['raw_beats_league_from_n'])} shr {100*rc['shrunk_vs_league']:6.2f}% [{100*rc['ci'][0]:.2f},{100*rc['ci'][1]:.2f}] raw {100*rc['raw_vs_league']:6.1f}% | yr {f3((ny.get('all') or {}).get('r'))} same {f3((ny.get('same_name') or {}).get('r'))} new {f3((ny.get('new_name') or {}).get('r'))} {o['verdict']}")
    save('traits.json', {'_meta': {'label': 'REAL', 'source': 'DynastyProcess MFL archive (CC0), 12-team dynasty leagues without best ball, 2019 to May 2021', 'pass_rule': __doc__.split('\n\n')[1],
         'unit': 'one event = one week with pick-ups, one trade, one rookie pick or one line-up week', 'intervals': '95%, leagues resampled'}, 'traits': res})


if __name__ == '__main__': main()
