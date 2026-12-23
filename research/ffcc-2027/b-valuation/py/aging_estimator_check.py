"""SYNTHETIC check: which estimator recovers a KNOWN ageing curve when bad seasons end careers and
observed points contain luck? Decides which estimator is published in shared/params/aging.json.
World: career talent x known age curve x a season-to-season role shock (AR 0.4) + weekly luck; exit depends on last season's points."""
from common import *


def simulate(seed, n=6000, peak=26, up=.055, down=.055, accel=.006, role_sd=.28, rho=.4, wk=6.0):
    r = np.random.default_rng(seed)
    talent = np.exp(r.normal(np.log(6.5), .45, n)); age = r.integers(21, 24, n); out = []
    g = lambda a: np.exp(np.where(a < peak, -up * (peak - a) ** 1.3, -down * (a - peak) - accel * (a - peak) ** 2))
    alive = np.ones(n, bool); role = r.normal(0, role_sd, n)
    for t in range(16):
        a = age + t; mu = talent * g(a) * np.exp(role - role_sd ** 2 / 2); gp = r.binomial(16, .82, n).clip(1)
        ppg = np.maximum(mu + r.normal(0, wk, n) / np.sqrt(gp), .1)
        out.append(pd.DataFrame({'id': np.arange(n), 't': t, 'age': a, 'true': talent * g(a), 'ppg': ppg, 'gp': gp})[alive])
        hazard = 1 / (1 + np.exp(-(-0.6 - .45 * (ppg - 5.5) + .16 * (a - 26)))); alive &= r.random(n) > hazard   # poor output ends careers
        role = rho * role + r.normal(0, role_sd * np.sqrt(1 - rho ** 2), n)
    d = pd.concat(out); thr = 8.0                                     # relevance threshold in points per game
    nx = d[['id', 't', 'ppg', 'true', 'gp']].copy(); nx['t'] -= 1; pv = d[['id', 't', 'ppg']].copy(); pv['t'] += 1
    m = d.merge(nx, on=['id', 't'], how='left', suffixes=('', '_n')).merge(pv.rename(columns={'ppg': 'ppg_p'}), on=['id', 't'], how='left')
    m['w'] = 2 / (1 / m.gp + 1 / m.gp_n); b = m[m.ppg_n.notna()]
    ratio = lambda q, x='ppg_n', y='ppg': q.groupby('age').apply(lambda k: (k.w * k[x]).sum() / (k.w * k[y]).sum())
    nv = d.groupby('age').ppg.mean(); nr = d[d.ppg >= thr].groupby('age').ppg.mean()
    a = np.arange(20, 45)
    return pd.DataFrame({'truth': pd.Series(g(a + 1) / g(a), a), 'naive_all': nv.shift(-1) / nv, 'naive_relevant': nr.shift(-1) / nr,
                         'delta_selected_on_t': ratio(b[b.ppg >= thr]), 'delta_symmetric': ratio(b[(b.ppg + b.ppg_n) / 2 >= thr]),
                         'delta_lagged_selection': ratio(b[b.ppg_p >= thr]), 'n': b[(b.ppg + b.ppg_n) / 2 >= thr].groupby('age').size()})


if __name__ == '__main__':
    runs = [simulate(s) for s in range(12)]
    avg = sum(runs) / len(runs); avg = avg.loc[22:33]
    print(avg.round(3).to_string())
    est = [c for c in avg if c not in ('truth', 'n')]
    err = {c: {'meanBias': round(float((avg[c] - avg.truth).mean()), 4), 'meanAbsError': round(float((avg[c] - avg.truth).abs().mean()), 4),
               'cumulative22to33': round(float(avg[c].prod()), 3)} for c in est}
    err['truth'] = {'cumulative22to33': round(float(avg.truth.prod()), 3)}
    print(pd.DataFrame(err).T.to_string())
    save('aging_estimator_check.json', {'_meta': {'label': 'SYNTHETIC', 'what': 'known ageing curve, 12 simulated worlds of 6000 careers, ages 22-33', 'use': 'choice of estimator only'}, 'errors': err,
                                        'byAge': json.loads(avg.round(4).to_json(orient='index'))})
