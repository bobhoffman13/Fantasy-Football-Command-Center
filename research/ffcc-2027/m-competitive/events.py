"""Find the day a player newly becomes a listed starter, using only what was known that day."""
import numpy as np
import pandas as pd

STARTERS = {'QB': 1, 'RB': 1, 'TE': 1, 'WR': 3}


def starter_events(d, seasons, quiet_days=14, min_lookback=8):
    """d: one depth chart per day with columns day, gsis_id, pos_abb, pos_rank. seasons: {year: (first day, last day)}.
    An event needs `quiet_days` without starter status and at least `min_lookback` charts in that window."""
    d = d[d.pos_abb.isin(STARTERS)]
    days = np.array(sorted(d.day.unique())); quiet = np.timedelta64(quiet_days, 'D')
    s = d[d.pos_rank.astype(int) <= d.pos_abb.map(STARTERS)]
    out = []
    for (g, p), x in s.groupby(['gsis_id', 'pos_abb']):
        on = np.array(sorted(x.day.unique()))
        for i, e in enumerate(on):
            if i and e - on[i - 1] <= quiet: continue
            if ((days >= e - quiet) & (days < e)).sum() < min_lookback: continue
            y = next((k for k, (a, b) in seasons.items() if np.datetime64(a) <= e <= np.datetime64(b)), None)
            if y: out.append({'gsis_id': g, 'pos': p, 'day': pd.Timestamp(e), 'season': y})
    return pd.DataFrame(out, columns=['gsis_id', 'pos', 'day', 'season'])
