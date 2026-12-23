"""REAL test of the engine. Leagues of real players drafted from the August consensus of 2020-2025; random trades; the engine predicts each side's
lineup change from what was known in August; the weekly points really scored decide. Three steps: export -> ../engine_real.mjs -> score."""
from realleague import *
from backtest import R, spearmanr

FILE, BACK = TMP / 'real_leagues.json', TMP / 'real_predictions.json'
SHAPES = ((1, 1), (2, 1), (3, 1), (2, 2)); RATE = lambda c, r: c['top12' if r <= 12 else '13to36' if r <= 36 else 'rest']


def export(leagues=8, trades=60, seed=21):
    c = pd.read_parquet(TMP / 'features.parquet'); base = json.loads((LAB / 'shared/params/base.json').read_text())['pos']; out = []
    for s in range(2020, LAST_FULL + 1):
        C = Cohort(c, f'pre{s}', 1); x = C.x; rank = x.prank.fillna(121).to_numpy(); ppg = (x.proj_sf + x.pos.map(R['sf'])).fillna(0).to_numpy(); rng = np.random.default_rng([seed, s])
        pl = [{'pos': p, 'ppg': round(float(v), 2), 'price': round(float(m), 1), 'age': round(float(a), 1), 'pActive': RATE(base[p]['gamesPlayedRate'], r), 'sdWeek': round(base[p]['weeklySd']['intercept'] + base[p]['weeklySd']['slope'] * float(v), 2), 'seasonSd': base[p]['seasonPpgSd']} for p, v, m, a, r in zip(x.pos, ppg, C.value, x.age, rank)]
        L = []
        for _ in range(leagues):
            T, fa = C.draft(rng); tr = []
            while len(tr) < trades:
                a, b = rng.choice(12, 2, replace=False); k, m = SHAPES[rng.integers(4)]; g, t = rng.choice(T[a], k, replace=False), rng.choice(T[b], m, replace=False); q = C.value[g].sum() / C.value[t].sum()
                if max(C.value[g].max(), C.value[t].max()) >= 1200 and 1 / 1.6 <= q <= 1.6: tr.append({'a': int(a), 'b': int(b), 'g': [int(i) for i in g], 't': [int(i) for i in t]})
            L.append({'teams': [[int(i) for i in t] for t in T], 'fa': [int(i) for i in fa], 'trades': tr})
        out.append({'season': s, 'players': pl, 'leagues': L})
    FILE.write_text(json.dumps(out)); print('exported', sum(len(l['trades']) for o in out for l in o['leagues']), 'trades')


def score():
    P = json.loads(BACK.read_text()); c = pd.read_parquet(TMP / 'features.parquet'); rows = []
    for o in P:
        C = Cohort(c, f"pre{o['season']}", 1); weeks = C.played.sum(); avg = lambda ids: C.lineup(ids)[C.played].sum() / weeks
        for l in o['leagues']:
            b0 = [avg(t) for t in l['teams']]
            for n, t in enumerate(l['trades']):
                for sd in t['sides']: rows.append({'season': o['season'], 'trade': f"{o['season']}-{l['id']}-{n}", 'real': avg(sd['ids']) - b0[sd['team']], **{k: v for k, v in sd.items() if k not in ('ids', 'team')}})
    d = pd.DataFrame(rows); d['noise'] = 0; res = {'n': {'sides': len(d), 'trades': int(d.trade.nunique()), 'seasons': int(d.season.nunique())}}; by = d.groupby('season'); r3 = lambda x: None if x is None else [round(float(v), 3) for v in x]
    for k, nm in (('engine', 'engine: exact lineup'), ('learn', 'engine with in-season learning'), ('vor', 'sum of points above replacement'), ('ppg', 'sum of points per game'), ('market', 'consensus price')):
        cor, cci = t_ci(by.apply(lambda x: spearmanr(x[k], x.real).statistic)); sg, sci = t_ci(by.apply(lambda x: (np.sign(x[k]) == np.sign(x.real))[x[k].abs() > 1e-9].mean())); top = lambda x: x[k].abs() >= x[k].abs().quantile(.75); bg, bci = t_ci(by.apply(lambda x: (np.sign(x[k]) == np.sign(x.real))[top(x)].mean()))
        res[nm] = {'rankCorrelation': round(cor, 3), 'ci': r3(cci), 'rightSign': round(sg, 3), 'signCi': r3(sci), 'rightSignLargestQuarter': round(bg, 3), 'largestCi': r3(bci)}
        if k in ('engine', 'learn'): sl, slc = t_ci(by.apply(lambda x: np.polyfit(x[k], x.real, 1)[0])); res[nm].update({'slopeRealOnPredicted': round(sl, 2), 'slopeCi': r3(slc), 'meanPredicted': round(float(d[k].mean()), 2), 'meanReal': round(float(d.real.mean()), 2)})
    for k in ('vor', 'market'): m, ci = t_ci(by.apply(lambda x: spearmanr(x.engine, x.real).statistic - spearmanr(x[k], x.real).statistic)); s2, c2 = t_ci(by.apply(lambda x: (np.sign(x.engine) == np.sign(x.real)).mean() - (np.sign(x[k]) == np.sign(x.real)).mean())); res[f'engine minus {k}'] = {'rankCorrelation': round(m, 3), 'ci': r3(ci), 'rightSign': round(s2, 3), 'signCi': r3(c2)}
    m, ci = t_ci(by.apply(lambda x: spearmanr(x.learn, x.real).statistic - spearmanr(x.engine, x.real).statistic)); res['learning minus plain engine'] = {'rankCorrelation': round(m, 4), 'ci': r3(ci), 'signFlips': round(float((np.sign(d.learn) != np.sign(d.engine)).mean()), 3)}
    for k, nm in (('shape', 'byShape'),): res[nm] = {str(g): {'engineSlope': round(float(np.polyfit(x.engine, x.real, 1)[0]), 2), 'meanPredicted': round(float(x.engine.mean()), 2), 'meanWithLearning': round(float(x.learn.mean()), 2), 'meanReal': round(float(x.real.mean()), 2), 'n': len(x)} for g, x in d.groupby(k)}
    w = d.pivot_table(index=['season', 'trade'], columns='side', values=['engine', 'real']).dropna(); both = (w.engine > .5).all(axis=1); real = (w.real > 0).all(axis=1); b, bc = t_ci(real.groupby('season').mean()); h, hc = t_ci(real[both].groupby('season').mean())
    res['bothSidesGain'] = {'really': round(b, 3), 'ci': r3(bc), 'whenEngineSaysBoth': round(h, 3), 'whenCi': r3(hc), 'engineSaysBothShare': round(float(both.mean()), 3), 'nEngineBoth': int(both.sum())}
    bins = pd.cut(d.engine.abs(), [0, .5, 1, 2, 4, 50]); res['bySizeOfPrediction'] = {f'{g.left:g} to {g.right:g} points a week': (lambda z: {'rightSign': round(z[0], 3), 'ci': r3(z[1]), 'n': len(x)})(t_ci(x.groupby('season').apply(lambda y: (np.sign(y.engine) == np.sign(y.real)).mean()))) for g, x in d[d.engine.abs() > 1e-9].groupby(bins)}
    for k, v in res.items(): print(k, v)
    save('engine_real.json', {'_meta': {'label': 'REAL results of real players, trades and leagues are simulated drafts from the August consensus', 'seasons': [2020, LAST_FULL], 'target': 'change of the average weekly lineup score over the season; starters chosen each week on a pre-week forecast', 'inputs': 'projection = preseason positional rank mapped to points with earlier seasons only; nothing after August',
                                        'interval': 't interval over 6 seasons', 'shape': 'players given - players received, seen from this side', 'reproduce': 'py/engine_real.py export; node engine_real.mjs; py/engine_real.py score'}, **res})


if __name__ == '__main__': export() if 'export' in sys.argv else score()
