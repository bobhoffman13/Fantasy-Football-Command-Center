"""REAL: do the reasons of the trade desk separate accepted trades from matched fakes? Reads accept_features.jsonl (real-accept.mjs).

Usage (repository root, about 1 minute):  python -W ignore research/ffcc-2027/d-trades/real_accept_auc.py   -> results/real_accept_auc.json
AUC here = chance that the real trade scores higher than a fake of the SAME trade (0.5 = useless). Several features are combined by a conditional
logit (difference real minus fake, no intercept) that never sees the league it is scored on. Intervals: 95%, whole leagues resampled.
"""
import json, os, pathlib
import numpy as np
from sklearn.linear_model import LogisticRegression
HERE = pathlib.Path(__file__).resolve().parent; TMP = pathlib.Path(os.environ.get('FFCC_TRADES_TMP', '/tmp/d-trades'))
rows = [json.loads(x) for x in open(TMP / 'accept_features.jsonl')]; rng = np.random.default_rng(7)
B = 400; clip = lambda x, a: max(-a, min(a, x))


def feats(a, b):
    """Symmetric in the two teams: swapping them gives the same numbers."""
    w = lambda s: s['wins'] - .5
    tl = lambda k, sc: sum(w(s) * clip(s[k], sc) / sc for s in (a, b))
    return {'balance': [-abs(a['edge']), -a['edge'] ** 2],
            'need': [min(a['now'], b['now']), max(a['now'], b['now']), min(clip(a['now'], 5), clip(b['now'], 5))],
            'timeline': [tl('age', 6), tl('later', .6), tl('picks', 1), abs(a['wins'] - b['wins'])],
            'score': [min(a['level'], b['level']), a['level'] + b['level']],
            'oneNumber': [min(a['level'], b['level']) + .01 * (a['plus'] + b['plus'] - a['minus'] - b['minus'])]}


SETS = {'value balance alone': ['balance'], 'line-up need alone': ['need'], 'timeline alone': ['timeline'], 'both-sides-have-a-reason score alone': ['score'],
        'need + timeline': ['need', 'timeline'], 'balance + need': ['balance', 'need'], 'balance + timeline': ['balance', 'timeline'], 'everything together': ['balance', 'need', 'timeline', 'score']}


def fit_auc(data, names):
    """data: list of (league, real vector, fake matrix). Returns per trade win share, cross-fitted by league."""
    lg = np.array([d[0] for d in data]); fold = {l: i % 5 for i, l in enumerate(rng.permutation(np.unique(lg)))}; f = np.array([fold[l] for l in lg]); X = [(d[1], d[2]) for d in data]; out = np.full(len(data), np.nan); coef = []
    allv = np.vstack([np.vstack([r[None], m]) for r, m in X]); mu, sd = allv.mean(0), allv.std(0) + 1e-9
    for k in range(5):
        tr = [i for i in range(len(X)) if f[i] != k]; D = np.vstack([(X[i][0] - X[i][1]) / sd for i in tr]); W = np.concatenate([np.full(len(X[i][1]), 1 / len(X[i][1])) for i in tr])
        m = LogisticRegression(C=1.0, fit_intercept=False, max_iter=500).fit(np.vstack([D, -D]), np.r_[np.ones(len(D)), np.zeros(len(D))], np.r_[W, W]); c = m.coef_[0]; coef.append(c)
        for i in np.where(f == k)[0]:
            r, q = (X[i][0] / sd) @ c, (X[i][1] / sd) @ c; out[i] = np.mean((r > q + 1e-12) + .5 * (np.abs(r - q) <= 1e-12))
    return lg, out, np.mean(coef, 0)


def boot(lg, v, w=None):
    u, ix = np.unique(lg, return_inverse=True); s = np.bincount(ix, v); n = np.bincount(ix); d = [s[j].sum() / n[j].sum() for j in (rng.integers(0, len(u), len(u)) for _ in range(B))]
    return [round(float(x), 3) for x in (v.mean(), np.quantile(d, .025), np.quantile(d, .975))]


res = {'_meta': {'label': 'REAL', 'source': 'public dynasty leagues 2020 season (github.com/dynastyprocess/data-mfl_public, CC0): full PPR, 12 teams, one operator, paying members; expert consensus of the week of the trade',
                 'unit': 'chance that the real trade scores higher than a fake of the same trade, with 95% interval (leagues resampled)', 'limits': 'accepted trades only; says who trades with whom, never how likely a yes is'}, 'tests': {}}
subsets = {'all': lambda r: True, 'players only': lambda r: r['picks'] == 0, 'Superflex': lambda r: r['sf'], '1QB': lambda r: not r['sf'], 'worth 2,000 or more in total': lambda r: r['value'] >= 2000}
for kind in ('random', 'swap', 'partner'):
    res['tests'][kind] = {}
    for sn, keep in subsets.items():
        data = []
        for r in rows:
            if not keep(r): continue
            real = feats(*r['list'][0][1:]); fk = [feats(*x[1:]) for x in r['list'] if x[0] == kind]
            if fk: data.append((r['league'], real, fk))
        o = {'trades': len(data), 'leagues': len({d[0] for d in data}), 'auc': {}}
        for name, parts in (SETS.items() if sn == 'all' or kind != 'random' else []):
            v = lambda q: np.array([x for p in parts for x in q[p]], float); lg, a, c = fit_auc([(d[0], v(d[1]), np.vstack([v(x) for x in d[2]])) for d in data], parts); o['auc'][name] = boot(lg, a)
            if name in ('everything together', 'line-up need alone', 'timeline alone') and sn == 'all': o.setdefault('weights', {})[name] = [round(float(x), 3) for x in c]
        if o['auc']: res['tests'][kind][sn] = o
        # one-sided facts that need no model
        if sn == 'all':
            g = lambda q, h: np.mean([h(x) for x in q]); o['facts'] = {'real: both line-ups gain (0.5+)': g(data, lambda d: d[1]['need'][0] >= .5), 'fake: both line-ups gain (0.5+)': g(data, lambda d: np.mean([x['need'][0] >= .5 for x in d[2]])), 'real: both sides at level 2 or 3': g(data, lambda d: d[1]['score'][0] >= 2), 'fake: both sides at level 2 or 3': g(data, lambda d: np.mean([x['score'][0] >= 2 for x in d[2]])), 'real: worse line-up loss, median': float(np.median([d[1]['need'][0] for d in data])), 'fake: worse line-up loss, median': float(np.median([x['need'][0] for d in data for x in d[2]]))}; o['facts'] = {k: round(float(v), 3) for k, v in o['facts'].items()}

# receivers: the same package, all other teams of the league. No fake packages, so nothing depends on how fakes are built.
R = [(r['league'], q) for r in rows for q in r['recv'] if any(t[0] for t in q['teams']) and q['price'] >= 300]; out = {}
def rfeat(q, parts):
    T = np.array([t[1:] for t in q['teams']], float); real = np.array([t[0] for t in q['teams']], bool); age = clip((q['age'] - 26) / 4, 1.5); cols = {'need': [T[:, 0]], 'timeline': [(T[:, 1] - .5) * age, T[:, 1] - .5], 'strength': [T[:, 2] / 10]}; X = np.column_stack([c for p in parts for c in cols[p]]); return X[real][0], X[~real]
for name, parts in {'line-up need alone': ['need'], 'timeline alone (record x age of the package)': ['timeline'], 'need + timeline': ['need', 'timeline']}.items():
    lg, a, c = fit_auc([(l, *rfeat(q, parts)) for l, q in R], parts); out[name] = boot(lg, a); out.setdefault('weights', {})[name] = [round(float(x), 3) for x in c]
raw = np.array([np.mean([(next(t[1] for t in q['teams'] if t[0]) > t[1]) + .5 * (next(x[1] for x in q['teams'] if x[0]) == t[1]) for t in q['teams'] if not t[0]]) for _, q in R]); out['line-up gain, no model'] = boot(np.array([l for l, _ in R]), raw)
top = np.array([sum(t[1] > next(x[1] for x in q['teams'] if x[0]) for t in q['teams']) < 3 for _, q in R], float); out['package went to one of the three teams it helps most'] = boot(np.array([l for l, _ in R]), top); out['by chance'] = round(3 / 11, 3)
old = [(l, q) for l, q in R if q['age'] >= 27.5]; yng = [(l, q) for l, q in R if q['age'] < 24.5]
for nm, S in (('packages aged 27.5+: receiver has the better record', old), ('packages under 24.5: receiver has the better record', yng)):
    v = np.array([np.mean([(next(t[2] for t in q['teams'] if t[0]) > t[2]) + .5 * (next(x[2] for x in q['teams'] if x[0]) == t[2]) for t in q['teams'] if not t[0]]) for _, q in S]); out[nm] = boot(np.array([l for l, _ in S]), v) + [len(S)]
out['packages'] = len(R); res['receivers'] = out
# single numbers, no model fitted: which one carries the signal?
w = lambda s: s['wins'] - .5
ONE = {'line-up points go to the team with the better record': lambda a, b: sum(w(s) * clip(s['now'], 5) for s in (a, b)), 'line-up points go to the team with the better title odds': lambda a, b: sum((s['title'] * 12 - 1) * clip(s['now'], 5) for s in (a, b)),
       'older players go to the team with the better record': lambda a, b: sum(w(s) * clip(s['age'], 6) for s in (a, b)), 'next-year value goes to the team with the worse record': lambda a, b: -sum(w(s) * clip(s['later'], .6) for s in (a, b)), 'both line-ups gain (the smaller gain)': lambda a, b: min(a['now'], b['now']), 'sum of both line-up gains': lambda a, b: a['now'] + b['now'],
       'price balance': lambda a, b: -abs(a['edge']), 'lower of the two levels of the desk': lambda a, b: min(a['level'], b['level']), 'reasons for minus reasons against, both sides': lambda a, b: a['plus'] + b['plus'] - a['minus'] - b['minus']}
def single(rs, kind, f):
    lg, v = [], []
    for r in rs:
        q = [f(*x[1:]) for x in r['list'] if x[0] == kind]
        if q: t = f(*r['list'][0][1:]); v.append(np.mean([(t > x + 1e-9) + .5 * (abs(t - x) <= 1e-9) for x in q])); lg.append(r['league'])
    return boot(np.array(lg), np.array(v))
res['singleNumbers'] = {k: {n: single(rows, k, f) for n, f in ONE.items()} for k in ('swap', 'partner')}
p2 = TMP / 'accept_features_record.jsonl'
if p2.exists():
    r2 = [json.loads(x) for x in open(p2)]; share = lambda kind, m: round(float(np.mean([np.mean([min(x[1]['level'], x[2]['level']) >= m for x in r['list'] if x[0] == kind]) for r in r2 if any(x[0] == kind for x in r['list'])])), 3)
    res['modesByRecord'] = {'what': 'same test, contender or rebuilder decided by the record so far', 'auc': {k: {n: single(r2, k, ONE[n]) for n in ('lower of the two levels of the desk', 'reasons for minus reasons against, both sides')} for k in ('swap', 'partner')}, 'bothSidesLevel2or3': {k: share(k, 2) for k in ('real', 'swap', 'partner', 'random')}, 'bothSidesLevel1+': {k: share(k, 1) for k in ('real', 'swap', 'partner', 'random')}}
CUT = [-.2, .2, 1]; flow = ONE['line-up points go to the team with the better record']; res['direction'] = {'cuts': CUT, 'what': 'how often real trades fall into the band, divided by how often value-matched fakes do'}
for kind in ('swap', 'partner'):
    d = [(r['league'], np.digitize(flow(*r['list'][0][1:]), CUT), np.bincount(np.digitize([flow(*x[1:]) for x in r['list'] if x[0] == kind], CUT), minlength=4)) for r in rows if any(x[0] == kind for x in r['list'])]
    lg = np.array([x[0] for x in d]); a = np.eye(4)[[x[1] for x in d]]; b = np.array([x[2] / x[2].sum() for x in d]); u, ix = np.unique(lg, return_inverse=True); A = np.array([np.bincount(ix, a[:, k]) for k in range(4)]).T; Bb = np.array([np.bincount(ix, b[:, k]) for k in range(4)]).T; bs = [A[j].sum(0) / Bb[j].sum(0) for j in (rng.integers(0, len(u), len(u)) for _ in range(B))]
    res['direction'][kind] = {'real': (a.mean(0)).round(3).tolist(), 'fake': b.mean(0).round(3).tolist(), 'often': [[round(float(x), 2) for x in (a.mean(0)[k] / b.mean(0)[k], np.quantile([q[k] for q in bs], .025), np.quantile([q[k] for q in bs], .975))] for k in range(4)]}
res['direction']['betterRecordGainsMorePoints'] = boot(np.array([r['league'] for r in rows]), np.array([(r['list'][0][1]['now'] - r['list'][0][2]['now']) * (r['list'][0][1]['wins'] - r['list'][0][2]['wins']) > 0 for r in rows], float)); print(json.dumps(res['direction'], indent=0))
print(json.dumps(res['singleNumbers'], indent=0)); print(json.dumps(res.get('modesByRecord'), indent=0)); (HERE / 'results' / 'real_accept_auc.json').write_text(json.dumps(res, indent=1))
