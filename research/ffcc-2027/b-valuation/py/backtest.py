"""PART 1 (REAL). Which valuation known on the day best predicts what happens next? Chronological, no survivorship filter,
season-clustered intervals. Run cohorts.py first (it caches the cohort table outside the repository)."""
import warnings; warnings.filterwarnings('ignore')
from cohorts import *
from aging import fit_until
from scipy.stats import norm, spearmanr, rankdata, t as tdist
from sklearn.linear_model import PoissonRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.isotonic import IsotonicRegression
import lightgbm as lgb

R = repl(); GAMES = 15
LEARNERS = (('pos', 'market + position (learned)'), ('pos age', 'market + position + age (learned)'), ('pos age rookie', 'market + position + age + rookie (learned)'), ('pos age rookie prod', 'learned blend with production'), ('gbm', 'gradient boosting'))
AGEFIT = fit_until(2019)                     # curves known before the first decision date


def loso_curve(d, pos, season):
    """Preseason positional rank -> points per game, fitted without the test season."""
    x = d[(d.pos == pos) & d.available & d.season.between(2020, 2025) & (d.season != season) & d.prank.notna()]
    g = x.groupby(['gsis_id', 'season']).agg(prank=('prank', 'first'), ppg=('pts', 'mean'), rec=('rec', 'mean'), n=('pts', 'size')).query('n>=4')
    r = np.arange(1, 121); fit = lambda y: np.minimum.accumulate(pd.Series(IsotonicRegression(increasing=False, out_of_bounds='clip').fit(g.prank, y, sample_weight=g.n).predict(r)).rolling(7, center=True, min_periods=1).mean().to_numpy())
    return fit(g.ppg), fit(g.rec)


def dcf(ppg, age, pos, fm, H, first=0):
    """Expected points above replacement over years 1..H: ppg aged by the curve, chance of still playing, and the option value
    of being droppable (a player below replacement is worth 0, not a negative number)."""
    tot = np.zeros(len(ppg)); mult = np.ones(len(ppg)); live = np.ones(len(ppg)); a = age.copy()
    for h in range(1, H + 1):
        sd = np.array([AGEFIT[p]['sd'][min(h, 5)] for p in pos]); r = np.array([R[fm][p] for p in pos]); mu = ppg * mult; z = (mu - r) / sd
        tot += live * GAMES * ((mu - r) * norm.cdf(z) + sd * norm.pdf(z))
        idx = [int(np.clip(np.floor(x), AGEFIT[p]['lo'], AGEFIT[p]['hi'])) - AGEFIT[p]['lo'] for x, p in zip(a, pos)]
        mult *= np.array([AGEFIT[p]['prod'][i] for i, p in zip(idx, pos)]); live *= np.array([AGEFIT[p]['plays'][i] for i, p in zip(idx, pos)]); a = a + 1
    return tot


def add_features(c):
    d = load(); g1, g2, g3 = c.gp_1, .6 * c.gp_2, .3 * c.gp_3; num = g1 * c.ppg_1.fillna(0) + g2 * c.ppg_2.fillna(0) + g3 * c.ppg_3.fillna(0)
    base = c.pos.map(R['sf']) * .6; c['wppg'] = (num + 4 * base) / (g1 + g2 + g3 + 4); c['nohist'] = (g1 + g2 + g3) == 0
    # projection from the redraft consensus (August cohorts only); the points curve never sees the test season
    c['proj'] = np.nan
    for s in sorted(c['first'][c.kind == 'pre'].unique()):
        for p in POS:
            k = (c.cohort == f'pre{s}') & (c.pos == p); cur, rec = loso_curve(d, p, s); r = c[k].prank.fillna(121).clip(upper=120)
            c.loc[k, 'proj'] = np.interp(r, np.arange(1, 121), cur) + (.5 * np.interp(r, np.arange(1, 121), rec) if p == 'TE' else 0)
    for fm in FMT:
        rr = c.pos.map(R[fm]); c[f'last_{fm}'] = np.where(c.gp_1 > 0, c.gp_1 * (c.ppg_1.fillna(0) - rr).clip(lower=0) + .01 * c.ppg_1.fillna(0), -1)
        c[f'w3_{fm}'] = np.where(c.nohist, -99, c.wppg - rr); c[f'proj_{fm}'] = c.proj - rr
        for H in range(1, 6):
            c[f'dcf_{fm}_{H}'] = np.where(c.nohist, -1 + 1e-4 * c.m_sf / 1e4, dcf(c.wppg.to_numpy(), c.age.to_numpy(), c.pos.to_numpy(), fm, H))
            c[f'pdcf_{fm}_{H}'] = dcf(c.proj.fillna(0).to_numpy(), c.age.to_numpy(), c.pos.to_numpy(), fm, H)
    c['logv_sf'], c['logv_oneqb'] = np.log(c.m_sf.clip(lower=20)), np.log(c.m_oneqb.clip(lower=20)); return c


def as_market(score, market):
    """Express any ranking in market units: the k-th best by the score gets the k-th highest market value."""
    return np.sort(market)[::-1][rankdata(-score, method='ordinal').astype(int) - 1]


def design(c, fm, kind):
    lv = c[f'logv_{fm}'].to_numpy(); ag = c.age.to_numpy() - 25.5; X = [lv, lv ** 2 / 10]
    for p in POS: i = (c.pos == p).to_numpy(float); X += [i, i * lv] + ([i * ag] if 'age' in kind else []) + ([i * c.rookie.to_numpy()] if 'rookie' in kind else [])
    if 'prod' in kind: X += [np.log1p(c[f'dcf_{fm}_1'].clip(lower=0).to_numpy()), c.nohist.to_numpy(float)]
    return np.column_stack(X)


GB = ['age', 'exp', 'rookie', 'draft_pick', 'ppg_1', 'ppg_2', 'ppg_3', 'gp_1', 'gp_2', 'wppg']


def gx(c, fm): return np.column_stack([c[f'logv_{fm}'], c[f'dcf_{fm}_1'], *[c[k].astype(float) for k in GB], *[(c.pos == p).astype(float) for p in POS]])


def learned(c, fm, kind, target, closed):
    """target(h) column fitted on rows where closed(h) is true. Returns the fitted predictor."""
    tr = c[closed & c[target].notna()]
    if tr['first'].nunique() < 1 or len(tr) < 200: return None
    y = tr[target].clip(lower=0).to_numpy()
    if kind == 'gbm':
        m = lgb.LGBMRegressor(objective='poisson', n_estimators=120, learning_rate=.05, num_leaves=7, min_child_samples=40, subsample=.8, subsample_freq=1, colsample_bytree=.7, reg_lambda=5, n_jobs=1, random_state=1, verbose=-1,
                              monotone_constraints=[1] + [0] * (len(GB) + 5)).fit(gx(tr, fm), y)
        return lambda q: m.predict(gx(q, fm))
    sc = StandardScaler().fit(design(tr, fm, kind)); m = PoissonRegressor(alpha=.05 * max(y.mean(), 1), max_iter=2000).fit(sc.transform(design(tr, fm, kind)), y)
    return lambda q: m.predict(sc.transform(design(q, fm, kind)))


def scores(c, fm, H, loso=False, learn=True):
    """Every candidate's score for horizon H (sum of years 1..H). Learned models: year-h part trained only where that year had ended."""
    s = {'market': c[f'm_{fm}'].to_numpy(), 'last season': c[f'last_{fm}'].to_numpy(), 'weighted 3 years': c[f'w3_{fm}'].to_numpy(), 'production DCF': c[f'dcf_{fm}_{H}'].to_numpy(),
         'redraft projection': np.where(c.kind == 'pre', c[f'proj_{fm}'], np.nan), 'projection DCF': np.where(c.kind == 'pre', c[f'pdcf_{fm}_{H}'], np.nan)}
    for w, src, nm in ((.25, 'production DCF', 'blend 75/25 production'), (.5, 'production DCF', 'blend 50/50 production'), (.25, 'projection DCF', 'blend 75/25 projection'), (.5, 'projection DCF', 'blend 50/50 projection')):
        z = np.full(len(c), np.nan)
        for q in c.cohort.unique():
            i = (c.cohort == q).to_numpy(); 
            if not np.isnan(s[src][i]).any(): z[i] = (1 - w) * s['market'][i] + w * as_market(s[src][i], s['market'][i])
        s[nm] = z
    if not learn: return s
    for kind, nm in LEARNERS:
        z = np.full(len(c), np.nan)
        for q in c.cohort.unique():
            i = (c.cohort == q).to_numpy(); S = c['first'][i].iloc[0]; tot = np.zeros(i.sum())
            for h in range(1, H + 1):
                closed = (c['first'] + h - 1 <= S - 1) if not loso else ((c['first'] + h - 1 < S) | (c['first'] > S + H - 1))
                fn = learned(c, fm, kind, f'y_{fm}_started_{h}', closed)
                tot = None if fn is None or tot is None else tot + fn(c[i])
            if tot is not None: z[i] = tot
        s[nm] = z
    return s


def pairs_eq(v, tol=.05, top=150):
    o = np.argsort(-v)[:top]; a, b = np.triu_indices(len(o), 1); i, j = o[a], o[b]; k = np.abs(v[i] - v[j]) <= tol * np.maximum(v[i], v[j]); return i[k], j[k]


def judge(score, y, market, pos, resale=None):
    """All decision metrics for one cohort. resale: consensus value 12 and 24 months later, for the price-equal pairs."""
    top = np.argsort(-market)[:200]; out = {'spearman200': spearmanr(score[top], y[top]).statistic}; best = np.sort(y)[::-1]
    for k in (24, 48, 100): out[f'capture{k}'] = y[np.argsort(-score, kind='stable')[:k]].sum() / best[:k].sum()
    i, j = pairs_eq(market); d = score[i] - score[j]; hi, lo = np.where(d >= 0, i, j), np.where(d >= 0, j, i); w = np.where(y[hi] == y[lo], .5, (y[hi] > y[lo]).astype(float)); w = np.where(d == 0, .5, w)
    out['pairs'] = w.mean(); gain = np.where(d == 0, 0, y[hi] - y[lo]); out['pairGain'] = gain.mean() / y[np.argsort(-market)[:150]].mean(); out['pairPoints'] = gain.mean(); out['nPairs'] = len(i)
    same = pos[i] == pos[j]; out['pairsSamePos'] = w[same].mean()
    for m, v in (resale or {}).items():
        out[f'pairResale{m}'] = np.where(d == 0, 0, (v[hi] - v[lo]) / market[lo]).mean() if not np.isnan(v).any() else np.nan
    return out


METRICS = ('spearman200', 'capture24', 'capture48', 'capture100', 'pairs', 'pairsSamePos', 'pairGain', 'pairPoints', 'pairResale12', 'pairResale24')


def summarise(tab, ref='market', B=4000, seed=3):
    """Paired against the market on the same cohorts; seasons are the resampling unit (August and February cohorts of one season together)."""
    rng = np.random.default_rng(seed); out = {}
    for cand, g in tab.groupby('candidate', sort=False):
        g = g.dropna(subset=['spearman200'])
        if g.empty: continue
        r = tab[(tab.candidate == ref) & tab.cohort.isin(g.cohort)].set_index('cohort'); g = g.set_index('cohort'); o = {'cohorts': len(g), 'seasons': int(g['first'].nunique())}
        for m in [x for x in METRICS if x in g and g[x].notna().any()]:
            by = g[m].groupby(g['first']).mean().dropna(); db = (g[m] - r[m].reindex(g.index)).groupby(g['first']).mean().dropna(); n = len(db)
            bs = db.to_numpy()[rng.integers(0, n, (B, n))].mean(1); lv = by.to_numpy()[rng.integers(0, n, (B, n))].mean(1)
            o[m] = {'mean': round(float(by.mean()), 4), 'ci': [round(float(x), 4) for x in np.percentile(lv, [2.5, 97.5])], 'vsMarket': round(float(db.mean()), 4),
                    'vsMarketCi': [round(float(x), 4) for x in np.percentile(bs, [2.5, 97.5])] if n > 2 else None, 'vsMarketT': [round(float(db.mean() + s * tdist.ppf(.975, n - 1) * db.std(ddof=1) / np.sqrt(n)), 4) for s in (-1, 1)] if n > 1 else None, 'seasonsBetter': f'{int((db > 0).sum())}/{n}'}
        out[cand] = o
    return out


def run(c, fm, sc, y):
    """Judge every candidate in `sc` against target vector y, cohort by cohort."""
    rows = []
    for q in c.cohort.unique():
        i = (c.cohort == q).to_numpy(); yy = np.asarray(y, float)[i]
        if np.isnan(yy).any() or yy.sum() == 0: continue
        mk, ps = c.loc[i, f'm_{fm}'].to_numpy(), c.loc[i, 'pos'].to_numpy(); rs = {m: c.loc[i, f'v{m}_{fm}'].to_numpy() for m in (12, 24)}
        for k, v in sc.items():
            rows.append({'cohort': q, 'first': c['first'][i].iloc[0], 'candidate': k, **(judge(v[i], yy, mk, ps, rs) if not np.isnan(v[i]).any() else {'spearman200': np.nan})})
    return pd.DataFrame(rows)


def show(res, m=('spearman200', 'capture24', 'capture48', 'capture100', 'pairs', 'pairGain')):
    for k, o in res.items(): print(f'  {k:36s} {o["seasons"]}s', ' '.join(f'{x[:9]} {o[x]["mean"]:.3f} ({o[x]["vsMarket"]:+.3f} {o[x]["seasonsBetter"]})' for x in m))


def years(c, fm, H, kind='started'): return sum(c[f'y_{fm}_{kind}_{h}'] for h in range(1, H + 1))


def value_scores(c, fm, m):
    """Candidates for predicting the consensus price m months ahead."""
    s = {'market': c[f'm_{fm}'].to_numpy(), 'production DCF': c[f'dcf_{fm}_3'].to_numpy()}; s['blend 75/25 production'] = scores(c, fm, 3, learn=False)['blend 75/25 production']
    for kind, nm in LEARNERS:
        z = np.full(len(c), np.nan)
        for q in c.cohort.unique():
            i = (c.cohort == q).to_numpy(); fn = learned(c, fm, kind, f'v{m}_{fm}', c.date + pd.DateOffset(months=m) <= c.date[i].iloc[0])
            if fn: z[i] = fn(c[i])
        s[nm] = z
    return s


def main():
    if '--dp' in sys.argv: return main_dp()
    c = add_features(pd.read_parquet('/tmp/b-valuation/cohorts.parquet')); c.to_parquet('/tmp/b-valuation/features.parquet'); out = {'production': {}, 'futureValue': {}, 'robustness': {}, 'subsets': {}}
    for fm in FMT:
        for H in range(1, 6):
            sc = scores(c, fm, H, learn=H <= 3); key = f'{fm}_years1to{H}'; out['production'][key] = summarise(run(c, fm, sc, years(c, fm, H))); print('\n' + key); show(out['production'][key])
            if fm == 'sf' and H in (1, 3):
                keep = {k: sc[k] for k in ('market', 'production DCF', 'projection DCF', 'blend 50/50 production', 'blend 50/50 projection')}
                for kind in ('bestball', 'seasonfloor', 'waiverlevel'): out['robustness'][f'{key}_{kind}'] = summarise(run(c, fm, keep, years(c, fm, H, kind))); print('robust', kind); show(out['robustness'][f'{key}_{kind}'])
                for nm, k in (('february', c.kind == 'feb'), ('august', c.kind == 'pre'), ('veterans', c.gp_1 > 0)):
                    k = k.to_numpy(); q = c[k].reset_index(drop=True); out['subsets'][f'{key}_{nm}'] = summarise(run(q, fm, {a: b[k] for a, b in keep.items()}, years(q, fm, H))); print('subset', nm); show(out['subsets'][f'{key}_{nm}'])
        for m in (12, 24):
            out['futureValue'][f'{fm}_{m}m'] = summarise(run(c, fm, value_scores(c, fm, m), c[f'v{m}_{fm}'])); print('\nfuture value', fm, m); show(out['futureValue'][f'{fm}_{m}m'])
    out['upperBound_sf_year1'] = summarise(run(c, 'sf', scores(c, 'sf', 1, loso=True), years(c, 'sf', 1))); print('\nleave-one-season-out (sees later seasons: an upper bound)'); show(out['upperBound_sf_year1'])
    out['_meta'] = {'label': 'REAL, out of sample', 'cohorts': [{'name': n, 'date': str(d.date()), 'firstOutcomeSeason': s} for n, d, s in decision_dates()], 'formats': FMT, 'replacementPpg': R,
                    'target': 'sum over the horizon of weekly points above replacement in weeks the player would have been started on pre-week form, floored at 0 per season; players out of the league count as 0; weeks 1-17 (1-16 in 2020)',
                    'metrics': {'spearman200': 'rank correlation inside the 200 most valuable players on the day', 'captureK': 'realised value of the candidate\'s top K divided by the best possible top K', 'pairs': 'share of player pairs within 5% in price (top 150) where the preferred side produced more; 0.5 = coin flip',
                                'pairGain': 'extra realised value per such pair, as a share of the average top-150 player', 'pairPoints': 'the same in points over the horizon', 'pairResale12/24': 'price of the preferred side minus the other side 12/24 months later, as a share of the price'},
                    'intervals': 'ci and vsMarketCi: percentile bootstrap over outcome seasons (February and August cohorts of a season move together); vsMarketT: t interval over seasons. Only 2 to 6 seasons exist, and multi-year windows overlap.',
                    'learned': 'trained only on cohorts whose outcome year had ended before the test date; the year-h part of a multi-year score needs that year-h outcome', 'note2020': 'before October 2020 the archive derived Superflex value from 1QB ranks by formula'}
    save('backtest.json', out)


def main_dp():
    """Sensitivity: the same tests with the Superflex values as DynastyProcess published them (method change in May 2021), and without the two modelled cohorts."""
    c = add_features(pd.read_parquet('/tmp/b-valuation/cohorts_dp.parquet')); p = pd.read_parquet('/tmp/b-valuation/features.parquet'); out = {}
    for nm, q in (('published values', c), ('raw page, modelled cohort dropped', p[~p.modelled].reset_index(drop=True))):
        for H in (1, 2, 3): out[f'{nm} | sf_years1to{H}'] = summarise(run(q, 'sf', scores(q, 'sf', H), years(q, 'sf', H)))
        out[f'{nm} | sf_12m'] = summarise(run(q, 'sf', value_scores(q, 'sf', 12), q.v12_sf))
    for k, v in out.items(): print('\n' + k); show(v)
    save('backtest_series_check.json', {'_meta': {'label': 'REAL', 'what': 'does the choice of the Superflex price series change any conclusion? Compare with backtest.json'}, **out})


if __name__ == '__main__': main()
