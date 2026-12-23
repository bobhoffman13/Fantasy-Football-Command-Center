"""Real best-ball rooms (Underdog, the last weeks before kickoff of 2021 and 2022) for realroom.mjs. No names of people; stays OUTSIDE the repository.
  python -W ignore research/ffcc-2027/g-draft/py/real_rooms_export.py      # needs py/real_prep.py"""
import json, os
from pathlib import Path
import numpy as np
T = Path(os.environ.get('FFCC_DRAFT_TMP', '/tmp/g-draft')) / 'real'
for y, first in ((2021, 131), (2022, 131)):                                   # days after 1 April: 10 August
    z = np.load(T / f'bbm_{y}.npz', allow_pickle=True); d, pid, pos, pick, adp, meta = (z[k] for k in ('draft', 'pid', 'pos', 'pick', 'adp', 'meta'))
    days = meta[:, 1]; late = np.flatnonzero(days >= first); print(y, 'drafts', len(days), 'days', int(days.min()), int(days.max()), 'late', len(late))
    if len(late) < 300: late = np.argsort(-days, kind='stable')[:600]
    pick_from = np.sort(np.random.default_rng(1).choice(late, min(480, len(late)), replace=False)); keep = (pick >= 1) & (pick <= 216); d, pid, pos, pick, adp = (v[keep] for v in (d, pid, pos, pick, adp)); o = np.lexsort((pick, d));  # rows above pick 216 are players nobody drafted
    d, pid, pos, pick, adp = d[o], pid[o], pos[o], pick[o], adp[o]
    n = len(z['names']); P = np.zeros(n, int); P[pid] = pos; m = np.isin(d, pick_from); s = np.bincount(pid[m], adp[m], n); c = np.bincount(pid[m], minlength=n); mean = np.where(c > 0, s / np.maximum(c, 1), 999)
    lo, hi = np.searchsorted(d, pick_from), np.searchsorted(d, pick_from, 'right'); out = [dict(p=pid[a:b].tolist(), a=np.round(adp[a:b], 2).tolist()) for a, b in zip(lo, hi) if b - a == 216]
    (T / f'rooms_{y}.json').write_text(json.dumps(dict(season=y, names=z['names'].tolist(), pos=P.tolist(), mean=np.round(mean, 2).tolist(), fromDay=int(days[pick_from].min()), drafts=out))); print(' kept', len(out), 'first day', int(days[pick_from].min()))
