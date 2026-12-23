"""What a preseason rank was worth in EARLIER seasons: points per game, games played, spread, waiver level. REAL; aggregates only.

  python -W ignore research/ffcc-2027/g-draft/py/curves.py        # needs py/extract.py

Key "2023" holds curves fitted on seasons before 2023 only; "loo2023" on every season except 2023 (sensitivity). Points are half-PPR.
Writes params/curves.json.
"""
import json, os
from pathlib import Path
import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
D = Path(os.environ.get('FFCC_DRAFT_TMP', '/tmp/g-draft')) / 'data'
N = {'QB': 40, 'RB': 84, 'WR': 100, 'TE': 40, 'K': 30, 'DEF': 30}
W = json.loads((HERE.parents[1] / 'shared' / 'params' / 'weekly_dist.json').read_text())['pos']


def load(y):
    m = json.loads((D / f'season_{y}.json').read_text()); P = pd.DataFrame(m['players']); b = np.fromfile(D / f'season_{y}.bin', np.float32).reshape(5, 17, len(P))
    return m, P, dict(zip(m['arrays'], b))


def preseason(ys):
    rows, var = [], []
    for y in ys:
        m, P, A = load(y); w = 16 if y < 2021 else m['lastWeek']; act = A['act'][:w] > 0; x = np.where(act, A['pts'][:w], np.nan)
        P['gp'] = act.sum(0); P['ppg'] = np.nanmean(x, 0); P['wv'] = np.nanvar(x, 0, ddof=1); P['rec'] = A['rec'][:w].sum(0); P['pts'] = np.nansum(x, 0); P['share'] = P.gp / (w - 1); P['season'] = y
        rows.append(P[P.pecr.notna()][['season', 'pos', 'pecr', 'gp', 'ppg', 'wv', 'rec', 'pts', 'share']])
    return pd.concat(rows, ignore_index=True)


def waiver(ys, teams, sf, lo=3, hi=8):
    """Actual points of the undrafted players that weekly consensus ranks 3rd to 8th at their position (12 teams want the best two)."""
    o = {p: [] for p in N}
    for y in ys:
        if y < 2020: continue
        m, P, A = load(y); key = 'sf_ecr' if sf else 'one_ecr'
        if key not in P or P[key].notna().sum() < 150: continue
        skill = P.pos.isin(['QB', 'RB', 'WR', 'TE']); r = P[key].where(skill).rank(); drafted = r <= teams * (14 if sf else 13)
        for p in ('K', 'DEF'): drafted |= P.pecr.where(P.pos == p).rank() <= teams
        for wk in range(1, min(14, m['lastWeek'])):
            for p in N:
                i = np.where((P.pos == p) & ~drafted & (A['wrank'][wk] > 0) & (A['act'][wk] > 0))[0]; i = i[np.argsort(A['wrank'][wk][i], kind='stable')][lo - 1:hi]
                if len(i): o[p].append(A['pts'][wk][i].mean())
    return {p: round(float(np.mean(v)), 2) for p, v in o.items() if v}


def curve(d, p):
    x = d[(d.pos == p) & (d.pecr <= N[p]) & (d.gp >= 3)]; r, w = x.pecr.to_numpy(), np.sqrt(x.gp.to_numpy(float)); k = np.arange(1, N[p] + 1.0)
    f = (lambda v: np.c_[np.ones_like(v), np.sqrt(v), v]) if p in ('QB', 'RB', 'WR', 'TE') else (lambda v: np.c_[np.ones_like(v), np.log(v + 2)])
    b = np.linalg.lstsq(f(r) * w[:, None], x.ppg.to_numpy() * w, rcond=None)[0]; y = np.minimum.accumulate(np.maximum(f(k) @ b, 0.5)); fit = np.interp(r, k, y)
    g = np.digitize(d.pecr, [12.5, 36.5]); q = d[(d.pos == p) & (d.pecr <= N[p])]; gq = np.digitize(q.pecr, [12.5, 36.5]); gx = np.digitize(x.pecr, [12.5, 36.5]); noise = (x.wv / x.gp).to_numpy(); sd = []
    allsd = np.sqrt(max(0.3, np.mean((x.ppg - fit) ** 2) - np.nanmean(noise)))
    for z in range(3):
        m = gx == z; sd.append(round(float(np.sqrt(max(0.3, (np.sum((x.ppg.to_numpy() - fit)[m] ** 2) - np.nansum(noise[m]) + 12 * allsd ** 2) / (m.sum() + 12)))), 2))
    pall = q.share.mean(); play = [round(float(min(1, (q.share[gq == z].sum() + 12 * pall) / ((gq == z).sum() + 12))), 3) for z in range(3)]
    return dict(ppg=[round(float(v), 2) for v in y], plays=play, sd=sd, recPerPoint=round(float(x.rec.sum() / max(1, x.pts.sum())), 3), n=len(x))


if __name__ == '__main__':
    out = dict(_meta=dict(label='REAL', source='FantasyPros preseason consensus via DynastyProcess, nflverse box scores', seasons='2019 to 2025', method='least squares on average positional rank (square-root curve), weighted by games; monotone',
                          caveats='key = season to be drafted, fitted on earlier seasons only; loo = every other season. sd = season-level error of the curve without weekly noise. waiver = undrafted players ranked 3rd to 8th by weekly consensus; before 2021 taken from the curve at the last drafted rank.'))
    last = {'QB': (18, 30), 'RB': (56, 52), 'WR': (62, 58), 'TE': (18, 18), 'K': (14, 14), 'DEF': (14, 14)}
    for key, ys in [(str(y), range(2019, y)) for y in range(2020, 2027)] + [(f'loo{y}', [z for z in range(2019, 2026) if z != y]) for y in range(2020, 2026)]:
        d = preseason(list(ys)); o = {p: curve(d, p) for p in N}
        for t in (12, 10):
            for sf in (0, 1):
                w = waiver(ys, t, sf)
                for p in N: o[p].setdefault('waiver', {})[f"{t}{'sf' if sf else ''}"] = w.get(p, o[p]['ppg'][min(N[p], round(last[p][sf] * t / 12)) - 1])
        out[key] = o
    (Path(os.environ['CURVES_OUT']) if 'CURVES_OUT' in os.environ else HERE.parent / 'params' / 'curves.json').write_text(json.dumps(out, separators=(',', ':')))
    for k in ('2020', '2023', '2026'): print(k, {p: (v['ppg'][0], v['ppg'][11], v['ppg'][23], v['plays'], v['sd'], v['waiver']['12'], v['waiver']['12sf']) for p, v in out[k].items()})
