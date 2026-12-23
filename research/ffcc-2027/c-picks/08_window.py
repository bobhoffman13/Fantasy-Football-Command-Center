"""THE CALENDAR (REAL): how the value of a rookie slot, and of the rookies themselves, moved from February to the next May.

Slot value  value of the k-th best rookie on each date: what the owner of an unused pick holds. Classes 2019-2026 (1QB), 2021-2026 (Superflex).
Player value  the same 24 players followed from the post-draft snapshot on: what the owner holds after using the pick.
Values are corrected for experts who had not ranked the class yet; the published version is reported next to it, because most of the
famous jump at the NFL Draft is that artefact. These are expert ranks, not trades: what picks COST by month is in r-real-leagues/markets/.
Also here: the test of the correction, and class strength (how different are classes?).
Writes results/window.json. Run: python3 -W ignore research/ffcc-2027/c-picks/08_window.py
"""
import numpy as np
import pandas as pd
import lib as L
import rookie_window as R

STEPS = [('early', 'pre'), ('pre', 'post'), ('post', 'june'), ('june', 'camp'), ('camp', 'dec'), ('dec', 'y1'), ('pre', 'camp'), ('post', 'camp'), ('post', 'y1')]
GR = {'1-3': (0, 3), '4-12': (3, 12), '13-24': (12, 24), '1-12': (0, 12), '1-24': (0, 24)}
NAME = {'early': 'late February', 'pre': 'week before the NFL Draft', 'post': 'mid May', 'june': 'mid June', 'camp': 'end of August', 'dec': 'mid December', 'y1': 'mid May a year later'}


def december(w, x):
    """Adds the mid-December value (year 0) for every class; 2026 included."""
    for page in ('one', 'sf'):
        w[f'w_{page}_dec'] = np.nan
        for c in sorted(w.cls.unique()):
            r = R.snap(x, page, 'before', pd.Timestamp(f'{c}-12-19'))
            if r is not None:
                m = w.cls == c; w.loc[m, f'w_{page}_dec'] = pd.Series(L.value(w[m].pid.map(r[1].set_index('pid').ecr)), index=w.index[m]).fillna(0)
        w[f'v_{page}_dec'] = w[f'w_{page}_dec']; w[f'w_{page}_y1'] = w[f'v_{page}_y1']
    return w


def col(w, k, page, s):
    c = f'{k}_{page}_{s}'
    return w[c] if c in w and w[c].notna().any() and w[c].sum() > 0 else None


def move(w, page, a, b, k='w', players=False):
    """Log change of the summed value per class, by slot group."""
    out = {g: {} for g in GR}
    for c, q in w.groupby('cls'):
        A, B = col(q, k, page, a), col(q, k, page, b)
        if A is None or B is None:
            continue
        if players:
            top = q[f'w_{page}_post'].sort_values(ascending=False).index; x, y = A.loc[top].values, B.loc[top].values
        else:
            x, y = np.sort(A.fillna(0))[::-1], np.sort(B.fillna(0))[::-1]
        for g, (lo, hi) in GR.items():
            out[g][int(c)] = float(np.log(max(y[lo:hi].sum(), 1) / max(x[lo:hi].sum(), 1)))
    return out


def stat(d):
    z = L.boot_mean_ci(list(d.values()))
    return dict(classes=z['n'], ratio=float(np.exp(z['mean'])), ci95=[float(np.exp(v)) for v in z['t']] if z['n'] > 2 else None, went_up=int(sum(v > 0 for v in d.values())), by_class={c: float(np.exp(v)) for c, v in d.items()})


def coverage_test(w, x):
    """Is the corrected price better? (1) Closer to the settled end-of-August price of the same players. (2) Calmer in the weeks before
    the draft, when nothing happens to a class except that more or fewer experts have ranked it."""
    out = {}
    for page in ('one', 'sf'):
        for s in ('pre', 'post'):
            r = {}
            for k in ('v', 'w'):
                e, b = [], []
                for c, q in w.groupby('cls'):
                    A, Z = col(q, k, page, s), col(q, 'w', page, 'camp')
                    if A is None or Z is None:
                        continue
                    t = q[(q[f'v_{page}_{s}'].rank(ascending=False) <= 24) | (q[f'w_{page}_camp'].rank(ascending=False) <= 24)]; d = np.log(t[f'{k}_{page}_{s}'] + 100) - np.log(t[f'w_{page}_camp'] + 100); e.append(np.sqrt((d ** 2).mean())); b.append(d.mean())
                r['published' if k == 'v' else 'corrected'] = dict(classes=len(e), typical_log_miss=float(np.mean(e)), average_log_gap=float(np.mean(b)))
            out[f'{page}_{s}'] = r
        raw, fix = [], []
        for c in sorted(w.cls.unique()):
            mem = set(w[w.cls == c].pid); d0 = pd.Timestamp(L.DRAFT_START[c]); q = x[(x.page == page) & x.date.between(pd.Timestamp(f'{c}-02-20'), d0)]; a, b = [], []
            for _, s in q.groupby('date'):
                s = s.sort_values('ecr').drop_duplicates('pid'); r = s.pid.isin(mem)
                if r.sum() >= 20:
                    a.append(np.log(np.sort(L.value(s.ecr[r]))[::-1][:12].sum())); b.append(np.log(np.sort(L.value(R.settled_rank(s, mem)[r]))[::-1][:12].sum()))
            raw += list(np.diff(a)); fix += list(np.diff(b))
        out[f'{page}_weekly_noise_before_draft'] = dict(weeks=len(raw), published=float(np.std(raw)), corrected=float(np.std(fix)))
    return out


def strength(w):
    """How different are classes, at the mid-May snapshot? Log spread of the summed value of slots 1-12 and 13-24."""
    out = {}
    for page, fmt in (('sf', 'superflex'), ('one', 'oneQb')):
        r = {}
        for g in ('1-3', '4-12', '13-24', '1-12'):
            lo, hi = GR[g]; v = {int(c): float(np.sort(q[f'w_{page}_post'].fillna(0))[::-1][lo:hi].sum()) for c, q in w.groupby('cls') if col(q, 'w', page, 'post') is not None}; z = np.log(list(v.values()))
            r[g] = dict(classes=len(v), log_sd=float(z.std(ddof=1)), best_over_worst=float(np.exp(z.max() - z.min())), by_class_relative={c: float(np.exp(np.log(a) - z.mean())) for c, a in v.items()})
        out[fmt] = r
    return out


def main():
    x = R.store(); w = december(pd.read_parquet(L.CACHE / 'windows.parquet'), x); res = {'_meta': dict(evidence='REAL', unit='one draft class', dates=NAME, note='expert consensus turned into value, not trades')}
    for page, fmt in (('sf', 'superflex'), ('one', 'oneQb')):
        r = {'slot_value': {}, 'slot_value_published_ranks': {}, 'same_players': {}}
        for a, b in STEPS:
            r['slot_value'][f'{a}->{b}'] = {g: stat(d) for g, d in move(w, page, a, b).items() if len(d) >= 3}
            r['slot_value_published_ranks'][f'{a}->{b}'] = {g: stat(d) for g, d in move(w, page, a, b, 'v').items() if len(d) >= 3}
            if a in ('post', 'june', 'camp', 'dec'):
                r['same_players'][f'{a}->{b}'] = {g: stat(d) for g, d in move(w, page, a, b, players=True).items() if len(d) >= 3}
        pts = {}
        for s in ('pre', 'post', 'camp', 'dec', 'y1'):          # average value in points; classes present at all of pre, post and camp
            v = [np.sort(q[f'w_{page}_{s}'].fillna(0))[::-1][[0, 2, 5, 11, 17, 23]] for c, q in w.groupby('cls') if all(col(q, 'w', page, z) is not None for z in ('pre', 'post', 'camp', s))]
            pts[s] = dict(classes=len(v), slots=[1, 3, 6, 12, 18, 24], mean=[float(z) for z in np.mean(v, axis=0)], sd_between_classes=[float(z) for z in np.std(v, axis=0, ddof=1)])
        r['points'] = pts; res[fmt] = r
    res['class_strength'] = strength(w); res['coverage_test'] = coverage_test(w, x); L.save('window.json', res); return res


if __name__ == '__main__':
    r = main()
    for fmt in ('superflex', 'oneQb'):
        for part in ('slot_value', 'slot_value_published_ranks', 'same_players'):
            print('==', fmt, part)
            for k, q in r[fmt][part].items():
                print(f'  {k:12s}', {g: (round(v['ratio'], 2), np.round(v['ci95'], 2).tolist(), f"{v['went_up']}/{v['classes']}") for g, v in q.items() if g in ('1-3', '4-12', '13-24')})
        print({s: (v['classes'], np.round(v['mean']).tolist(), np.round(v['sd_between_classes']).tolist()) for s, v in r[fmt]['points'].items()})
    print({f: {g: (round(v['log_sd'], 2), round(v['best_over_worst'], 2)) for g, v in q.items()} for f, q in r['class_strength'].items()}); print(L.clean(r['coverage_test']))
