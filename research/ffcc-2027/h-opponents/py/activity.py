"""Activity as a trait: how often a manager picks up players and trades, against the average of his own league.
Card number = (seen + k) / (expected + k); expected = what the average rival did in the same weeks. k and the fading of old events are fitted on the
earlier year and tested on the later one. Then: manager changes, the same person in other leagues, and whom to approach first."""
from common import *
KS = [0.1, 0.25, 0.5, 1, 1.5, 2, 3, 4, 6, 8, 12, 20, 40]; DS = [1, 0.97, 0.94, 0.9, 0.85, 0.75, 0.6]


def grid(d, lgs, T, col):
    """Y[league, manager, time] of event counts."""
    i = pd.Series(np.arange(len(lgs)), index=lgs); Y = np.zeros((len(lgs), 12, T), np.float32); d = d[d.lg.isin(lgs) & d.fr.between(1, 12) & d[col].between(0, T - 1)]
    np.add.at(Y, (d.lg.map(i).to_numpy(), d.fr.to_numpy() - 1, d[col].to_numpy().astype(int)), 1); return Y


def history(Y, dec):
    """Faded count of own earlier events O and of the average rival E, before each time step."""
    base = (Y.sum(1, keepdims=True) - Y) / 11; O, E = np.zeros_like(Y), np.zeros_like(Y)
    for t in range(1, Y.shape[2]): O[:, :, t] = dec * O[:, :, t - 1] + Y[:, :, t - 1]; E[:, :, t] = dec * E[:, :, t - 1] + base[:, :, t - 1]
    return O, E, base


def errs(Y, k, dec, ts, emin=0.0):
    O, E, B = history(Y, dec); m = np.zeros(Y.shape, bool); m[:, :, ts] = True; m &= (B > 0) & (E > emin)
    p = {'league': B, 'raw': B * np.where(E > 0, O / np.maximum(E, 1e-9), 1), 'shrunk': B * (O + k) / (E + k)}
    return {a: (((Y - v) ** 2) * m).sum((1, 2)) for a, v in p.items()}, m, O, E, B


def ci(num, den, n=1000):
    v = [(w @ num) / (w @ den) for w in draws(len(num), n)]; return float(num.sum() / den.sum()), [float(x) for x in np.percentile(v, [2.5, 97.5])]


def fit(Y, ts):
    """k and fading with the smallest Poisson deviance: squared error alone is ruled by the busiest managers and leaves quiet ones too close to average."""
    def dev(k, d):
        _, m, O, E, B = errs(Y, k, d, ts); mu = np.where(m, B * (O + k) / (E + k), 1); return float((np.where(Y > 0, Y * np.log(np.maximum(Y, 1) / mu), 0) - (Y - mu))[m].sum())
    return min((dev(k, d), k, d) for k in KS for d in DS)[1:]


def calib(Y, k, dec, ts, emin=2.0):
    """Later ratio of managers grouped by what the card said."""
    O, E, B = history(Y, dec); m = np.zeros(Y.shape, bool); m[:, :, ts] = True; m &= (B > 0) & (E >= emin); raw, sh = O / np.maximum(E, 1e-9), (O + k) / (E + k); out = {}
    for lab, q in (('nothing seen', O < 0.5), ('under half', (O >= 0.5) & (raw < 0.5)), ('half to 1.5 times', (raw >= 0.5) & (raw < 1.5)), ('1.5 to 3 times', (raw >= 1.5) & (raw < 3)), ('3 times and more', raw >= 3)):
        z = m & q & (raw >= 0)
        if z.sum() > 200: a, c = ci((Y * z).sum((1, 2)), (B * z).sum((1, 2))); out[lab] = {'n': int(z.sum()), 'seen_ratio': float((O * z).sum() / (E * z).sum()), 'card_says': float((sh * B * z).sum() / (B * z).sum()), 'later_true_ratio': a, 'ci': c}
    return out


def early(Y, k, dec, ts, emax=1.0):
    """Little evidence: the average rival has at most one event so far. What came later, by what was seen."""
    O, E, B = history(Y, dec); R = np.cumsum(Y, 2) - Y; m = np.zeros(Y.shape, bool); m[:, :, ts] = True; m &= (B > 0) & (E > 0) & (E <= emax); out = {}
    for lab, q in (('0 seen', R == 0), ('1 seen', R == 1), ('2 seen', R == 2), ('3 or more seen', R >= 3)):
        z = m & q
        if z.sum() > 150: a, c = ci((Y * z).sum((1, 2)), (B * z).sum((1, 2)), 500); out[lab] = {'n': int(z.sum()), 'raw_ratio': float((O * z).sum() / (E * z).sum()), 'card_says': float(((O + k) / (E + k) * B * z).sum() / (B * z).sum()), 'later_true_ratio': a, 'ci': c}
    return out


def ranges(Y, k, dec, ts, span):
    """Is the 80% range of the card honest? The card uses the gamma range with shape seen + k and rate expected + k. The spread of later totals must equal luck
    (phi, measured from odd against even steps of the same managers) plus the spread the card claims. claimed_spread_needed = 1: exact, below 1: the range is on the careful side."""
    O, E, _ = history(Y, dec); base = (Y.sum(1, keepdims=True) - Y) / 11; N, L_, C, W = (np.zeros(len(Y)) for _ in range(4))
    for t in ts:
        y, b = Y[:, :, t:t + span], base[:, :, t:t + span]; o, e = y[:, :, ::2].sum(2), y[:, :, 1::2].sum(2); bo, be = b[:, :, ::2].sum(2), b[:, :, 1::2].sum(2); r_, q = (O[:, :, t] + k) / (E[:, :, t] + k), (bo > .3) & (be > .3) & (E[:, :, t] > .3)
        luck = ((o * be - e * bo) ** 2 / np.maximum(bo * be, 1e-9)); tot, bt = o + e, bo + be          # var(o be - e bo) = phi r bo be (bo + be): luck sums to phi r (bo + be)
        N += ((tot - bt * r_) ** 2 * q).sum(1); L_ += (luck * q).sum(1); C += (bt ** 2 * r_ / (E[:, :, t] + k) * q).sum(1); W += (bt * r_ * q).sum(1)
    f_ = lambda w: ((w @ N - w @ L_) / (w @ C)); v = [f_(w) for w in draws(len(Y), 500)]; return {'claimed_spread_needed': float(f_(np.ones(len(Y)))), 'ci': [float(x) for x in np.percentile(v, [2.5, 97.5])], 'clumping_phi': float(L_.sum() / W.sum()), 'steps_ahead': span}


def halves(Y, ts):
    o, e = Y[:, :, ts[::2]].sum(2), Y[:, :, ts[1::2]].sum(2); o, e = o - o.mean(1, keepdims=True), e - e.mean(1, keepdims=True); a, b, c = (o * e).sum(1), (o * o).sum(1), (e * e).sum(1)
    f = lambda w: (w @ a) / np.sqrt((w @ b) * (w @ c)); v = [f(w) for w in draws(len(a), 600)]; r_ = f(np.ones(len(a))); return {'half_r': r_, 'ci': [float(x) for x in np.percentile(v, [2.5, 97.5])], 'full_season_share_of_person': 2 * r_ / (1 + r_)}


def main():
    a = pd.read_parquet(TMP / 'pickups.parquet'); s = pd.read_parquet(TMP / 'trades.parquet'); P = pd.read_parquet(TMP / 'people.parquet'); who = pd.read_parquet(TMP / 'who.parquet'); out = {}
    # ---------------------------------------------------------------- pick-ups per week, each season on its own
    a['lg'] = a.league_id; a['w0'] = a.week - 1; Ys, L = {}, {}
    for y in (2019, 2020):
        q = a[a.year.eq(y)]; n = q.groupby('lg').size(); L[y] = n.index[n >= 24].to_numpy(); Ys[y] = grid(q, L[y], 13, 'w0')
    k, dec = fit(Ys[2019], range(1, 13)); e, m, O, E, B = errs(Ys[2020], k, dec, range(1, 13)); g = lambda x: ci(e['league'] - e[x], e['league'])
    late = lambda ts: {x: ci(q['league'] - q[x], q['league'], 500) for q in [errs(Ys[2020], k, dec, ts)[0]] for x in ('shrunk', 'raw')}
    out['pick-ups'] = {'train_year': 2019, 'test_year': 2020, 'k_expected_events': k, 'fade_per_week': dec, 'shrunk_vs_league': g('shrunk'), 'raw_vs_league': g('raw'), 'after_weeks': {w: late([w]) for w in (1, 2, 3, 5, 8)},
                       'same_season': {y: halves(Ys[y], range(13)) for y in Ys}, 'expected_events_by_week_4': float(E[:, :, 4].mean()), 'calibration': calib(Ys[2020], k, dec, range(3, 13)), 'little_evidence': early(Ys[2020], k, dec, range(1, 13)), 'range': ranges(Ys[2020], k, dec, [3, 5, 7], 6), 'leagues': [len(L[2019]), len(L[2020])]}
    # ---------------------------------------------------------------- trades per 4 weeks, one continuous line per franchise
    s['lg'] = s.league_id; first = s.groupby('lg').per.min(); T = 29; lt = first.index.to_numpy(); Y = grid(s, lt, T, 'per'); fp = first.to_numpy()
    for i, x in enumerate(fp): Y[i, :, :x + 1] = 0                      # the first active month only opens the clock
    tr, te = range(2, 13), range(13, T); k2, d2 = fit(Y, tr); e, m, O, E, B = errs(Y, k2, d2, te)
    out['trades'] = {'unit': '4 weeks', 'train': 'Apr 2019 to Feb 2020', 'test': 'Feb 2020 to May 2021', 'k_expected_events': k2, 'fade_per_4_weeks': d2, 'shrunk_vs_league': g('shrunk'), 'raw_vs_league': g('raw'),
                     'by_expected': {f'{lo}-{hi}': {x: ci((q['league'] - q[x]), q['league'], 500) for x in ('shrunk', 'raw')} for lo, hi in ((0, 1), (1, 2), (2, 4), (4, 99)) for q in [{z: (((Y - v) ** 2) * (m & (E > lo) & (E <= hi))).sum((1, 2)) for z, v in {'league': B, 'raw': B * O / np.maximum(E, 1e-9), 'shrunk': B * (O + k2) / (E + k2)}.items()}]},
                     'same_season': halves(Y, range(13, 26)), 'calibration': calib(Y, k2, d2, te), 'little_evidence': early(Y, k2, d2, te), 'range': ranges(Y, k2, d2, range(14, 22), 6), 'trades_per_manager_and_year': float(Y[:, :, 13:26].sum() / (12 * (Y[:, :, 13:26].sum((1, 2)) > 0).sum())), 'leagues': int(((Y[:, :, 13:].sum((1, 2))) > 0).sum())}
    # ---------------------------------------------------------------- whom to approach first: at least one trade in the next 4 weeks
    U = np.zeros_like(Y); ap = a.copy(); ap['per'] = (ap.ts - T0).dt.days // 28; U = grid(ap, lt, T, 'per'); Ou, Eu, _ = history(U, 0.6)
    O1, _, _ = history(Y, 1); Of, Ef, _ = history(Y, 0.85); rec = np.full(Y.shape, 30.); 
    for t in range(1, T): rec[:, :, t] = np.where(Y[:, :, t - 1] > 0, 1, rec[:, :, t - 1] + 1)
    hit = Y > 0; ok = hit.any(1) & (~hit).any(1); yr = r.leagues(); live = np.zeros((len(lt), T), bool); live[:, 13:26] = np.isin(lt, yr[yr.year.eq(2020)].league_id)[:, None]; live[:, 26:] = np.isin(lt, yr[yr.year.eq(2021)].league_id)[:, None]; live[:, 28:] = False; seen = O1.sum(1) >= 6; X = lambda t: np.stack([np.log((Of[:, :, t] + 1) / (Ef[:, :, t] + 1)), np.log((O1[:, :, t] + 1)), np.log(rec[:, :, t]), np.log((Ou[:, :, t] + 1) / (Eu[:, :, t] + 1))], -1)
    from sklearn.linear_model import LogisticRegression
    dm = lambda x: x - x.mean(1, keepdims=True); tx = np.concatenate([dm(X(t))[ok[:, t]].reshape(-1, 4) for t in tr]); ty = np.concatenate([hit[:, :, t][ok[:, t]].ravel() for t in tr]); M = LogisticRegression(C=1.0).fit(tx, ty)
    rng = np.random.default_rng(3); cand = {'no information': lambda t: rng.random(Y.shape[:2]), 'count of all past trades': lambda t: O1[:, :, t], 'count, old ones fading (0.85 per 4 weeks)': lambda t: Of[:, :, t],
            'most recent trader first': lambda t: -rec[:, :, t], 'pick-ups of the last months only': lambda t: Ou[:, :, t], 'all four together (logistic)': lambda t: dm(X(t)) @ M.coef_[0]}
    res = {}
    for name, fn in cand.items():
        A, N, H1, H3, R0, HL, K = (np.zeros(len(lt)) for _ in range(7))
        for t in te:
            sc = fn(t) + 1e-6 * rng.random(Y.shape[:2]); od = np.argsort(-sc, 1)
            for i in np.flatnonzero(live[:, t] & seen[:, t]):          # every month of a running league, also months without any trade
                h = hit[i, :, t]; K[i] += 1; H1[i] += h[od[i, 0]]; H3[i] += h[od[i, :3]].mean(); R0[i] += h.mean(); HL[i] += h[od[i, -3:]].mean()
                if ok[i, t]: A[i] += auc(sc[i], h); N[i] += 1
        z, z2 = N > 0, K > 0; res[name] = {'auc': ci(A[z], N[z]), 'first_choice_trades': ci(H1[z2], K[z2]), 'first_three_trade': ci(H3[z2], K[z2]), 'last_three_trade': ci(HL[z2], K[z2]), 'average_manager_trades': ci(R0[z2], K[z2]), 'league_months': int(K.sum()), 'league_months_auc': int(N.sum())}
    out['who_trades_next_4_weeks'] = res
    # ---------------------------------------------------------------- favourite partners: is the next partner the old one more often than activity explains
    q = s[['trade_id', 'lg', 'ts', 'fr', 'partner']].sort_values('ts'); st, rows = {}, []
    for lg, g_ in q.drop_duplicates('trade_id').groupby('lg'):
        n = np.ones(13); C = np.zeros((13, 13)); last = {}
        for x in g_.itertuples():
            for u, v in ((x.fr, x.partner), (x.partner, x.fr)):
                if u in last and n.sum() > 25:
                    w = n.copy(); w[0] = 0; w[u] = 0; p = w / w.sum(); c = C[u].copy(); f_ = c.sum(); z = {k_: (c + k_ * p) / (f_ + k_) for k_ in (3, 10, 30)}
                    others = [j for j in range(1, 13) if j != u]; rk = lambda sc: np.mean([(sc[v] > sc[j]) + 0.5 * (sc[v] == sc[j]) for j in others if j != v])
                    rows.append((lg, last[u] == v, p[last[u]], rk(p), rk(c + 1e-9 * p), rk(z[3]), rk(z[10]), rk(z[30]), np.log(z[3][v] / p[v]), np.log(z[10][v] / p[v]), np.log(z[30][v] / p[v]), f_))
            n[x.fr] += 1; n[x.partner] += 1; C[x.fr, x.partner] += 1; C[x.partner, x.fr] += 1; last[x.fr], last[x.partner] = x.partner, x.fr
    R = pd.DataFrame(rows, columns=['lg', 'rep', 'exp', 'auc_activity', 'auc_pair', 'auc_mix3', 'auc_mix10', 'auc_mix30', 'll3', 'll10', 'll30', 'n']); one = np.ones(len(R))
    out['favourite_partner'] = {'n': len(R), 'next_partner_is_last_partner': ci_ratio(R.rep.astype(float), one, R.lg), 'expected_from_activity': float(R.exp.mean()), 'times_more_than_expected': ci_ratio(R.rep.astype(float), R.exp, R.lg),
                               **{c: ci_ratio(R[c], one, R.lg) for c in R if c.startswith(('auc', 'll'))}}
    # ---------------------------------------------------------------- a new name on the team: does last year's record still help?
    S = {}
    for y in (2019, 2020): S[y] = pd.DataFrame({'league_id': np.repeat(L[y], 12), 'fr': np.tile(np.arange(1, 13), len(L[y])), 'pu': Ys[y].sum(2).ravel(), 'pu4': Ys[y][:, :, :4].sum(2).ravel()})
    def pair(A_, B_, x, y, to, nm, kk):
        z = A_.merge(B_, on=['league_id', 'fr'], suffixes=('_a', '_b')).merge(P[P.to.eq(to)], on=['league_id', 'fr']); res = {}
        ea, eb = z.groupby('league_id')[x].transform('mean'), z.groupby('league_id')[y].transform('mean'); z = z[(ea > 0) & (eb > 0)]; ea, eb = ea[z.index], eb[z.index]; pr = eb * (z[x] + kk) / (ea + kk)
        for lab, w in (('same name', z.same), ('new name', ~z.same), ('clearly another person', z['change']), ('clearly the same person renamed', z['rename'])):
            q, da, db = z[w], (z[x] / ea - 1)[w], (z[y] / eb - 1)[w]; l0, l1 = ((q[y] - eb[w]) ** 2), ((q[y] - pr[w]) ** 2)
            res[lab] = {'n': len(q), 'r': float(np.corrcoef(da, db)[0, 1])} | ({'last_year_record_vs_league_average': ci_ratio(l0 - l1, l0, q.league_id, 600)} if len(q) > 100 else {})
        return res, z.assign(d=np.abs(np.log((z[y] + kk) / (eb + kk)) - np.log((z[x] + kk) / (ea + kk))))
    Tr = {y: pd.DataFrame({'league_id': np.repeat(lt, 12), 'fr': np.tile(np.arange(1, 13), len(lt)), 'tr': Y[:, :, a_:b_].sum(2).ravel()}) for y, (a_, b_) in {2019: (1, 13), 2020: (13, 26), 2021: (26, 29)}.items()}
    bk = min((((lambda z: (((z.pu_b - z.eb * (z.pu_a + kk) / (z.ea + kk)) ** 2)).sum())(z0)), kk) for z0 in [S[2019].merge(S[2020], on=['league_id', 'fr'], suffixes=('_a', '_b')).pipe(lambda z: z.assign(ea=z.groupby('league_id').pu_a.transform('mean'), eb=z.groupby('league_id').pu_b.transform('mean')))] for kk in (2, 4, 6, 8, 12, 16, 24, 40))[1]
    c1, z1 = pair(S[2019], S[2020], 'pu_a', 'pu_b', 2020, 'pick-ups', bk); c2, z2 = pair(Tr[2019], Tr[2020], 'tr_a', 'tr_b', 2020, 'trades', 3); c3, _ = pair(Tr[2020], Tr[2021], 'tr_a', 'tr_b', 2021, 'trades', 3)
    det = {}
    for w in (4, 8, 13):
        B2 = S[2020].assign(pu=Ys[2020][:, :, :w].sum(2).ravel()); _, zz = pair(S[2019], B2, 'pu_a', 'pu_b', 2020, '', bk); g0 = zz[['league_id']].assign(l=zz.league_id); v = [auc(zz.d.to_numpy(), ~zz.same.to_numpy(bool))]
        ids = zz.league_id.unique(); rg = np.random.default_rng(5); by = {i: j for i, j in zz.groupby('league_id').indices.items()}
        for _ in range(200): ix = np.concatenate([by[i] for i in rg.choice(ids, len(ids))]); v.append(auc(zz.d.to_numpy()[ix], ~zz.same.to_numpy(bool)[ix]))
        det[f'{w} weeks'] = {'auc_from_pick_ups': v[0], 'ci': [float(x) for x in np.percentile(v[1:], [2.5, 97.5])]}
    out['new_name_on_the_team'] = {'share_of_teams_with_new_name_2020_2021': [float(1 - P[P.to.eq(y)].same.mean()) for y in (2020, 2021)], 'pick-ups 2019 to 2020': c1, 'trades 2019 to 2020': c2, 'trades 2020 to spring 2021': c3, 'k_across_years_pick_ups': bk, 'detect_new_name_from_behaviour': det}
    # ---------------------------------------------------------------- the same person in his other leagues
    y = 2020; Z = S[y].assign(half1=Ys[y][:, :, :7].sum(2).ravel(), half2=Ys[y][:, :, 7:].sum(2).ravel()).merge(who[who.year.eq(y)], on=['league_id', 'fr']); t0 = Tr[2020].merge(who[who.year.eq(y)][['league_id', 'fr']], on=['league_id', 'fr']); Z = Z.merge(t0, on=['league_id', 'fr'])
    for c in ('half1', 'half2', 'tr'): Z[c + 'r'] = Z[c] / Z.groupby('league_id')[c].transform('mean').clip(lower=.2) - 1
    Q = Z[Z.person.ge(0)].copy(); gp = Q.groupby('person'); Q['np'] = gp.league_id.transform('size'); Q = Q[Q.np >= 3]
    for c in ('half1r', 'trr'): Q[c + '_oth'] = (Q.groupby('person')[c].transform('sum') - Q[c]) / (Q.np - 1)
    def bootp(f, n=300):
        ids = Q.person.unique(); by = Q.groupby('person').indices; rg = np.random.default_rng(4); v = [f(Q.iloc[np.concatenate([by[i] for i in rg.choice(ids, len(ids))])]) for _ in range(n)]; return [float(f(Q)), [float(x) for x in np.percentile(v, [2.5, 97.5])]]
    r2 = lambda xs: (lambda q: (lambda X_, y_: 1 - ((y_ - X_ @ np.linalg.lstsq(X_, y_, rcond=None)[0]) ** 2).sum() / ((y_ - y_.mean()) ** 2).sum())(np.c_[np.ones(len(q)), q[xs].to_numpy(float)], q.half2r.to_numpy(float)))
    out['same_person_other_leagues'] = {'people': int(Q.person.nunique()), 'teams': len(Q), 'pick_ups_first_half_here_vs_second_half_here_r2': bootp(r2(['half1r'])), 'other_leagues_first_half_vs_second_half_here_r2': bootp(r2(['half1r_oth'])), 'both_r2': bootp(r2(['half1r', 'half1r_oth'])), 'trades_here_vs_other_leagues_r': bootp(lambda q: np.corrcoef(q.trr, q.trr_oth)[0, 1])}
    save('activity.json', {'_meta': {'label': 'REAL', 'source': 'DynastyProcess MFL archive (CC0), 12-team dynasty leagues without best ball', 'intervals': '95%, leagues resampled (people resampled for the other-leagues test)', 'comparisons': 'share of squared error removed against the average rival of the same league in the same weeks'}, **out})
    f2 = lambda v: f'{v[0]:.3f} [{v[1][0]:.3f},{v[1][1]:.3f}]'
    for n_ in ('pick-ups', 'trades'): o = out[n_]; print(n_, 'k', o['k_expected_events'], 'fade', o.get('fade_per_week', o.get('fade_per_4_weeks')), 'shr', f2(o['shrunk_vs_league']), 'raw', f2(o['raw_vs_league']), 'halves', o['same_season']); [print('   ', a_, {x: (round(v, 2) if isinstance(v, float) else v) for x, v in b_.items() if x != 'ci'}) for a_, b_ in o['little_evidence'].items()]; print('   range', o['range'])
    print({w: [round(v['shrunk'][0], 3), round(v['raw'][0], 3)] for w, v in out['pick-ups']['after_weeks'].items()}, {w: [round(v['shrunk'][0], 3), round(v['raw'][0], 3)] for w, v in out['trades']['by_expected'].items()}, round(out['trades']['trades_per_manager_and_year'], 2))
    for n_, v in res.items(): print(f"{n_:45} auc {f2(v['auc'])} first {f2(v['first_choice_trades'])} top3 {v['first_three_trade'][0]:.3f} last3 {v['last_three_trade'][0]:.3f} avg {v['average_manager_trades'][0]:.3f} n {v['league_months']}")



if __name__ == '__main__': main()
