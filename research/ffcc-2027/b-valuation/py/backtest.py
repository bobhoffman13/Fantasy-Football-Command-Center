"""PART 1 (REAL). Which valuation known on the day best predicts what happens next? Two targets, never mixed:
  points  value above replacement in the next 1, 2, 3 seasons      price  consensus price 12 and 24 months later
Chronological, no survivorship filter (players who vanish count as 0), whole seasons are the unit of uncertainty.
Main test: outcomes 2020-2025. Hold-out: outcome season 2026, weeks 1-15. Run cohorts.py first."""
import warnings; warnings.filterwarnings('ignore')
from cohorts import *
from aging import fit_until
from scipy.stats import norm, spearmanr, rankdata, t as tdist
from sklearn.linear_model import PoissonRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.isotonic import IsotonicRegression
import lightgbm as lgb

R = repl(); GAMES = 15
AGEFIT = fit_until(2019)                     # curves known before the first decision date
FLAT = {p: {**AGEFIT[p], 'prod': np.ones_like(AGEFIT[p]['prod'])} for p in POS}      # ablation: nobody ages (exits stay)


@functools.lru_cache(maxsize=None)
def rank_curve(pos, season, strict=True):
    """Preseason positional rank -> points and receptions per game. strict: only seasons before `season` (2020 has none, so it borrows
    2021-2025 and is marked in _meta). strict=False: every season except the test season, as in the first version."""
    d = load(); x = d[(d.pos == pos) & d.available & d.season.between(2020, 2025) & d.prank.notna()]
    x = x[x.season < season] if strict and season > 2020 else x[x.season != season]
    g = x.groupby(['gsis_id', 'season']).agg(prank=('prank', 'first'), ppg=('pts', 'mean'), rec=('rec', 'mean'), n=('pts', 'size')).query('n>=4')
    r = np.arange(1, 121); fit = lambda y: np.minimum.accumulate(pd.Series(IsotonicRegression(increasing=False, out_of_bounds='clip').fit(g.prank, y, sample_weight=g.n).predict(r)).rolling(7, center=True, min_periods=1).mean().to_numpy())
    return fit(g.ppg), fit(g.rec)


def dcf(ppg, age, pos, fm, H, disc=1.0, lag=0, fit=None):
    """Expected points above replacement over years 1..H: ppg aged by the curve, chance of still playing, and the option value
    of being droppable (a player below replacement is worth 0, not a negative number). lag=1: ppg describes LAST season, so the
    first year is already one ageing step away (the first version forgot this step)."""
    fit = fit or AGEFIT; tot = np.zeros(len(ppg)); mult = np.ones(len(ppg)); live = np.ones(len(ppg)); a = age - lag
    step = lambda a, k: np.array([fit[p][k][int(np.clip(np.floor(x), fit[p]['lo'], fit[p]['hi'])) - fit[p]['lo']] for x, p in zip(a, pos)])
    r = np.array([R[fm][p] for p in pos])
    for h in range(1 - lag, H + 1):
        if h >= 1:
            sd = np.array([fit[p]['sd'][min(h, 5)] for p in pos]); mu = ppg * mult; z = (mu - r) / sd
            tot += disc ** (h - 1) * live * GAMES * ((mu - r) * norm.cdf(z) + sd * norm.pdf(z))
        mult = mult * step(a, 'prod'); live = live * step(a, 'plays'); a = a + 1
    return tot


def add_features(c):
    g1, g2, g3 = c.gp_1, .6 * c.gp_2, .3 * c.gp_3; num = g1 * c.ppg_1.fillna(0) + g2 * c.ppg_2.fillna(0) + g3 * c.ppg_3.fillna(0)
    base = c.pos.map(R['sf']) * .6; c['wppg'] = (num + 4 * base) / (g1 + g2 + g3 + 4); c['nohist'] = (g1 + g2 + g3) == 0
    # projection from the redraft consensus (August cohorts only)
    for nm, strict in (('proj', True), ('proj_loso', False)):
        c[nm] = np.nan; c[nm + '_rec'] = np.nan
        for s in PRE:
            for p in POS:
                k = (c.cohort == f'pre{s}') & (c.pos == p); cur, rec = rank_curve(p, s, strict); r = c[k].prank.fillna(121).clip(upper=120)
                c.loc[k, nm] = np.interp(r, np.arange(1, 121), cur); c.loc[k, nm + '_rec'] = np.interp(r, np.arange(1, 121), rec)
    te = c.pos == 'TE'; q = lambda x: x.to_numpy()
    for fm in FMT:
        rr = c.pos.map(R[fm]); tep = FORMATS[FMT[fm]]['tep']; tiny = 1e-4 * c.m_sf / 1e4
        # history is stored with a 0.5 TE bonus; take it out again for the format without one (0.49 receptions per half-PPR point)
        w = c.wppg if tep else c.wppg / np.where(te, 1.245, 1); l1 = c.ppg_1.fillna(0) if tep else c.ppg_1.fillna(0) / np.where(te, 1.245, 1); pj, pl = c.proj + np.where(te, tep * c.proj_rec, 0), c.proj_loso + np.where(te, tep * c.proj_loso_rec, 0)
        c[f'last_{fm}'] = np.where(c.gp_1 > 0, c.gp_1 * (l1 - rr).clip(lower=0) + .01 * l1, -1); c[f'proj_{fm}'] = pj - rr
        for H in range(1, 6):
            c[f'flat_{fm}_{H}'] = np.where(c.nohist, -1 + tiny, dcf(q(w), q(c.age), q(c.pos), fm, H, lag=1, fit=FLAT)); c[f'dcf_{fm}_{H}'] = np.where(c.nohist, -1 + tiny, dcf(q(w), q(c.age), q(c.pos), fm, H, lag=1))
            c[f'pdcf_{fm}_{H}'] = dcf(q(pj.fillna(0)), q(c.age), q(c.pos), fm, H); c[f'pflat_{fm}_{H}'] = dcf(q(pj.fillna(0)), q(c.age), q(c.pos), fm, H, fit=FLAT); c[f'ploso_{fm}_{H}'] = dcf(q(pl.fillna(0)), q(c.age), q(c.pos), fm, H)
        c[f'surplus_{fm}'] = np.where(c.nohist, -1 + tiny, dcf(q(w), q(c.age), q(c.pos), fm, 5, disc=.8, lag=1)); c[f'psurplus_{fm}'] = dcf(q(pj.fillna(0)), q(c.age), q(c.pos), fm, 5, disc=.8)
        c[f'm_{fm}'] = c[f'm_{PRICE[fm]}']; c[f'logv_{fm}'] = np.log(c[f'm_{fm}'].clip(lower=20))
        for m in (12, 24): c[f'v{m}_{fm}'] = c[f'v{m}_{PRICE[fm]}']
    return c


def as_market(score, market):
    """Express any ranking in market units: the k-th best by the score gets the k-th highest market value."""
    return np.sort(market)[::-1][rankdata(-score, method='ordinal').astype(int) - 1]


def design(c, fm, kind):
    lv = c[f'logv_{fm}'].to_numpy(); ag = c.age.to_numpy() - 25.5; X = [lv, lv ** 2 / 10]
    for p in POS: i = (c.pos == p).to_numpy(float); X += [i, i * lv] + ([i * ag] if 'age' in kind else [])
    if 'prod' in kind: X += [np.log1p(c[f'dcf_{fm}_1'].clip(lower=0).to_numpy()), c.nohist.to_numpy(float)]
    return np.column_stack(X)


GB = ['age', 'exp', 'draft_pick', 'ppg_1', 'ppg_2', 'ppg_3', 'gp_1', 'gp_2', 'wppg']


def gx(c, fm): return np.column_stack([c[f'logv_{fm}'], c[f'dcf_{fm}_1'], *[c[k].astype(float) for k in GB], *[(c.pos == p).astype(float) for p in POS]])


def learned(c, fm, kind, target, closed):
    """target column fitted on rows where `closed` is true (their outcome was already known). Returns the fitted predictor."""
    tr = c[closed & c[target].notna()]
    if tr['first'].nunique() < 1 or len(tr) < 200: return None
    y = tr[target].clip(lower=0).to_numpy()
    if kind == 'gbm':
        m = lgb.LGBMRegressor(objective='poisson', n_estimators=120, learning_rate=.05, num_leaves=7, min_child_samples=40, subsample=.8, subsample_freq=1, colsample_bytree=.7, reg_lambda=5, n_jobs=1, random_state=1, verbose=-1,
                              monotone_constraints=[1] + [0] * (len(GB) + 5)).fit(gx(tr, fm), y)
        return lambda q: m.predict(gx(q, fm))
    if kind == 'table':       # price times one factor per position and age band, shrunk to the overall factor: no regression needed
        band = lambda q: q.pos + np.digitize(q.age, (24, 27, 30)).astype(str); g = pd.DataFrame({'b': band(tr), 'y': y, 'v': tr[f'm_{fm}'].to_numpy()}).groupby('b')[['y', 'v']].sum(); k = y.sum() / tr[f'm_{fm}'].sum(); s0 = 3 * tr[f'm_{fm}'].nlargest(200).mean()
        fac = (g.y + k * s0) / (g.v + s0); return lambda q: q[f'm_{fm}'].to_numpy() * band(q).map(fac).fillna(k).to_numpy()
    sc = StandardScaler().fit(design(tr, fm, kind)); m = PoissonRegressor(alpha=.05 * max(y.mean(), 1), max_iter=2000).fit(sc.transform(design(tr, fm, kind)), y)
    return lambda q: m.predict(sc.transform(design(q, fm, kind)))


LEARN = (('table', 'price x age table'), ('pos age', 'price, position, age (regression)'), ('pos age prod', 'regression plus production'), ('gbm', 'gradient boosting'))


def static_scores(c, fm, H):
    """Scores that need no training. A blend leaves players without any production record (rookies) at their market price."""
    aug, mk = (c.kind == 'pre').to_numpy(), c[f'm_{fm}'].to_numpy(); pick = lambda col: np.where(aug, c[col], np.nan)
    s = {'market': mk, 'last season': c[f'last_{fm}'].to_numpy(), 'PAR without ageing': c[f'flat_{fm}_{H}'].to_numpy(), 'PAR with age curves': c[f'dcf_{fm}_{H}'].to_numpy(), 'discounted 5-year surplus': c[f'surplus_{fm}'].to_numpy(),
         'redraft consensus': pick(f'proj_{fm}'), 'redraft consensus with age curves': pick(f'pdcf_{fm}_{H}'), 'redraft discounted 5-year surplus': pick(f'psurplus_{fm}')}
    for w, src, nm in ((.25, 'PAR with age curves', 'blend 75/25 PAR'), (.5, 'PAR with age curves', 'blend 50/50 PAR'), (.25, 'redraft consensus with age curves', 'blend 75/25 redraft'), (.5, 'redraft consensus with age curves', 'blend 50/50 redraft')):
        z = np.full(len(c), np.nan)
        for q in c.cohort.unique():
            i = np.flatnonzero((c.cohort == q).to_numpy())
            if np.isnan(s[src][i]).any(): continue
            has = i if 'redraft' in nm else i[~c.nohist.to_numpy()[i]]; z[i] = mk[i]; z[has] = (1 - w) * mk[has] + w * as_market(s[src][has], mk[has])
        s[nm] = z
    return s


def scores(c, fm, H, learn=True):
    """Every candidate's score for horizon H (sum of years 1..H). Learned models: the year-h part is trained only where that year had ended."""
    s = static_scores(c, fm, H)
    for kind, nm in LEARN if learn else ():
        z = np.full(len(c), np.nan)
        for q in c.cohort.unique():
            i = (c.cohort == q).to_numpy(); S = c['first'][i].iloc[0]; tot = np.zeros(i.sum())
            for h in range(1, H + 1):
                fn = learned(c, fm, kind, f'y_{fm}_started_{h}', c['first'] + h - 1 <= S - 1); tot = None if fn is None or tot is None else tot + fn(c[i])
            if tot is not None: z[i] = tot
        s[nm] = z
    return s


def value_scores(c, fm, m):
    """Candidates for predicting the consensus price m months ahead."""
    s = {k: v for k, v in static_scores(c, fm, 3).items() if k in ('market', 'PAR with age curves', 'discounted 5-year surplus', 'redraft consensus with age curves', 'blend 75/25 PAR', 'blend 75/25 redraft')}
    for kind, nm in LEARN:
        z = np.full(len(c), np.nan)
        for q in c.cohort.unique():
            i = (c.cohort == q).to_numpy(); fn = learned(c, fm, kind, f'v{m}_{fm}', c.date + pd.DateOffset(months=m) <= c.date[i].iloc[0])
            if fn: z[i] = fn(c[i])
        s[nm] = z
    return s


# ---------------------------------------------------------------- decisions
TOP, TOL = 150, .05


def pairs_eq(v, tol=TOL, top=TOP):
    o = np.argsort(-v)[:top]; a, b = np.triu_indices(len(o), 1); i, j = o[a], o[b]; k = np.abs(v[i] - v[j]) <= tol * np.maximum(v[i], v[j]); return i[k], j[k]


def judge(score, y, market, pos, resale, pref=None):
    """Decision metrics for one cohort. pref: preference used for the price-equal choice (default: the score itself)."""
    top = np.argsort(-market)[:200]; out = {'spearman200': spearmanr(score[top], y[top]).statistic}; best = np.sort(y)[::-1]
    for k in (24, 100): out[f'capture{k}'] = y[np.argsort(-score, kind='stable')[:k]].sum() / best[:k].sum()
    i, j = pairs_eq(market); p = score if pref is None else pref; d = p[i] - p[j]; hi, lo = np.where(d >= 0, i, j), np.where(d >= 0, j, i); tie = d == 0
    w = np.where(tie | (y[hi] == y[lo]), .5, (y[hi] > y[lo]).astype(float)); out['pairs'] = w.mean(); out['pairPoints'] = np.where(tie, 0, y[hi] - y[lo]).mean(); same = pos[i] == pos[j]; out['pairsSamePos'] = w[same].mean()
    for m, v in resale.items(): out[f'pairResale{m}'] = np.where(tie, 0, (v[hi] - v[lo]) / market[lo]).mean() if not np.isnan(v).any() else np.nan
    return out


METRICS = ('spearman200', 'capture24', 'capture100', 'pairs', 'pairsSamePos', 'pairPoints', 'pairResale12', 'pairResale24')


def run(c, fm, sc, y, prefs=None):
    """Judge every candidate in `sc` against target vector y, cohort by cohort. prefs: rules that only decide between price-equal players."""
    rows = []; y = np.asarray(y, float)
    for q in c.cohort.unique():
        i = (c.cohort == q).to_numpy(); yy = y[i]
        if np.isnan(yy).any() or yy.sum() == 0: continue
        mk, ps = c.loc[i, f'm_{fm}'].to_numpy(), c.loc[i, 'pos'].to_numpy(); rs = {m: c.loc[i, f'v{m}_{fm}'].to_numpy() for m in (12, 24)}
        for k, v in sc.items(): rows.append({'cohort': q, 'first': c['first'][i].iloc[0], 'candidate': k, **(judge(v[i], yy, mk, ps, rs) if not np.isnan(v[i]).any() else {'spearman200': np.nan})})
        for k, v in (prefs or {}).items():
            if not np.isnan(v[i]).any(): rows.append({'cohort': q, 'first': c['first'][i].iloc[0], 'candidate': k, **judge(mk, yy, mk, ps, rs, v[i])})
    return pd.DataFrame(rows)


def summarise(tab, ref='market'):
    """Paired against the market on the same cohorts. The unit is the outcome season (February and August cohorts of one season together);
    intervals are t intervals over those 4 to 6 numbers."""
    out = {}
    if tab.empty: return out
    for cand, g in tab.groupby('candidate', sort=False):
        g = g.dropna(subset=['spearman200'])
        if g.empty: continue
        r = tab[(tab.candidate == ref) & tab.cohort.isin(g.cohort)].set_index('cohort'); g = g.set_index('cohort'); o = {'cohorts': len(g), 'seasons': int(g['first'].nunique())}
        for m in [x for x in METRICS if x in g and g[x].notna().any()]:
            by = g[m].groupby(g['first']).mean().dropna(); db = (g[m] - r[m].reindex(g.index)).groupby(g['first']).mean().dropna(); mean, ci = t_ci(by); dm, dci = t_ci(db); rd = lambda x: None if x is None else [round(v, 4) for v in x]
            o[m] = {'mean': round(mean, 4), 'ci': rd(ci), 'vsMarket': round(dm, 4), 'vsMarketCi': rd(dci), 'better': f'{int((db > 0).sum())}/{len(db)}'}
        out[cand] = o
    return out


def show(res, m=('spearman200', 'capture24', 'pairs', 'pairPoints', 'pairResale12')):
    for k, o in res.items(): print(f'  {k:36s} {o["seasons"]}s', ' '.join(f'{x[:12]} {o[x]["mean"]:.3f} ({o[x]["vsMarket"]:+.3f} {o[x]["vsMarketCi"] and "[%.3f,%.3f]" % tuple(o[x]["vsMarketCi"])} {o[x]["better"]})' for x in m if x in o))


def years(c, fm, H, kind='started'): return sum(c[f'y_{fm}_{kind}_{h}'] for h in range(1, H + 1))


def complete(c, H, last=LAST_FULL): return (c['first'] + H - 1 <= last).to_numpy()


def player_boot(c, fm, pref, y, B=400, seed=5):
    """Same pair test, but resampling PLAYERS instead of seasons (a player appears in many cohorts, so rows are not independent)."""
    rng = np.random.default_rng(seed); I, J, W = [], [], []; code, u = pd.factorize(c.pid)
    for q in c.cohort.unique():
        k = np.flatnonzero((c.cohort == q).to_numpy())
        if np.isnan(pref[k]).any() or np.isnan(y[k]).any(): continue
        i, j = pairs_eq(c[f'm_{fm}'].to_numpy()[k]); i, j = k[i], k[j]; d, z = pref[i] - pref[j], y[i] - y[j]; I.append(code[i]); J.append(code[j]); W.append(np.where((d == 0) | (z == 0), .5, (np.sign(d) == np.sign(z)).astype(float)))
    if not I: return None
    I, J, W = map(np.concatenate, (I, J, W)); out = []
    for _ in range(B): n = np.bincount(rng.integers(0, len(u), len(u)), minlength=len(u)); w = n[I] * n[J]; out.append((w * W).sum() / w.sum())
    return [round(float(x), 3) for x in np.percentile(out, [2.5, 97.5])]


def override(c, fm, pref, y, top=TOP):
    """When a signal prefers the CHEAPER player, how often is it right, by size of the price gap? Tells when to overrule the price."""
    rows = []
    for q in c.cohort.unique():
        k = np.flatnonzero((c.cohort == q).to_numpy())
        if np.isnan(pref[k]).any() or np.isnan(y[k]).any(): continue
        v = c[f'm_{fm}'].to_numpy()[k]; o = np.argsort(-v)[:top]; a, b = np.triu_indices(len(o), 1); hi, lo = o[a], o[b]; gap = 1 - v[lo] / v[hi]; dis = pref[k][lo] > pref[k][hi]
        rows.append(pd.DataFrame({'first': c['first'].to_numpy()[k[0]], 'gap': gap, 'dis': dis, 'won': np.where(y[k][lo] == y[k][hi], .5, (y[k][lo] > y[k][hi]).astype(float)), 'gain': y[k][lo] - y[k][hi], 'v': v[hi]}))
    if not rows: return None
    d = pd.concat(rows); out = {}
    for lo, hi in ((0, .05), (.05, .15), (.15, .3), (.3, .5), (.5, .7)):
        g = d[(d.gap >= lo) & (d.gap < hi)]; x = g[g.dis]; mean, ci = t_ci(x.groupby('first').won.mean()); gm, gci = t_ci(x.groupby('first').gain.mean())
        out[f'{int(lo * 100)}-{int(hi * 100)}%'] = {'signalPrefersCheaper': round(float(g.dis.mean()), 3), 'cheaperWasBetter': round(mean, 3), 'ci': ci and [round(z, 3) for z in ci], 'gain': round(gm, 1), 'gainCi': gci and [round(z, 1) for z in gci], 'n': len(x)}
    return out


def exchange(c, fm, gap=3, tol=.1, top=TOP):
    """What does the market pay for points now? Price-equal pairs whose ages differ by 3+ years: extra points of the older player this
    season against the extra price of the younger one a year later. lambda = price units per point above replacement."""
    rows = []
    for q in c.cohort.unique():
        x = c[c.cohort == q].reset_index(drop=True); y, v12 = x[f'y_{fm}_started_1'].to_numpy(), x[f'v12_{fm}'].to_numpy()
        if np.isnan(y).any() or np.isnan(v12).any(): continue
        mk = x[f'm_{fm}'].to_numpy(); i, j = pairs_eq(mk, tol, top); da = x.age.to_numpy()[i] - x.age.to_numpy()[j]; k = np.abs(da) >= gap; old, yng = np.where(da > 0, i, j)[k], np.where(da > 0, j, i)[k]
        rk = x.gp_1.to_numpy() + x.gp_2.to_numpy() == 0
        rows.append(pd.DataFrame({'first': x['first'][0], 'price': mk[old], 'same': x.pos.to_numpy()[old] == x.pos.to_numpy()[yng], 'rookie': rk[old] | rk[yng], 'pts': y[old] - y[yng], 'pr12': v12[yng] - v12[old]}))
    d = pd.concat(rows); out = {}; lam = lambda g: g.pr12.sum() / g.pts.sum() if g.pts.sum() > 0 else np.nan
    for nm, g in (('all', d), ('price 4000+', d[d.price >= 4000]), ('price 1500-4000', d[d.price.between(1500, 4000)]), ('price under 1500', d[d.price < 1500]), ('same position', d[d.same]), ('no rookie in the pair', d[~d.rookie])):
        by = g.groupby('first'); pm, pci = t_ci(by.pts.mean()); vm, vci = t_ci(by.apply(lambda z: z.pr12.sum() / z.price.sum())); lm = [lam(z) for _, z in by]
        out[nm] = {'olderExtraPointsYear1': round(pm, 1), 'pointsCi': [round(z, 1) for z in pci], 'youngerExtraPriceShare12m': round(vm, 3), 'priceCi': [round(z, 3) for z in vci], 'priceUnitsPerPoint': round(float(lam(g)), 1), 'bySeason': [None if np.isnan(z) else round(float(z), 1) for z in lm], 'n': len(g)}
    return out


def agreement(c, fm, tol=.1, gap=1, seasons=range(2020, LAST_FULL + 1)):
    """Price-equal pairs (August) split by whether the younger player is also the better projected one. Shows when points now and later
    price point the same way, and what the choice costs when they do not. The first player is always the better PROJECTED one."""
    rows = []
    for q in c[(c.kind == 'pre') & c['first'].isin(seasons)].cohort.unique():
        x = c[c.cohort == q].reset_index(drop=True); y, v12 = x[f'y_{fm}_started_1'].to_numpy(), x[f'v12_{fm}'].to_numpy()
        if np.isnan(y).any(): continue
        mk = x[f'm_{fm}'].to_numpy(); i, j = pairs_eq(mk, tol); pr = x[f'proj_{fm}'].to_numpy(); d = pr[i] - pr[j]; hi, lo = np.where(d >= 0, i, j), np.where(d >= 0, j, i); da = x.age.to_numpy()[hi] - x.age.to_numpy()[lo]
        rows.append(pd.DataFrame({'first': x['first'][0], 'tie': d == 0, 'da': da, 'price': mk[lo], 'win': np.where(y[hi] == y[lo], .5, (y[hi] > y[lo]).astype(float)), 'pts': y[hi] - y[lo], 'dv': v12[hi] - v12[lo], 'gapPpg': np.abs(d)}))
    d = pd.concat(rows); d = d[~d.tie]; out = {}
    for nm, g in (('better projected is also younger (1+ year)', d[d.da <= -gap]), ('about the same age', d[d.da.abs() < gap]), ('better projected is older (1+ year)', d[d.da >= gap]), ('projection gap 2+ points a game', d[d.gapPpg >= 2]), ('projection gap under 1 point a game', d[d.gapPpg < 1])):
        by = g.groupby('first'); w, wc = t_ci(by.win.mean()); p, pc = t_ci(by.pts.mean()); k = g.dropna(subset=['dv']); r, rc = t_ci(k.groupby('first').apply(lambda z: z.dv.sum() / z.price.sum()))
        out[nm] = {'shareOfPairs': round(len(g) / len(d), 3), 'betterProjectedWonPoints': round(w, 3), 'wonCi': wc and [round(z, 3) for z in wc], 'extraPointsYear1': round(p, 1), 'pointsCi': pc and [round(z, 1) for z in pc], 'extraPriceShare12m': round(r, 3), 'priceCi': rc and [round(z, 3) for z in rc], 'n': len(g), 'seasons': int(g['first'].nunique())}
    return out


def calibration(c, fm='sf', top=150):
    """Forecast points above replacement divided by what happened, top 150 by price: is the discounted-surplus arithmetic at least right on average?"""
    out = {}
    for nm, k, aug in (('history with age curves', 'dcf', False), ('redraft consensus with age curves', 'pdcf', True)):
        for H in (1, 3):
            x = c[complete(c, H) & ((c.kind == 'pre') | (not aug))]; x = x[x.groupby('cohort')[f'm_{fm}'].rank(ascending=False) <= top]; y = years(x, fm, H); g = pd.DataFrame({'f': x['first'], 'pos': x.pos, 'a': x[f'{k}_{fm}_{H}'].clip(lower=0), 'y': y})
            by = g.groupby('f')[['a', 'y']].sum(); m, ci = t_ci(by.a / by.y); pp = g.groupby('pos')[['a', 'y']].sum(); out[f'{nm}, years 1 to {H}'] = {'forecastOverActual': round(m, 2), 'ci': [round(z, 2) for z in ci], **{p: round(float(pp.a[p] / pp.y[p]), 2) for p in POS}}
    return out


def pack(o):
    """Metric cells as [mean, difference to the market, interval low, interval high, seasons better]."""
    if isinstance(o, dict): return [o['mean'], o['vsMarket'], *(o['vsMarketCi'] or [None, None]), o['better']] if 'vsMarketCi' in o else {k: pack(v) for k, v in o.items()}
    return o


def spliced():
    """The first version of this backtest used DynastyProcess's own Superflex values, which change method in May 2021. Same candidates on both series."""
    out = {}
    for nm in ('cohorts', 'cohorts_dp'):
        c = add_features(pd.read_parquet(TMP / f'{nm}.parquet')); o = {}
        for H in (1, 3): ok = complete(c, H); o[f'years1to{H}'] = {k: {m: (v[m]['vsMarket'], v[m]['vsMarketCi']) for m in ('spearman200', 'pairs')} for k, v in summarise(run(c[ok].reset_index(drop=True), 'sf', {k: v[ok] for k, v in static_scores(c, 'sf', H).items()}, years(c, 'sf', H).to_numpy()[ok])).items() if k in ('PAR with age curves', 'redraft consensus with age curves', 'blend 50/50 PAR')}
        out['one method throughout (used here)' if nm == 'cohorts' else 'spliced series (first version)'] = o
    return out


def main():
    c = add_features(pd.read_parquet(TMP / 'cohorts.parquet')); c.to_parquet(TMP / 'features.parquet'); out = {'points': {}, 'price': {}, 'holdout2026': {}, 'robustness': {}, 'subsets': {}, 'override': {}, 'exchange': {}, 'agreement': {}, 'ageCurvesHelp': {}, 'playerBootstrap': {}}
    prefs = {'rule: take the younger': -c.age.to_numpy(), 'rule: take the older': c.age.to_numpy()}; core = ('market', 'PAR with age curves', 'redraft consensus with age curves', 'blend 50/50 PAR', 'blend 50/50 redraft')
    sub = lambda k: c[k].reset_index(drop=True); cut = lambda s, k: {a: b[k] for a, b in s.items()}
    for fm in FMT:
        for H in range(1, 6):
            if fm == 'sfplain' and H not in (1, 3): continue
            sc = scores(c, fm, H, learn=H <= 3); ok = complete(c, H); key = f'{fm}_years1to{H}'; y = years(c, fm, H).to_numpy()
            out['points'][key] = summarise(run(sub(ok), fm, cut(sc, ok), y[ok], cut(prefs, ok))); print('\n' + key); show(out['points'][key])
            if H <= 3:
                hold = ((c['first'] + H - 1) == LAST_SEEN).to_numpy(); out['holdout2026'][key] = summarise(run(sub(hold), fm, cut(sc, hold), y[hold], cut(prefs, hold))); print('HOLD-OUT 2026', key); show(out['holdout2026'][key])
            if fm == 'sf' and H in (1, 3):
                keep = {k: sc[k] for k in core}
                for kind in ('bestball', 'seasonfloor', 'waiverlevel'): out['robustness'][f'{key}_{kind}'] = summarise(run(sub(ok), fm, cut(keep, ok), years(c, fm, H, kind).to_numpy()[ok]))
                aug = ok & (c.kind == 'pre').to_numpy(); two = {'market': sc['market'], 'curve from earlier seasons only': sc['redraft consensus with age curves'], 'curve that also sees later seasons': c[f'ploso_{fm}_{H}'].to_numpy()}; out['robustness'][f'{key}_projectionCurve'] = summarise(run(sub(aug), fm, cut(two, aug), y[aug]))
                for nm, k in (('february', c.kind == 'feb'), ('august', c.kind == 'pre'), ('veterans', c.gp_1 > 0)): k = k.to_numpy() & ok; out['subsets'][f'{key}_{nm}'] = summarise(run(sub(k), fm, cut(keep, k), y[k]))
            if H <= 3:      # do the age curves themselves change anything? same model with and without ageing
                aug = ok & (c.kind == 'pre').to_numpy(); ab = {'history': summarise(run(sub(ok), fm, cut({'market': sc['PAR without ageing'], 'with age curves': sc['PAR with age curves']}, ok), y[ok])).get('with age curves'),
                                                               'redraft': summarise(run(sub(aug), fm, cut({'market': c[f'pflat_{fm}_{H}'].to_numpy(), 'with age curves': sc['redraft consensus with age curves']}, aug), y[aug])).get('with age curves')}
                out['ageCurvesHelp'][key] = {k: {m: {'gain': v[m]['vsMarket'], 'ci': v[m]['vsMarketCi'], 'better': v[m]['better']} for m in ('spearman200', 'pairs', 'pairPoints')} for k, v in ab.items()}
            if fm == 'sf' and H <= 3:
                out['override'][key] = {nm: override(sub(ok), fm, sc[nm][ok], y[ok]) for nm in ('PAR with age curves', 'redraft consensus with age curves')}
                out['playerBootstrap'][key] = {nm: player_boot(sub(ok), fm, sc[nm][ok], y[ok]) for nm in ('PAR with age curves', 'redraft consensus with age curves', 'price, position, age (regression)')}
        if fm == 'sfplain': continue
        for m in (12, 24):
            sc = value_scores(c, fm, m); y = c[f'v{m}_{fm}'].to_numpy(); out['price'][f'{fm}_{m}m'] = summarise(run(c, fm, sc, y, prefs)); print('\nlater price', fm, m); show(out['price'][f'{fm}_{m}m'])
            two = (('price x age table', sc['price x age table']), ('rule: take the younger', prefs['rule: take the younger']))
            out['override'][f'{fm}_price{m}m'] = {nm: override(c, fm, v, y) for nm, v in two}; out['playerBootstrap'][f'{fm}_price{m}m'] = {nm: player_boot(c, fm, v, y) for nm, v in two}
        out['exchange'][fm] = exchange(c, fm); out['agreement'][fm] = agreement(c, fm); out['agreement'][fm + '_holdout2026'] = agreement(c, fm, seasons=[LAST_SEEN])
    out['calibration'] = calibration(c); print('\ncalibration', json.dumps(out['calibration']))
    out['robustness']['splicedSeries'] = spliced(); print('\nspliced', json.dumps(out['robustness']['splicedSeries']))
    for k in ('exchange', 'agreement'): print('\n' + k); [print('  ', a, json.dumps(b)) for a, b in out[k].items()]
    out['_meta'] = {'label': 'REAL, out of sample', 'cohorts': [{'name': n, 'date': str(d.date()), 'firstOutcomeSeason': s} for n, d, s in decision_dates()], 'formats': FMT, 'replacementPpg': R,
                    'points': 'sum over the horizon of weekly points above replacement in weeks the player would have been started on pre-week form, floored at 0 per season; players out of the league count as 0; weeks 1-17 (1-16 in 2020)',
                    'price': 'consensus price 12 or 24 months later on one scale; players who left the list count as 0',
                    'metrics': {'spearman200': 'rank correlation inside the 200 most valuable players on the day', 'captureK': 'realised value of the candidate\'s top K divided by the best possible top K', 'pairs': 'two players within 5% in price (top 150): share of choices where the preferred one turned out better; 0.5 = coin flip',
                                'pairPoints': 'extra outcome per such choice, in the unit of the target (points over the horizon, or price units)', 'pairResale12/24': 'price of the preferred minus the other player 12/24 months later, as a share of today\'s price'},
                    'intervals': 't intervals over outcome seasons (the February and August cohort of a season are one unit). 6, 5, 4, 3, 2 seasons for horizons 1 to 5, and multi-year windows overlap, so horizons 2+ are less certain than their intervals say. playerBootstrap resamples players instead.',
                    'learned': 'trained only on cohorts whose outcome was known on the test date', 'strictness': 'rank-to-points curve uses earlier seasons only, except August 2020 (no earlier archive)',
                    'holdout2026': 'weeks 1-15 of 2026; no choice of model, metric or parameter was made with it', 'note2020': 'before October 2020 the archive derived Superflex value from 1QB ranks by formula'}
    out['_meta']['vanished'] = {f'{f}_{m}m': {'pricedAbove800': int(d.sum()), 'goneFromTheList': int((d & (c[f'v{m}_{f}'] == 0)).sum())} for f in ('sf', 'oneqb') for m in (12, 24) for d in [c[f'v{m}_{f}'].notna() & (c[f'm_{f}'] > 800)]}      # counted as price 0, never dropped
    out['_meta']['cells'] = '[mean, difference to the market price, 95% interval low, high, seasons in which it beat the market]'; save('backtest.json', pack(out))


if __name__ == '__main__': main()
