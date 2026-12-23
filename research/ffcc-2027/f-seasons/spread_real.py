"""REAL: how far apart are the teams of one league in points? Aggregates only. Usage: /home/user/ffcc-venv/bin/python spread_real.py
Same definition as teamSdOverMean in credibility.mjs: per league-year with 12 teams the standard deviation between teams of the season's points divided by the league mean, then the mean over leagues."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'shared', 'py'))
import numpy as np, realleagues as rl
DDOF = 1  # n - 1, as sd() in stats.mjs
s = rl.standings(); s = s[s.points_for.notna()]; out = {'ddof': DDOF}; pick = {'all 12-team leagues': s, 'dynasty, Superflex, TE premium': s[(s.sf == 1) & (s.tep == 1) & (s.dynasty == 1) & (s.best_ball == 0)]}
for name, d in pick.items():
    out[name] = {}
    for y, g in d.groupby('year'):
        r = np.array([x.std(ddof=DDOF) / x.mean() for _, x in g.groupby('league_id').points_for if len(x) == 12 and x.min() > 0]); b = np.random.default_rng(1); bs = [b.choice(r, len(r)).mean() for _ in range(2000)]
        out[name][str(int(y))] = {'leagues': len(r), 'teamSdOverMean': round(float(r.mean()), 4), 'ci': [round(float(v), 4) for v in np.quantile(bs, [.025, .975])]}
json.dump({'label': 'REAL', 'source': 'real league archive (shared/py/realleagues.py, standings)', **out}, open(os.path.join(HERE, 'results', 'spread_real.json'), 'w'), indent=1); print(out)
