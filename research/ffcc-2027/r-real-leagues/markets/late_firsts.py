"""Do next year's firsts that change hands turn out to be late firsts? Asked by workstream F: bought at 0.54 of an average known first and 1.34 times dearer a year
later makes 0.72, but workstream C says next year's first is worth about 0.8. REAL, described: trades of 2019 to 2021, slots recovered by outcomes.py.
Run: python late_firsts.py   (after outcomes.py)      -> results/late_firsts.json"""
import json, pathlib
import numpy as np, pandas as pd
import common as c

HERE = pathlib.Path(__file__).resolve().parent
P = json.loads((HERE.parents[1] / 'shared/params/picks.json').read_text())


def curve(fmt):
    """Worth of a first by slot 1..12, from the slot table of workstream C."""
    return np.array([float(r['expectedValue']) for r in P[fmt][:12]])


def main():
    a = pd.read_parquet(c.TMP / 'outcomes.parquet'); q = a[a.cls.eq('future') & a.pick_round.eq(1) & a.pick_season.eq(a.year + 1) & a.slot_f.notna()].copy()
    if 'size' not in q or q['size'].isna().all(): q = q.drop(columns=[x for x in ('size',) if x in q]).merge(c.rl.leagues()[['league_id', 'year', 'size']], on=['league_id', 'year'], how='left')
    q = q.drop_duplicates(['league_id', 'pick_season', 'pick_orig']); q['s12'] = (q.slot_f - 0.5) / q['size'] * 12 + 0.5; sf = q.sf.astype(bool) if 'sf' in q else pd.Series(True, q.index)
    W = {True: curve('superflex'), False: curve('oneQb')}; x = np.arange(1, 13); q['w'] = [np.interp(s, x, W[bool(b)]) / W[bool(b)].mean() for s, b in zip(q.s12, sf)]
    r = np.random.default_rng(1); lg = q.league_id.unique(); by = {l: g[['s12', 'w']].to_numpy() for l, g in q.groupby('league_id')}
    def ci(rows):
        ids = rows.league_id.unique(); d = {l: g[['s12', 'w']].to_numpy() for l, g in rows.groupby('league_id')}; b = [np.concatenate([d[l] for l in r.choice(ids, len(ids))]).mean(0) for _ in range(2000)]; lo, hi = np.percentile(b, [2.5, 97.5], axis=0); m = rows[['s12', 'w']].mean()
        return {'picks': int(len(rows)), 'leagues': int(len(ids)), 'meanSlotOf12': [round(m.s12, 2), round(lo[0], 2), round(hi[0], 2)], 'worthAgainstAverageFirst': [round(m.w, 3), round(lo[1], 3), round(hi[1], 3)], 'topFour': round(float((rows.s12 <= 4.5).mean()), 3), 'lastFour': round(float((rows.s12 > 8.5).mean()), 3)}
    out = {'all': ci(q), 'when': {n: ci(q[q.month.isin(m)]) for n, m in {'May to August': (5, 6, 7, 8), 'September to December': (9, 10, 11, 12), 'January to April': (1, 2, 3, 4)}.items() if q.month.isin(m).sum() > 30}}
    # who owned the pick first: thirds by all-play record. March to August: last season's record, which everybody could see. January and February: the season
    # that decides the pick is over. September to December: final record of the running season, so partly hindsight. outcomes.parquet carries it as `strength`.
    out['byRecordOfItsFirstOwner'] = {}
    for name, months in {'March to August, last season': range(3, 9), 'September to December, final record (hindsight)': range(9, 13), 'January and February, season over': (1, 2)}.items():
        z = q[q.strength.notna() & q.month.isin(list(months))]; t = pd.cut(z.strength, [0, 1 / 3 + 1e-9, 2 / 3 + 1e-9, 1.01], labels=['weak third', 'middle third', 'strong third'])
        out['byRecordOfItsFirstOwner'][name] = {k: ci(z[t.eq(k)]) for k in ('weak third', 'middle third', 'strong third') if t.eq(k).sum() >= 30}
    # all teams with the same last season, whether they sold their pick or not: where the reverse order of wins would have put them
    s = c.rl.standings(); s = s[s['size'].eq(12)].drop_duplicates(['league_id', 'year', 'franchise_id']).copy(); g = s.groupby(['league_id', 'year']); s['pct'] = g.allplay_winpct.rank(pct=True); s['fin'] = g.h2h_winpct.rank()
    n = s[['league_id', 'franchise_id', 'pct']].assign(year=s.year + 1).merge(s[['league_id', 'year', 'franchise_id', 'fin']], on=['league_id', 'year', 'franchise_id'])
    out['allTeams'] = {k: {'teams': int(len(x)), 'meanSlotOf12': round(float(x.fin.mean()), 2)} for k, x in n.groupby(pd.cut(n.pct, [0, 1 / 3 + 1e-9, 2 / 3 + 1e-9, 1.01], labels=['weak third', 'middle third', 'strong third']), observed=True)}
    (HERE / 'results/late_firsts.json').write_text(json.dumps({'_meta': {'label': 'REAL, described', 'script': 'late_firsts.py', 'question': 'slot of traded next-year firsts, 12-team scale; an average first has slot 6.5 and worth 1'}, **out}, indent=1) + '\n'); print(json.dumps(out, indent=1))


if __name__ == '__main__': main()
