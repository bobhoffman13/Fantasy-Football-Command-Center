"""Checks on the raw inputs that every later step relies on. Writes results/input_checks.json (aggregates only).
Run after 01, 02 and rookie_window.py:  python3 -W ignore research/ffcc-2027/c-picks/00_check_inputs.py
"""
import pandas as pd
import lib as L
import rookie_window as R


def identities(x):
    """How many players needed joining, and whether two different players were joined by mistake."""
    g = x.groupby('pid').agg(ids=('fp_id', lambda s: s.dropna().nunique()), names=('key', 'nunique'))
    ids = L.f.ids().dropna(subset=['fp_id']).drop_duplicates('fp_id').set_index('fp_id')
    y = x.assign(y=x.fp_id.map(pd.to_numeric(ids.draft_year, errors='coerce'))).groupby('pid').y.agg(['min', 'max'])
    return dict(players=len(g), several_ids=int((g.ids > 1).sum()), renamed=int((g.names > 1).sum()),
                joined_across_3_or_more_draft_years=int((y['max'] - y['min'] >= 3).sum()))


def adp_lists():
    """The 2016-2018 rookie draft lists come from a May 2019 file: which ranks are gone, how many rows are placeholders?"""
    a = pd.read_parquet(L.CACHE / 'rookie_adp_2016_2019.parquet'); out = {}
    for c in (2016, 2017, 2018):
        for col in ('adp_1qb', 'adp_sf'):
            v = a[(a.cls == c) & a[col].notna()][col].round().astype(int)
            out[f'{c}_{col}'] = dict(missing_ranks_to_48=[k for k in range(1, 49) if k not in set(v)], placeholder_rows=int((v >= 99).sum()))
    return out


def coverage(x, w):
    """Expert disagreement (sd of ranks) on the top 12 rookies, next to veterans in the same rank range on the same page.
    A far larger rookie sd means that some experts had not ranked the class yet, so its average rank is not a price."""
    out = {}
    for page, name in (('one', 'oneqb'), ('sf', 'sf')):
        out[name] = {}
        for c in range(2019, 2027):
            T = R.targets(c, L.DRAFT_START[c]); m = set(w[w.cls == c].pid); row = {}
            for s in ('early', 'pre', 'post', 'june', 'camp'):
                r = R.snap(x, page, *T[s])
                if r is None:
                    continue
                q = r[1]; k = q[q.pid.isin(m)].head(12)
                if len(k) < 12:
                    continue
                vet = q[~q.pid.isin(m) & q.ecr.between(k.ecr.min(), k.ecr.max())]
                row[s] = dict(date=str(r[0].date()), rookie_sd=float(k.sd.mean()), veteran_sd=float(vet.sd.mean()),
                              value_top3=float(L.value(k.ecr.head(3)).sum()), value_top12=float(L.value(k.ecr).sum()))
            if row:
                out[name][c] = row
    return out


if __name__ == '__main__':
    x = R.store(); w = pd.read_parquet(L.CACHE / 'windows.parquet')
    res = {'_meta': dict(evidence='REAL', what='input checks, no player-level data'), 'identities': identities(x), 'rookie_draft_lists': adp_lists(), 'expert_coverage': coverage(x, w)}
    L.save('input_checks.json', res)
    print(res['identities']); print(res['rookie_draft_lists'])
    for fm, d in res['expert_coverage'].items():
        for c, r in d.items():
            print(fm, c, {s: (v['date'], round(v['rookie_sd']), round(v['veteran_sd']), round(v['value_top12'])) for s, v in r.items()})
