"""When is a questionable starter worth the risk if you cannot wait for the inactives? REAL chances and points by rank (2026 curves, half-PPR)."""
import numpy as np
import common as c

d = c.load(); d = d[(d.season == 2026) & d['rank'].notna()]
pt = {p: g.groupby('rank').proj.mean().sort_index() for p, g in d.groupby('pos')}
at = lambda p, r: float(np.interp(r, pt[p].index, pt[p].values))
CH = {'full practice on Friday': .96, 'limited': .84, 'no practice': .71}      # Sunday morning, e-models/weekly
PEN = .8                                                                       # he scores 0.8 less than usual when he plays hurt
out = {'rule': {k: {'playsOnSundayMorning': v, 'startHimIfTheBenchPlayerProjectsBelowThisShareOfHim': {p: round(v * (at(p, r) - PEN) / at(p, r), 2) for p, r in (('QB', 10), ('RB', 20), ('WR', 24), ('TE', 8))}} for k, v in CH.items()}, 'breakEven': {}}
for p, pairs in {'QB': [(5, 20), (10, 20), (10, 14)], 'RB': [(8, 40), (20, 40), (20, 28)], 'WR': [(10, 50), (24, 50), (24, 34)], 'TE': [(4, 18), (8, 18), (8, 12)]}.items():
    for a, b in pairs:
        x, y = at(p, a), at(p, b)
        out['breakEven'][f'{p}{a} or {p}{b}'] = {'starter': round(x, 1), 'bench': round(y, 1), 'chanceNeeded': round(y / (x - PEN), 2)}
c.save('questionable', out, {'label': 'REAL', 'chances': 'e-models/weekly/REPORT.md (Sunday morning)', 'means': 'he is locked in before the inactives are known and nobody can replace him later'})
print({k: list(v['startHimIfTheBenchPlayerProjectsBelowThisShareOfHim'].values()) for k, v in out['rule'].items()}); print({k: v['chanceNeeded'] for k, v in out['breakEven'].items()})
