"""Does knowing the rivals' own past bids improve the forecast of a winning price? Ladder: player facts, + price level of this league so far,
+ money left, + each rival's own bidding habit. Strictly in time order: every forecast for week w uses weeks before w only. Target: log(1 + percent of budget)."""
from common import *


def player_facts(b, y):
    w = f.player_weeks(y - 1, y, f.PPR); w = w.assign(pts=w.pts.astype(float)); cur = w[w.season.eq(y)]
    G = cur.pivot_table(index='gsis_id', columns='week', values='pts', aggfunc='sum'); u = b[['gsis_id', 'week']].drop_duplicates().dropna(); g = G.reindex(u.gsis_id).to_numpy()
    cols = {c: i for i, c in enumerate(G.columns)}; at = lambda k: np.array([g[i, cols[wk - k]] if wk - k in cols else np.nan for i, wk in enumerate(u.week)])
    u['last1'], u['last2'] = at(1), at(2); u['mean'] = [np.nanmean(g[i, [cols[c] for c in range(1, wk) if c in cols]]) if wk > 1 and np.isfinite(g[i, [cols[c] for c in range(1, wk) if c in cols]]).any() else np.nan for i, wk in enumerate(u.week)]
    prev = w[w.season.eq(y - 1)].groupby('gsis_id').pts.mean(); u['prev'] = u.gsis_id.map(prev).to_numpy(); b = b.merge(u, on=['gsis_id', 'week'], how='left')
    e = f.ecr(['dynasty-offense', 'dynasty-overall']); e = e.sort_values('scrape_date').drop_duplicates(['scrape_date', 'fp_id']); e['fp_id'] = e.fp_id.astype(str)
    b = b.sort_values('ts'); s = np.sort(e.scrape_date.unique()); i = np.searchsorted(s, b.ts.dt.normalize().to_numpy().astype(s.dtype), side='left') - 1; b['snap'] = [s[j] if j >= 0 else np.datetime64('NaT') for j in i]
    return b.merge(e[['scrape_date', 'fp_id', 'ecr']], left_on=['snap', 'fp_id'], right_on=['scrape_date', 'fp_id'], how='left')


def rivals(b, res, k_l, k_m):
    """For every auction: price level of the league so far, money left, and the rivals' shrunken habits, all from earlier weeks."""
    out = {c: np.zeros(len(b)) for c in ('level', 'left', 'left_max', 'habit_mean', 'habit_top3', 'habit_rich')}; b = b.reset_index(drop=True)
    for (lg), ix in b.groupby('league_id').indices.items():
        g = b.iloc[ix]; wk, fr, rr, am = g.week.to_numpy(), g.fr.to_numpy() - 1, res[ix], (g.amount / g.budget).to_numpy()
        for w in np.unique(wk):
            p, q = wk < w, ix[wk == w]; n, s = np.bincount(fr[p], minlength=12)[:12], np.bincount(fr[p], rr[p], minlength=12)[:12]; sp = np.clip(1 - np.bincount(fr[p], am[p], minlength=12)[:12], 0, 1)
            lev = rr[p].sum() / (p.sum() + k_l); h = np.where(n > 0, (s - n * lev) / (n + k_m), 0); act = (n + 1) / (n + 1).sum()
            out['level'][q], out['left'][q], out['left_max'][q] = lev, sp.mean(), np.sort(sp)[-3:].mean(); out['habit_mean'][q] = act @ h; out['habit_top3'][q] = np.sort(h)[-3:].mean(); out['habit_rich'][q] = (act * sp) @ h / max(1e-9, act @ sp)
    return pd.DataFrame(out)


def ladder(b, res, split, k_l=20, k_m=5):
    R = rivals(b, res, k_l, k_m); X = {'league price level so far': ['level'], '+ money left': ['level', 'left', 'left_max'], "+ every rival's own habit": ['level', 'left', 'left_max', 'habit_mean', 'habit_top3', 'habit_rich']}
    tr, te = split; L = b.league_id.to_numpy()[te]; e0 = res[te] ** 2; out = {}; base = float(e0.mean()); pe = e0; m0 = res[tr].mean(); e0 = (res[te] - m0) ** 2; pe = e0
    for n, c in X.items():
        A = np.c_[np.ones(tr.sum()), R.loc[tr, c]]; be = np.linalg.lstsq(A, res[tr], rcond=None)[0]; e = (res[te] - np.c_[np.ones(te.sum()), R.loc[te, c]] @ be) ** 2
        t, c1 = ci_ratio(e0 - e, e0, L); a, c2 = ci_ratio(pe - e, e0, L); out[n] = {'error_removed_total': t, 'ci': c1, 'added_by_this_step': a, 'added_ci': c2}; pe = e
    out['n_test'] = int(te.sum()); return out


def main():
    a = pd.read_parquet(TMP / 'pickups.parquet'); a = a[a.type.eq('BBID_WAIVER') & a.amount.notna() & a.pos.isin(POS)].copy(); a['y'] = np.log1p(100 * a.amount / a.budget); out = {}
    b = player_facts(a[a.year.eq(2020)], 2020); b['posi'] = b.pos.map({p: i for i, p in enumerate(POS)}); b['sfi'] = b.sf.astype(int); b['drafted'] = b.ecr.fillna(400)
    b = b.sort_values(['league_id', 'ts']).reset_index(drop=True); pred = np.full(len(b), np.nan)
    from sklearn.linear_model import RidgeCV
    lg = lambda v: np.log1p(np.clip(v.fillna(0), 0, None)); F = pd.DataFrame({'l1': lg(b.last1), 'l2': lg(b.last2), 'mean': lg(b['mean']), 'prev': lg(b.prev), 'new': b.last1.isna().astype(float), 'price': np.exp(-.02343 * b.drafted / 2), 'ranked': b.ecr.notna().astype(float), 'wk': b.week / 13.})
    for i, p_ in enumerate(POS): F[p_] = b.posi.eq(i).astype(float); F[p_ + '_l1'] = F[p_] * F.l1; F[p_ + '_sf'] = F[p_] * b.sfi
    pw = b.assign(**{f'F{i}': F.iloc[:, i] for i in range(F.shape[1])}).groupby(['week', 'player_id', 'sf']); T_ = pw[[f'F{i}' for i in range(F.shape[1])]].mean(); ty, tn = pw.y.mean().to_numpy(), pw.size().to_numpy(); tw = T_.index.get_level_values(0).to_numpy()
    for w in range(3, 14):          # one row per player-week, weight n / (n + 5): 30,000 bids are only about 2,000 different player-weeks
        m = RidgeCV(np.logspace(-1, 3, 9)).fit(T_[tw < w], ty[tw < w], sample_weight=(tn / (tn + 5))[tw < w]); te = (b.week == w).to_numpy(); pred[te] = m.predict(F[te].to_numpy())
    q = np.isfinite(pred); c = b[q].reset_index(drop=True); res = (c.y - pred[q]).to_numpy(); te = c.week.ge(8).to_numpy(); v0 = ((c.y[te] - c.y[~te].mean()) ** 2)
    out['with player facts known before the deadline (2020, weeks 8 to 13)'] = {'player_facts_vs_flat_average': ci_ratio(v0 - res[te] ** 2, v0, c.league_id[te]), **ladder(c, res, (~te, te))}
    # stricter player control: what the same player cost in the same week in other leagues of the same format (nobody knows this in time)
    z = pd.read_parquet(TMP / 'bids_res.parquet'); z = z.sort_values(['year', 'league_id', 'ts']).reset_index(drop=True); z['league_id'] = z.league_id * 10 + z.year % 10; tr, te = z.year.eq(2019).to_numpy() & z.week.ge(3).to_numpy(), z.year.eq(2020).to_numpy() & z.week.ge(3).to_numpy(); r0 = z.res.to_numpy()
    out['against the price of the same player in the same week elsewhere (train 2019, test 2020)'] = ladder(z, r0, (tr, te))
    # upper bound: if you knew who wins, how much would his own record help
    g = z.assign(o=z.groupby(['league_id', 'fr']).res.cumsum() - z.res, n=z.groupby(['league_id', 'fr']).cumcount(), lo=z.groupby('league_id').res.cumsum() - z.res, ln=z.groupby('league_id').cumcount()); lev = g.lo / (g.ln + 20); h = lev + (g.o - g.n * lev) / (g.n + 5); e0, e1 = (r0 - lev) ** 2, (r0 - h) ** 2
    out['if you already knew who wins the player'] = {'his_own_record_removes': ci_ratio((e0 - e1)[te], e0[te], z.league_id[te])}
    save('bid_forecast.json', {'_meta': {'label': 'REAL', 'target': 'log(1 + winning bid in percent of the season budget)', 'note': 'Winning bids only. Sleeper also shows losing bids, which this archive does not have.', 'intervals': '95%, leagues resampled'}, **out})
    for k_, v in out.items(): print(k_); [print('   ', a_, {x: ([round(float(i), 4) for i in y] if isinstance(y, (list, tuple)) and not isinstance(y[1], list) else (round(y[0], 4), [round(i, 4) for i in y[1]]) if isinstance(y, tuple) else round(y, 4)) for x, y in b_.items()} if isinstance(b_, dict) else b_) for a_, b_ in v.items()]


if __name__ == '__main__': main()
