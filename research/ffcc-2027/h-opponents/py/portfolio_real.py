"""Same player in several leagues: how strongly do real teams of different leagues rise and fall together? Dynasty leagues 2019 and 2020 (full PPR,
weekly line-ups) and Underdog best ball 2021 and 2022 (half-PPR, 18-man rosters, 2 of 12 advance). Scores are always relative to the own league, because that decides wins."""
from common import *
from scipy import sparse
B = 11   # bins of shared starters 0..10


def boot(num, den, n=500, seed=2):
    """num, den: [league, league, bin] sums. Leagues are drawn with replacement; a pair counts the product of both draws."""
    f_ = lambda w: np.einsum('i,j,ijb->b', w, w, num) / np.maximum(np.einsum('i,j,ijb->b', w, w, den), 1e-9); v = np.array([f_(w) for w in draws(num.shape[0], n, seed)])
    return f_(np.ones(num.shape[0])), np.percentile(v, 2.5, axis=0), np.percentile(v, 97.5, axis=0)


def table(num, den, var, labels, least=2000):
    m, lo, hi = boot(num, den); n = den.sum((0, 1)); return {l: {'r': m[i] / var, 'ci': [lo[i] / var, hi[i] / var], 'pairs': int(n[i] / 2)} for i, l in enumerate(labels) if n[i] >= least}


def mfl(year, n_leagues=150, seed=1):
    L = r.leagues(); L = L[L.year.eq(year) & L.dynasty.fillna(False).astype(bool) & ~L.best_ball.fillna(False).astype(bool) & L['size'].eq(12)]
    s = r.starters(year); s = s[s.week.le(13) & s.league_id.isin(L.league_id)]; full = s[s.started].groupby('league_id').apply(lambda g: g.groupby('week').franchise_id.nunique().reindex(range(1, 14), fill_value=0).eq(12).all(), include_groups=False)
    ids = np.sort(full.index[full]); ids = np.sort(np.random.default_rng(seed).choice(ids, min(n_leagues, len(ids)), replace=False)); s = s[s.league_id.isin(ids)]
    lg = s.league_id.map(pd.Series(range(len(ids)), index=ids)).to_numpy(); tm = lg * 12 + s.franchise_id.to_numpy() - 1; NT = len(ids) * 12; pl = pd.factorize(s.player_id)[0]; NP = pl.max() + 1; wk = s.week.to_numpy() - 1; st = s.started.to_numpy()
    P = np.zeros((NT, 13)); np.add.at(P, (tm[st], wk[st]), s.score.fillna(0).to_numpy()[st]); Z = P.reshape(-1, 12, 13); Z = (Z - Z.mean(1, keepdims=True)); sd = np.sqrt((Z ** 2).mean()); Z = (Z / sd).reshape(NT, 13)
    ap = np.stack([(P.reshape(-1, 12, 13)[:, i:i + 1] > P.reshape(-1, 12, 13)).sum(1) for i in range(12)], 1).sum(2) / (11 * 13.); A = ap - ap.mean(1, keepdims=True); A = (A / np.sqrt((A ** 2).mean())).ravel()
    top = (ap == ap.max(1, keepdims=True)) / (ap == ap.max(1, keepdims=True)).sum(1, keepdims=True); top = top.ravel(); K = len(ids); lt = np.arange(NT) // 12; li = lt[:, None] * K + lt[None, :]; cross = lt[:, None] != lt[None, :]
    W = np.zeros((K, K, B)), np.zeros((K, K, B)); tot = np.zeros((NT, NT), np.float32); size = np.bincount(tm[st], minlength=NT).mean() / 13
    for w in range(13):
        q = st & (wk == w); S = sparse.csr_matrix((np.ones(q.sum(), np.float32), (tm[q], pl[q])), (NT, NP)); S.data[:] = 1; C = (S @ S.T).toarray(); tot += C; c = np.minimum(C, B - 1).astype(int); ix = (li * B + c)[cross]
        W[0][:] += np.bincount(ix, (Z[:, w][:, None] * Z[:, w][None, :])[cross], K * K * B).reshape(K, K, B); W[1][:] += np.bincount(ix, minlength=K * K * B).reshape(K, K, B)
    out = {'line_up_size': size, 'leagues': K, 'teams': NT, 'weekly_sd_points': sd, 'weekly_by_shared_starters_that_week': table(*W, 1.0, range(B))}
    # whole season: average shared starters a week, and what was known before week 1 (shared week-1 starters)
    q = st & (wk == 0); S = sparse.csr_matrix((np.ones(q.sum(), np.float32), (tm[q], pl[q])), (NT, NP)); S.data[:] = 1; C1 = (S @ S.T).toarray()
    for nm, C in (('average_shared_starters_per_week', tot / 13), ('shared_starters_in_week_1', C1)):
        c = np.minimum(np.floor(C + 1e-6), B - 1).astype(int); ix = (li * B + c)[cross]; g = lambda v: np.bincount(ix, v[cross], K * K * B).reshape(K, K, B); d = np.bincount(ix, minlength=K * K * B).reshape(K, K, B).astype(float)
        out['season_all_play_by_' + nm] = table(g(A[:, None] * A[None, :]), d, 1.0, range(B)); m, lo, hi = boot(g(top[:, None] * top[None, :]), g((top[:, None] + top[None, :]) / 2)); n = d.sum((0, 1))
        out['other_team_is_best_of_its_league_if_this_one_is_by_' + nm] = {i: {'chance': m[i], 'ci': [lo[i], hi[i]], 'pairs': int(n[i] / 2)} for i in range(B) if n[i] >= 4000}
    # the same person in several leagues
    who = pd.read_parquet(TMP / 'who.parquet').query('year == @year and person >= 0'); x = who[who.league_id.isin(ids)]; t = x.league_id.map(pd.Series(range(K), index=ids)).to_numpy() * 12 + x.fr.to_numpy() - 1; pr = np.full(NT, -1); pr[t] = x.person.to_numpy(); same = (pr[:, None] == pr[None, :]) & (pr[:, None] >= 0) & cross; T = tot / 13
    g = same.sum() / 2; rng = np.random.default_rng(3); pe = np.unique(pr[pr >= 0]); by = {p: np.flatnonzero(pr == p) for p in pe}; by = {p: v for p, v in by.items() if len(v) > 1}
    def f_(ps): a = [(T[np.ix_(by[p], by[p])][np.triu_indices(len(by[p]), 1)], np.outer(A[by[p]], A[by[p]])[np.triu_indices(len(by[p]), 1)]) for p in ps]; return np.concatenate([u for u, _ in a]).mean(), np.concatenate([v for _, v in a]).mean()
    v = np.array([f_(rng.choice(list(by), len(by))) for _ in range(300)]); m = f_(list(by)); lo, hi = np.percentile(v, [2.5, 97.5], axis=0); ov = np.concatenate([T[np.ix_(i, i)][np.triu_indices(len(i), 1)] for i in by.values()])
    out['same_person'] = {'people': len(by), 'pairs': int(g), 'shared_starters_per_week': [m[0], [lo[0], hi[0]]], 'other_pairs_shared_starters': float(T[cross].mean()), 'season_all_play_r': [m[1], [lo[1], hi[1]]], 'shared_starters_q10_q50_q90': [float(z) for z in np.percentile(ov, [10, 50, 90])]}
    # missing regulars: does the third missing starter hurt more than the first (pile-up), or the same?
    g_ = f.games(); g_ = g_[g_.season.eq(year) & g_.game_type.eq('REG')]; w_ = f.player_weeks(year, year); team = w_.sort_values('week').groupby('gsis_id').team.last(); plays = {(a_, b_) for a_, b_ in zip(pd.concat([g_.home_team, g_.away_team]), pd.concat([g_.week, g_.week]))}
    q = s[s.pos.isin(POS)].copy(); q['t'] = tm[s.pos.isin(POS).to_numpy()]; q['team'] = q.gsis_id.astype(str).map(team); q = q.dropna(subset=['team']); q['bye'] = [(a_, b_) not in plays for a_, b_ in zip(q.team, q.week)]; act = set(zip(w_.gsis_id, w_.week)); q['on'] = [(a_, b_) in act for a_, b_ in zip(q.gsis_id.astype(str), q.week)]
    u = q[q.on].groupby(['t', 'player_id']).agg(st=('started', 'mean'), n=('started', 'size')).reset_index(); u = u[(u.st >= .7) & (u.n >= 4)][['t', 'player_id']].assign(reg=True); q = q.merge(u, on=['t', 'player_id']); q['hurt'] = ~q.bye & ~q.on
    k = {c: np.zeros((NT, 13)) for c in ('bye', 'hurt')}
    for c in k: np.add.at(k[c], (q.t.to_numpy()[q[c]], q.week.to_numpy()[q[c]] - 1), 1)
    D = np.stack([(k[c] == j) if j < 4 else (k[c] >= 4) for c in ('bye', 'hurt') for j in (1, 2, 3, 4)], -1).astype(float).reshape(K, 12, 13, 8); PT = P.reshape(K, 12, 13); win = np.stack([(PT[:, i:i + 1] > PT).sum(1) / 11 for i in range(12)], 1)
    tw = lambda v: v - v.mean(1, keepdims=True) - v.mean(2, keepdims=True) + v.mean((1, 2), keepdims=True)      # same team in its other weeks AND same week of the same league
    Dm = tw(D); XX = np.einsum('ltwi,ltwj->lij', Dm, Dm); out['regulars_missing'] = {'note': 'effect against the same team in other weeks and against the same week of the same league'}
    for nm, v in (('points', PT), ('win_chance', win)):
        XY = np.einsum('ltwi,ltw->li', Dm, tw(v)); f_ = lambda w: np.linalg.solve(np.tensordot(w, XX, 1), w @ XY); b0 = f_(np.ones(K)); bt = np.array([f_(w) for w in draws(K, 400)]); lo, hi = np.percentile(bt, [2.5, 97.5], axis=0)
        out['regulars_missing'][nm] = {c: {(j if j < 4 else '4+'): {'effect': b0[4 * ci_ + j - 1], 'ci': [lo[4 * ci_ + j - 1], hi[4 * ci_ + j - 1]], 'team_weeks': int(D[..., 4 * ci_ + j - 1].sum())} for j in (1, 2, 3, 4)} for ci_, c in enumerate(('bye', 'hurt'))}
        pile = bt[:, 2] - 3 * bt[:, 0]; out['regulars_missing'][nm]['three_byes_in_one_week_minus_three_weeks_with_one'] = [b0[2] - 3 * b0[0], [float(x) for x in np.percentile(pile, [2.5, 97.5])]]
    XY = np.einsum('ltwi,ltw->li', Dm, tw(PT))
    first2 = lambda b: b[2] - b[1] - b[1] / 2; bb = np.linalg.solve(XX.sum(0), XY.sum(0)); v3 = [first2(np.linalg.solve(np.tensordot(w, XX, 1), w @ XY)) for w in draws(K, 400)]; out['regulars_missing']['third_bye_minus_average_of_first_two_points'] = [first2(bb), [float(x) for x in np.percentile(v3, [2.5, 97.5])]]
    return out


def bestball(year, n=2500, seed=1):
    d = r.best_ball(year, usecols=['draft_id', 'tournament_entry_id', 'player_name', 'team_pick_number', 'roster_points', 'playoff_team'], max_files=1); d = d.drop_duplicates(['tournament_entry_id', 'player_name'])
    g = d.groupby('tournament_entry_id').agg(dr=('draft_id', 'first'), pts=('roster_points', 'first'), po=('playoff_team', 'first'), n=('player_name', 'size')); full = g.groupby('dr').n.transform('size').eq(12); g = g[full & g.n.eq(18)]; g['z'] = g.pts - g.groupby('dr').pts.transform('mean')
    dr = np.random.default_rng(seed).choice(g.dr.unique(), min(n // 5, g.dr.nunique()), replace=False); g = g[g.dr.isin(dr)].groupby('dr').head(5).reset_index(); g['z'] /= np.sqrt((g.z ** 2).mean()); i = pd.Series(range(len(g)), index=g.tournament_entry_id); d = d[d.tournament_entry_id.isin(i.index)]
    row = d.tournament_entry_id.map(i).to_numpy(); col = pd.factorize(d.player_name)[0]; NT = len(g); M = lambda q: (lambda S: (S @ S.T).toarray())(sparse.csr_matrix((np.ones(q.sum(), np.float32), (row[q], col[q])), (NT, col.max() + 1))); tp = d.team_pick_number.to_numpy(); C, E = M(tp > 0), M(tp <= 6)
    lt = pd.factorize(g.dr)[0]; K = lt.max() + 1; cross = lt[:, None] != lt[None, :]; z = g.z.to_numpy(); zz = np.outer(z, z)[cross]; po = g.po.to_numpy(float); u = np.triu(cross)[cross]; out = {'entries': NT, 'drafts': int(K), 'advance_rate': po.mean()}; bins = [(0, 0), (1, 1), (2, 2), (3, 3), (4, 5), (6, 7), (8, 10)]
    li = lt[:, None] * K + lt[None, :]; ix0 = li[cross]
    def by(X, bins):
        nb = len(bins); c = np.full(X.shape, -1, np.int8)
        for i, (a, b) in enumerate(bins): c[(X >= a) & (X <= b)] = i
        c = c[cross]; ok = c >= 0; ix = ix0[ok] * nb + c[ok]; g = lambda v: np.bincount(ix, v[ok], K * K * nb).reshape(K, K, nb); d = np.bincount(ix, minlength=K * K * nb).reshape(K, K, nb).astype(float); m, lo, hi = boot(g(zz), d, 200); m2, l2, h2 = boot(g(np.outer(po, po)[cross]), g(np.broadcast_to(po[:, None], cross.shape)[cross]), 200); n_ = d.sum((0, 1))
        return {(f'{a}-{b}' if a != b else a): {'season_points_r': m[i], 'ci': [lo[i], hi[i]], 'other_advances_if_this_one_does': m2[i] if po.any() else None, 'adv_ci': [l2[i], h2[i]] if po.any() else None, 'pairs': int(n_[i] / 2)} for i, (a, b) in enumerate(bins) if n_[i] >= 3000}
    out['by_shared_players_of_18'] = by(C, bins); out['by_shared_early_picks_rounds_1_to_6'] = by(E, [(0, 0), (1, 1), (2, 2), (3, 6)]); return out


def main(part):
    out = {}; s1 = lambda d, k: {a: f"{b[k]:.3f} [{b['ci'][0]:.3f},{b['ci'][1]:.3f}]" for a, b in d.items()}
    if part == 'dynasty':
        for y in (2019, 2020):
            out[y] = o = mfl(y); print(y, round(o['line_up_size'], 2), o['leagues'], 'weekly', s1(o['weekly_by_shared_starters_that_week'], 'r')); [print('  ', k, s1(o[k], 'r' if 'all_play' in k else 'chance')) for k in o if k.startswith(('season', 'other'))]
            print('  ', {k: (np.round(v[0], 3), np.round(v[1], 3)) if isinstance(v, list) and isinstance(v[1], list) else v for k, v in o['same_person'].items()}); m = o['regulars_missing']; print('  ', {n: {c: s1(m[n][c], 'effect') for c in ('bye', 'hurt')} for n in ('points', 'win_chance')}, m['third_bye_minus_average_of_first_two_points'], [m[n]['three_byes_in_one_week_minus_three_weeks_with_one'] for n in ('points', 'win_chance')])
    else:
        for y in (2021, 2022): out[y] = o = bestball(y); print(y, o['entries'], round(o['advance_rate'], 3)); [print('  ', c, s1(o[c], 'season_points_r'), [b['other_advances_if_this_one_does'] and round(b['other_advances_if_this_one_does'], 3) for b in o[c].values()]) for c in o if c.startswith('by')]
    save(f'portfolio_{part}.json', {'_meta': {'label': 'REAL', 'source': 'DynastyProcess MFL archive (CC0), 12-team dynasty leagues, weeks 1 to 13, full PPR' if part == 'dynasty' else 'Underdog Best Ball Mania public contest data, regular season, half-PPR, 18-man rosters, 2 of 12 advance', 'intervals': '95%, leagues resampled', 'r': 'correlation of results relative to the own league'}, **out})


if __name__ == '__main__': main(sys.argv[1])
