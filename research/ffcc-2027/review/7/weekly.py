"""What a manager could know on Thursday evening and on Sunday morning, for the season replay of review 7.
   /home/user/ffcc-venv/bin/python -W ignore review/7/weekly.py      needs /tmp/i-weekly/base.parquet (i-weekly/py/common.py) and the public ids file
Writes /tmp/rev7/weekly_YYYY.json: REAL dated expert ranks turned into points, injury marks, kickoffs, points scored. Player-level: stays outside the repository.
The curve from rank to points is fitted on earlier seasons only, on ranks of the last look, and used for both lists. So the only difference between the two lists is their date."""
import json, os, sys
import numpy as np, pandas as pd
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'i-weekly', 'py'))
import common as c
D = os.environ.get('FFCC_DATA', '/home/user/ffcc-data'); OUT = '/tmp/rev7'; os.makedirs(OUT, exist_ok=True)
b = pd.read_parquet('/tmp/i-weekly/base.parquet')
ids = pd.read_csv(f'{D}/dp/db_playerids.csv', low_memory=False); ids = ids[ids.fantasypros_id.notna() & ids.gsis_id.notna()]
fp = {str(int(float(f))): g for f, g in zip(ids.fantasypros_id, ids.gsis_id)}
for col, y in (('t_plain', 'pts'), ('t_tep', 'pts_tep')):   # Thursday's rank through the same curve as Sunday's
    b[col] = np.nan
    for s in range(2021, 2027):
        tr0 = b[b.season.isin(c.train_seasons(s)) & b.played & b['rank'].notna()]
        for p in c.POS:
            tr = tr0[(tr0.pos == p) & (tr0['rank'] <= c.RANK_FIT[p])]; f = c.rank_curve(tr['rank'], tr[y])
            te = (b.season == s) & (b.pos == p); q = te & b.prank_t.notna(); b.loc[q, col] = f(b.loc[q, 'prank_t'])
            k = te & b['rank'].notna(); name = 'proj' if y == 'pts' else 'projt'; assert np.allclose(f(b.loc[k, 'rank']), b.loc[k, name], atol=1e-6)
# Whole weeks are missing in the public history: Thursday's list in week 1 of 2022 to 2025 and weeks 2 and 3 of 2024, Sunday's in week 1 of 2023 and 2024.
# A missing list is replaced by the other one, so such a week shows no difference between Thursday and Sunday; if both are missing, by the season list of that week.
SUN = {'t_plain': 'proj', 't_tep': 'projt'}; gaps = []
for (s, w), g in b[(b.season > 2020) & (b.week <= 17)].groupby(['season', 'week']):
    k, noT, noS = g.index, g.prank_t.notna().sum() < 100, g['rank'].notna().sum() < 100
    if not (noT or noS): continue
    gaps.append((int(s), int(w), 'both' if noT and noS else 'Thursday' if noT else 'Sunday'))
    for t, u in SUN.items():
        if noT and noS:
            for p in c.POS:
                tr = b[b.season.isin(c.train_seasons(s)) & b.played & b['rank'].notna() & (b.pos == p) & (b['rank'] <= c.RANK_FIT[p])]; q = k[(g.pos == p) & g.ros_rank.notna()]
                b.loc[q, t] = b.loc[q, u] = c.rank_curve(tr['rank'], tr['pts' if t == 't_plain' else 'pts_tep'])(b.loc[q, 'ros_rank'])
        elif noT: b.loc[k, t] = b.loc[k, u]
        else: b.loc[k, u] = b.loc[k, t]
print('weeks without a list:', gaps, 'season ranks in those weeks', {(s, w): int(b[(b.season == s) & (b.week == w)].ros_rank.notna().sum()) for s, w, _ in gaps})
known = b.status.isin(['O', 'D']) | b.rstatus.isin(['RES', 'PUP', 'SUS', 'NON', 'EXE'])   # public on Sunday morning
r = lambda x: None if x != x else round(float(x), 2)
for s in range(2021, 2027):
    g = b[(b.season == s) & (b.week <= 17)]; out = {}
    for i, w, pos, pt, ps, qt, qs, ros, kick, pl, kn, x, xt in zip(g.gsis_id, g.week, g.pos, g.t_plain, g.proj, g.t_tep, g.projt, g.ros_rank, g.kick_min, g.played, known[g.index], g.pts, g.pts_tep):
        out.setdefault(i, {'pos': pos, 'w': {}})['w'][int(w)] = [r(pt), r(ps), r(qt), r(qs), r(ros), int(round(kick)) if kick == kick else 0, int(pl), int(kn), r(x) or 0, r(xt) or 0]
    json.dump({'season': s, 'fp': {k: v for k, v in fp.items() if v in out}, 'players': out}, open(f'{OUT}/weekly_{s}.json', 'w'))
    late = g[(~g.played) & (~known[g.index]) & (g['rank'] <= g.pos.map(c.STARTABLE))]
    print(s, len(out), 'weeks', g.week.max(), 'Thursday ranks', int(g.prank_t.notna().sum()), 'last look', int(g['rank'].notna().sum()), 'startable by the last list, not known out, did not play', len(late), 'of those with an official inactive mark', int(late.ina.sum()))
