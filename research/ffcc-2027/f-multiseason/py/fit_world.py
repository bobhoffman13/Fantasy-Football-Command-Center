"""REAL. Fits the year-to-year player process used by sim.mjs and writes world_params.json (aggregated coefficients only) plus
bootstrap refits that resample whole seasons (param_draws.json).

State of a player before a season: M (projected points per game), L = ln(price rank + 12), age, experience.
  price       L = g(M, age, experience) + u                       u = what the market knows or believes beyond this year's projection
  season      true season mean = M + d, weekly points around it, weeks available from a two-state chain
  next M      M' / ageing(age) = b.[1, M, surprise, missed, missed*M, u, rookie, second year] + noise
  next u      u' = c.[1, u, surprise, news, missed, rookie, second year, age over 28] + noise,   news = M' - ageing*(M + K*surprise)
  exit        logit of leaving the list entirely
surprise = (ppg - M) * g / (g + kk): a season counts more when more games were played.
"""
from realdata import *
from sklearn.linear_model import LogisticRegression

KNOT = {'QB': (15., 19.), 'RB': (8., 12.), 'WR': (8., 12.), 'TE': (6., 9.)}; AGEK = {'QB': 31., 'RB': 25.5, 'WR': 27.5, 'TE': 28.5}
KK = {'QB': 8, 'RB': 6, 'WR': 6, 'TE': 6}; KS = 0.7
FIT_MAX = 300                                        # deeper ranks are worth nothing and carry no information


def price_x(M, age, exp, p):
    m = np.asarray(M, float); a = np.asarray(age, float) - 26; e0 = (np.asarray(exp) <= 0) * 1.0; e1 = (np.asarray(exp) == 1) * 1.0
    return np.c_[np.ones(len(m)), m / 10, np.maximum(m - KNOT[p][0], 0) / 10, np.maximum(m - KNOT[p][1], 0) / 10, a, np.maximum(a + 26 - AGEK[p], 0), e0, e1, e0 * m / 10]


def ols(X, y, w):
    X, y, s = np.asarray(X, float), np.asarray(y, float), np.sqrt(np.asarray(w, float)); b, *_ = np.linalg.lstsq(X * s[:, None], y * s, rcond=None); e = y - X @ b; return b, e


def spread(e, m, w):
    """Residual spread as a straight line in M (never below a third of the average)."""
    b, _ = ols(np.c_[np.ones(len(m)), m], np.abs(e) * 1.2533, w); return [float(b[0]), float(b[1]), float(np.sqrt(np.average(e ** 2, weights=w)))]


def transitions(p):
    """Attach next season's projection and price. Not on next year's projection list and not priced = gone."""
    pr = preseason_ranks()[['season', 'gsis_id', 'prank']].dropna(); pr['season'] -= 1; n = p[['season', 'pid', 'R']].copy(); n['season'] -= 1
    t = p[p.season <= 2025].merge(n.rename(columns={'R': 'R1'}), on=['season', 'pid'], how='left').merge(pr.rename(columns={'prank': 'prank1'}), on=['season', 'gsis_id'], how='left')
    t['gone'] = (t.R1.isna() & t.prank1.isna()).astype(float); t['M1'] = np.nan
    for q in POS:
        k = t.pos == q; t.loc[k, 'M1'] = np.where(t[k].prank1.notna(), curve(q, t[k].prank1.fillna(999)), UNRANKED[q])
    t['L1'] = np.log(t.R1.fillna(345).clip(upper=345) + 12); t['A'] = [age_factor(q, a) for q, a in zip(t.pos, t.age)]
    kk = t.pos.map(KK); t['sur'] = np.where(t.g > 0, (t.ppg.fillna(0) - t.M) * t.g / (t.g + kk), 0.0); t['miss'] = (1 - t.g / t.G).clip(0, 1)
    return t


def fit(p, t, seasons=None):
    """seasons: list of outcome seasons with repetition (bootstrap); None = every season once."""
    out = {}
    cnt = lambda s: s.map(pd.Series(seasons).value_counts()).fillna(0).to_numpy(float) if seasons is not None else np.ones(len(s))
    for q in POS:
        z = p[(p.pos == q) & (p.R <= FIT_MAX)]; w = cnt(z.season)
        g, e = ols(price_x(z.M, z.age, z.exp, q), z.L.to_numpy(), w); o = {'price': {'coef': g.tolist(), 'sd': float(np.sqrt(np.average(e ** 2, weights=w)))}}
        x = t[(t.pos == q) & (t.R <= FIT_MAX)].copy(); w = cnt(x.season); x['u'] = x.L - price_x(x.M, x.age, x.exp, q) @ g
        o['gone'] = None
        lg = LogisticRegression(C=10.0, max_iter=500).fit(np.c_[x.L - 5, np.maximum(x.age - 29, 0), (x.g == 0) * 1.0], x.gone, sample_weight=w + 1e-9) if x.gone.sum() >= 4 else None
        if lg is not None: o['gone'] = [float(lg.intercept_[0])] + lg.coef_[0].tolist()
        k = (x.gone == 0).to_numpy(); x, w = x[k], w[k]; e0, e1 = (x.exp <= 0) * 1.0, (x.exp == 1) * 1.0
        X = np.c_[np.ones(len(x)), x.M, x.sur, x.miss, x.miss * x.M, x.u, e0, e1]; y = (x.M1 / x.A).to_numpy(); b, e = ols(X, y, w); o['M'] = {'coef': b.tolist(), 'sd': spread(e, x.M.to_numpy(), w), 'r2': float(1 - np.average(e ** 2, weights=w) / np.average((y - np.average(y, weights=w)) ** 2, weights=w))}
        x['u1'] = x.L1 - price_x(x.M1, x.age + 1, x.exp + 1, q) @ g; s = (x.R <= 200).to_numpy(); news = x.M1 - x.A * (x.M + KS * x.sur)
        X = np.c_[np.ones(len(x)), x.u, x.sur, news, x.miss, e0, e1, np.maximum(x.age - 28, 0)][s]; c, e = ols(X, x.u1.to_numpy()[s], w[s]); o['u'] = {'coef': c.tolist(), 'sd': float(np.sqrt(np.average(e ** 2, weights=w[s])))}
        r = x[(x.g >= 6) & x.wvar.notna() & (x.M > UNRANKED[q])]; wr = cnt(r.season); d2 = (r.ppg - r.M) ** 2 - r.wvar / r.g; rk = (r.exp <= 0).to_numpy()
        o['season'] = {'sd': float(np.sqrt(max(.5, np.average(d2, weights=wr)))), 'sdRookie': float(np.sqrt(max(.5, np.average(d2[rk], weights=wr[rk])))) if wr[rk].sum() > 25 else None, 'bias': float(np.average(r.ppg - r.M, weights=wr)), 'n': int(len(r))}
        out[q] = o
    return out


def availability():
    """Two-state weekly chain by positional projection rank: share available in week 1, and the chance to be available next week if
    available (stay) or not (back). Byes are removed first."""
    d = load(); d = d[d.available & d.season.between(2020, 2025)]; g = f.games(); g = g[(g.game_type == 'REG') & g.season.between(2020, 2025)]
    tw = pd.concat([g[['season', 'week', c]].rename(columns={c: 'team'}) for c in ('home_team', 'away_team')]); play = tw.groupby(['season', 'team']).week.apply(set)
    on = d.groupby(['gsis_id', 'season']).week.apply(set); team = d.groupby(['gsis_id', 'season']).team.agg(lambda x: x.mode().iloc[0]); pr = preseason_ranks(); out = {}
    CUT = {'QB': (12, 24, 32, 40, 60), 'RB': (12, 24, 48, 80, 130), 'WR': (12, 36, 60, 100, 170), 'TE': (12, 24, 40, 60, 90)}
    for q in POS:
        out[q] = {'cut': list(CUT[q]), 'share': [], 'stay': [], 'back': [], 'n': []}; lo = 0
        for hi in CUT[q]:
            z = pr[(pr.pos == q) & (pr.prank > lo) & (pr.prank <= hi) & pr.season.between(2020, 2025)]; ii = io = oi = oo = first = av = tot = 0
            for i, s in zip(z.gsis_id, z.season):
                w = on.get((i, s), set()); tm = team.get((i, s)); weeks = sorted((play.get((s, tm), set(range(1, 18))) if tm is not None else set(range(1, 17))) & set(range(1, 17 if s < 2021 else 18))); seq = [k in w for k in weeks]
                first += seq[0]; av += sum(seq); tot += len(seq)
                for a, b in zip(seq, seq[1:]):
                    if a and b: ii += 1
                    elif a: io += 1
                    elif b: oi += 1
                    else: oo += 1
            out[q]['share'].append(av / tot); out[q]['stay'].append(ii / (ii + io)); out[q]['back'].append(oi / max(1, oi + oo)); out[q]['n'].append(len(z)); lo = hi
    return out


def prior_games():
    """How many games is the preseason projection worth when a manager updates it during the season? Best squared error, 2020-2025."""
    d = load(); d = d[d.available & d.season.between(2020, 2025)].sort_values(['gsis_id', 'season', 'week']); k = [d.gsis_id, d.season]; s0 = d.groupby(k).pts.cumsum() - d.pts; n0 = d.groupby(k).cumcount(); out = {}
    for q in POS:
        m = ((d.pos == q) & (d.prior > UNRANKED[q])).to_numpy(); err = [(((K * d.prior[m] + s0[m]) / (K + n0[m]) - d.pts[m]) ** 2).mean() for K in range(1, 25)]; out[q] = int(np.argmin(err)) + 1
    return out


def rookies(p, t, seasons=None):
    """Position by rookie slot, first-year projection given price, age. Price by slot itself comes from shared/params/picks.json."""
    r = p[p.exp <= 0].copy(); r['k'] = r.groupby('season').R.rank(method='first'); r = r[r.k <= 60]
    if seasons is not None: r = pd.concat([r[r.season == s] for s in seasons if (r.season == s).any()])
    mix = []
    for c in range(1, 61):                            # smoothed share of each position around slot c
        w = np.exp(-.5 * ((np.log(r.k) - np.log(c)) / .35) ** 2); v = np.array([w[r.pos == q].sum() for q in POS]) + .02; mix.append((v / v.sum()).round(3).tolist())
    o = {'mix': mix, 'M': {}, 'age': {}}
    for q in POS:
        z = r[r.pos == q]; b, e = ols(np.c_[np.ones(len(z)), z.L], z.M.to_numpy(), np.ones(len(z))); o['M'][q] = [float(b[0]), float(b[1]), float(e.std())]; o['age'][q] = [float(z.age.mean()), float(z.age.std())]
    return o


def rounded(o, k=4):
    if isinstance(o, dict): return {a: rounded(b, k) for a, b in o.items()}
    if isinstance(o, (list, tuple)): return [rounded(b, k) for b in o]
    return round(o, k) if isinstance(o, float) else o


def main(B=60):
    av, pg = availability(), prior_games(); print('prior games', pg); print(json.dumps(rounded(av, 3)))
    res = {'_meta': {'label': 'REAL', 'what': 'year-to-year player process for the multi-season simulator; aggregated regression coefficients', 'source': 'FantasyPros preseason and dynasty consensus via DynastyProcess, nflverse weekly results', 'seasons': {'superflex': 'Aug 2021 to Aug 2026, 5 transitions', 'oneQb': 'Aug 2020 to Aug 2026, 6 transitions', 'availability': '2020-2025'},
                     'scoring': 'half-PPR, no TE premium', 'fitOn': f'players with price rank <= {FIT_MAX}', 'knots': KNOT, 'ageKnot': AGEK, 'surpriseGames': KK, 'keepSurprise': KS, 'priceTerms': '1, M/10, (M-k1)+/10, (M-k2)+/10, age-26, (age-ageKnot)+, rookie, second year, rookie*M/10',
                     'MTerms': '1, M, surprise, missed share, missed*M, u, rookie, second year; result times the ageing factor', 'uTerms': '1, u, surprise, news, missed share, rookie, second year, (age-28)+', 'goneTerms': 'logit: 1, L-5, (age-29)+, no games'}, 'availability': av, 'priorGames': pg, 'format': {}}
    draws = {}; rng = np.random.default_rng(2027)
    for fmt, name in (('sf', 'superflex'), ('oneqb', 'oneQb')):
        p = pd.read_parquet(TMP / f'panel_{fmt}.parquet') if (TMP / f'panel_{fmt}.parquet').exists() else panel(fmt); t = transitions(p); t.to_parquet(TMP / f'trans_{fmt}.parquet'); ys = sorted(t.season.unique())
        res['format'][name] = {'pos': fit(p, t), 'rookies': rookies(p, t), 'n': {q: int((t.pos == q).sum()) for q in POS}}; draws[name] = []
        for q in POS: o = res['format'][name]['pos'][q]; print(name, q, {k: rounded(v, 3) for k, v in o.items()})
        for b in range(B):
            s = [int(x) for x in rng.choice(ys, len(ys))]; o = fit(p, t, s); draws[name].append({'seasons': s, 'pos': o, 'rookies': {'M': rookies(p, t, s)['M']}})
        for q in POS: print('   ', q, 'M coef sd over draws', np.std([d['pos'][q]['M']['coef'] for d in draws[name]], 0).round(2).tolist(), 'u', np.std([d['pos'][q]['u']['coef'] for d in draws[name]], 0).round(3).tolist(), 'season sd', round(float(np.std([d['pos'][q]['season']['sd'] for d in draws[name]])), 2))
    (MINE / 'world_params.json').write_text(json.dumps(rounded(res), indent=1) + '\n'); (OUT / 'param_draws.json').write_text(json.dumps({'_meta': {'label': 'REAL', 'what': f'{B} refits of world_params.json, each on seasons resampled with replacement', 'use': 'parameter uncertainty in run_uncertainty.mjs'}, **rounded(draws)}) + '\n')


if __name__ == '__main__': main()
