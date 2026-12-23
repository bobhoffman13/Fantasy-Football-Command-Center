"""How many tests did the lab run? Walks every result file of the reviewed workstreams, finds every effect with an interval, turns it into an approximate p value, corrects over the whole lab."""
from lib1 import *
import re
from scipy import stats
B = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); W = {'B valuation': 'b-valuation/results', 'C picks': 'c-picks/results', 'D trades': 'd-trades/results', 'E season': 'e-models/season/results', 'E weekly': 'e-models/weekly/results', 'R1 markets': 'r-real-leagues/markets/results', 'R2 behaviour': 'r-real-leagues/behaviour/results', 'N accountability': 'n-accountability/results'}
EFF = re.compile(r'gain|edge|minus|chang|effect|excess|against|versus|\bvs\b|_vs_|delta|slope|beat|extra|penalt|diff|better|worse|improve|advantage|per_year|trend|corr|spearman|rho|weight|partial|return|resale|signal|excess|spread|hedge|persist|survives|who_wins|shrinkage|premium|balance|lineups|sources', re.I); NOT = re.compile(r'baseline|hindsight|_meta|share_|n_|rmse$|calib|curve|level|quantile|range|forecast|price_of|median', re.I); num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and np.isfinite(v); rows = []
def add(ws, path, e, lo, hi, n):
    if not (num(e) and num(lo) and num(hi)) or lo > e or hi < e or hi <= lo: return
    ratio = bool(re.search(r'ratio|times', path, re.I)) and lo > 0
    if ratio: e, lo, hi = np.log(e), np.log(lo), np.log(hi)
    k = int(n) if num(n) and 2 < n < 12 else None; c = stats.t.ppf(.975, k - 1) if k else 1.96; se = (hi - lo) / 2 / c; t = abs(e) / se; rows.append((ws, path, e, lo, hi, k, 2 * (stats.t.sf(t, k - 1) if k else stats.norm.sf(t))))
def walk(ws, o, path, n=None):
    if isinstance(o, dict):
        n = next((o[k] for k in ('seasons', 'classes', 'n_units', 'units', 'years', 'n_seasons') if num(o.get(k))), n); low = {k.lower(): v for k, v in o.items()}; e = next((low[k] for k in ('mean', 'est', 'estimate', 'ratio', 'value', 'gain', 'slope', 'median', 'effect') if num(low.get(k))), None)
        if e is not None and num(low.get('lo')) and num(low.get('hi')): add(ws, path + ('/ratio' if 'ratio' in low else ''), e, low['lo'], low['hi'], n)
        for k in ('ci', 'ci95', 't', 'boot', 'ci_95'):
            if e is not None and isinstance(low.get(k), list) and len(low[k]) == 2: add(ws, path + ('/ratio' if 'ratio' in low else ''), e, *low[k], n); break
        if e is None:                                          # R1 and R2: {name: estimate, ci: [lo, hi]} and {name: estimate, nameCi: [lo, hi]}
            for k, v in o.items():
                if k.lower().endswith('ci') and isinstance(v, list) and len(v) == 2 and all(num(z) for z in v): c_ = o.get(k[:-2]) if len(k) > 2 else next((z for z in o.values() if num(z) and v[0] <= z <= v[1]), None); add(ws, path + '/' + (k[:-2] or next((a for a, z in o.items() if num(z)), '')), c_, *v, n)
        for k, v in o.items(): walk(ws, v, f'{path}/{k}', n)
    elif isinstance(o, list):
        if len(o) in (3, 4, 5, 6) and all(num(v) for v in o[:3]):
            a = o[:3]
            if a[1] <= a[0] <= a[2]: add(ws, path, *a, n)
            elif len(o) >= 4 and num(o[3]) and o[2] <= o[1] <= o[3]: add(ws, path, o[1], o[2], o[3], n)          # B: [mean, difference to the market, low, high, seasons]
        else: [walk(ws, v, f'{path}[{k}]', n) for k, v in enumerate(o[:400]) if isinstance(v, (dict, list))]
for ws, d in W.items():
    for f in sorted(glob.glob(f'{B}/{d}/*.json')):
        if os.path.getsize(f) < 6e6: walk(ws, json.load(open(f)), os.path.basename(f)[:-5])
d = pd.DataFrame(rows, columns=['ws', 'path', 'e', 'lo', 'hi', 'k', 'p']).drop_duplicates(['ws', 'e', 'lo', 'hi']); d['test'] = d.path.str.contains(EFF) & ~d.path.str.contains(NOT) & (d.p > 0); t = d[d.test].sort_values('p').copy(); N = len(t); t['bh'] = (t.p.to_numpy() * N / np.arange(1, N + 1))[::-1]; t['bh'] = np.minimum.accumulate(t.bh)[::-1] if False else np.minimum.accumulate((t.p.to_numpy() * N / np.arange(1, N + 1))[::-1])[::-1]
o = t.groupby('ws').agg(tests=('p', 'size'), below_5pct=('p', lambda v: int((v < .05).sum())), after_fdr=('bh', lambda v: int((v < .05).sum())), after_bonferroni=('p', lambda v: int((v < .05 / N).sum()))); o.loc['all'] = o.sum(); o['intervals in the files'] = d.groupby('ws').size().reindex(o.index).fillna(len(d)).astype(int); print(o.to_string()); lam = t[t.p > .5]; print('share of true nulls (Storey, lambda 0.5):', round(len(lam) / (.5 * N), 2), 'expected false wins at 5%:', round(.05 * N * min(1, len(lam) / (.5 * N))), 'largest p that survives the false discovery rate:', round(t[t.bh < .05].p.max(), 4), 'Bonferroni:', .05 / N)
save('a10_count', {'by workstream': o.to_dict('index'), 'share_true_null': len(lam) / (.5 * N), 'p_limit_fdr': float(t[t.bh < .05].p.max()), 'p_limit_bonferroni': .05 / N}); t.to_pickle(f'{TMP}/tests.pkl')
