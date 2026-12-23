"""Best Superflex lineup from projections. Shared by staleness.py and its test."""
import numpy as np


def lineup(pos, proj):
    """Indices of the best lineup. Exact for nested slots: QB, 2 RB, 3 WR, TE, FLEX (RB/WR/TE), SUPERFLEX (any)."""
    need = {'QB': 1, 'RB': 2, 'WR': 3, 'TE': 1}; pick, rest = [], []
    for i in np.argsort(-proj, kind='stable'):
        if need[pos[i]] > 0: need[pos[i]] -= 1; pick.append(i)
        else: rest.append(i)
    fx = next((i for i in rest if pos[i] != 'QB'), None)
    if fx is not None: pick.append(fx); rest.remove(fx)
    return pick + rest[:1]
